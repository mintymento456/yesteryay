import SwiftUI
import WebKit

/// Shows the screens in the `web` folder, and connects them to the photo library.
/// Everything is served from inside the app. Nothing is loaded from or sent to the internet.
struct WebScreen: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(context.coordinator.files, forURLScheme: LocalFiles.scheme)
        config.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "yesteryay")
        #if DEBUG
        // Lets the automated test fill in the form
        if let form = ProcessInfo.processInfo.environment["YESTERYAY_FORM"] {
            config.userContentController.addUserScript(WKUserScript(source: "localStorage.yesteryay = JSON.stringify(\(form));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        #endif
        let view = WKWebView(frame: .zero, configuration: config)
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = UIColor(named: "LaunchColor")
        #if DEBUG
        if #available(iOS 16.4, *) { view.isInspectable = true }
        #endif
        view.load(URLRequest(url: LocalFiles.start))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
        let library = PhotoLibrary()
        lazy var files = LocalFiles(library: library)

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
            guard let body = message.body as? [String: Any], let kind = body["kind"] as? String else { replyHandler(nil, "Bad message"); return }
            switch kind {
            case "list":
                let from = Date(timeIntervalSince1970: (body["from"] as? Double ?? 0) / 1000)
                let to = Date(timeIntervalSince1970: (body["to"] as? Double ?? 0) / 1000)
                Task { replyHandler(await library.list(from: from, to: to), nil) }
            case "save":
                guard let text = body["data"] as? String, let data = Data(base64Encoded: text) else { replyHandler(nil, "No photo"); return }
                Task {
                    do { try await library.save(data); replyHandler(true, nil) } catch { replyHandler(nil, error.localizedDescription) }
                }
            case "busy": // keep the screen on while photos are being read
                UIApplication.shared.isIdleTimerDisabled = body["on"] as? Bool ?? false
                replyHandler(true, nil)
            case "settings":
                if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                replyHandler(true, nil)
            case "instagram":
                UIApplication.shared.open(URL(string: "instagram://app")!) { opened in
                    if !opened { UIApplication.shared.open(URL(string: "https://www.instagram.com/")!) }
                }
                replyHandler(true, nil)
            default:
                replyHandler(nil, "Unknown message")
            }
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            UIApplication.shared.isIdleTimerDisabled = false
            webView.load(URLRequest(url: LocalFiles.start))
        }
    }
}
