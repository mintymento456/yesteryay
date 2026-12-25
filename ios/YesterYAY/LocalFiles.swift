import WebKit

/// Answers the web screens' requests: files from the app's `web` folder, and photos from the library.
@MainActor
final class LocalFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "yesteryay"
    static let start = URL(string: "\(scheme)://app/index.html")!

    private let library: PhotoLibrary
    private let root = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL
    private var running: [ObjectIdentifier: Task<Void, Never>] = [:]
    private static let types = ["html": "text/html; charset=utf-8", "js": "text/javascript", "mjs": "text/javascript", "css": "text/css", "json": "application/json", "svg": "image/svg+xml", "woff2": "font/woff2", "wasm": "application/wasm"]

    init(library: PhotoLibrary) { self.library = library }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url, let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        let key = ObjectIdentifier(task)
        running[key] = Task {
            var data: Data?, type = "application/octet-stream"
            if parts.path == "/photo" {
                let id = parts.queryItems?.first { $0.name == "id" }?.value ?? ""
                let px = Int(parts.queryItems?.first { $0.name == "px" }?.value ?? "") ?? 1000
                data = await library.jpeg(id: id, longSide: min(max(px, 100), 4000)); type = "image/jpeg"
            } else {
                let file = root.appendingPathComponent(parts.path).standardizedFileURL
                if file.path.hasPrefix(root.path + "/") { data = await Task.detached { try? Data(contentsOf: file, options: .mappedIfSafe) }.value }
                type = Self.types[file.pathExtension] ?? type
            }
            // The page may have given up on this request while it was loading. Answering then would crash.
            guard running.removeValue(forKey: key) != nil else { return }
            task.didReceive(HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type, "Content-Length": "\(data?.count ?? 0)", "Cache-Control": "no-store"])!)
            task.didReceive(data ?? Data())
            task.didFinish()
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
        running.removeValue(forKey: ObjectIdentifier(task))?.cancel()
    }
}
