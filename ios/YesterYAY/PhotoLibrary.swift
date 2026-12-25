import Photos
import UIKit

/// Finds a trip's photos, reads them at the size needed, and saves finished ones.
@MainActor
final class PhotoLibrary {
    private let savedKey = "savedPhotos" // photos this app made, so it never picks its own copies

    func list(from: Date, to: Date) async -> [String: Any] {
        let status = await PHPhotoLibrary.requestAuthorization(for: .readWrite) // shows Apple's pop-up the first time only
        guard status == .authorized || status == .limited else { return ["access": "denied"] }

        let options = PHFetchOptions()
        options.predicate = NSPredicate(format: "creationDate >= %@ AND creationDate < %@", from as NSDate, to as NSDate)
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: true)]
        let mine = Set(UserDefaults.standard.stringArray(forKey: savedKey) ?? [])
        var photos: [[String: Any]] = []
        PHAsset.fetchAssets(with: .image, options: options).enumerateObjects { asset, _, _ in
            guard let date = asset.creationDate, !asset.mediaSubtypes.contains(.photoScreenshot), !mine.contains(asset.localIdentifier) else { return }
            // Hours from UTC, estimated from where the photo was taken. The location itself is not passed on.
            let zone: Any = asset.location.map { ($0.coordinate.longitude / 15).rounded() } ?? NSNull()
            photos.append(["id": asset.localIdentifier, "t": date.timeIntervalSince1970 * 1000, "zone": zone])
        }
        return ["access": status == .limited ? "limited" : "full", "photos": photos]
    }

    func jpeg(id: String, longSide: Int) async -> Data? {
        guard let asset = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject else { return nil }
        let options = PHImageRequestOptions()
        options.deliveryMode = .highQualityFormat // one answer, not a blurry one first
        options.resizeMode = .exact
        options.isNetworkAccessAllowed = true // the original may be in iCloud
        let size = CGSize(width: longSide, height: longSide)
        return await withCheckedContinuation { done in
            PHImageManager.default().requestImage(for: asset, targetSize: size, contentMode: .aspectFit, options: options) { image, _ in
                DispatchQueue.global(qos: .userInitiated).async { done.resume(returning: image?.jpegData(compressionQuality: 0.92)) }
            }
        }
    }

    func save(_ jpeg: Data) async throws {
        let made = Made()
        try await PHPhotoLibrary.shared().performChanges {
            let request = PHAssetCreationRequest.forAsset()
            request.addResource(with: .photo, data: jpeg, options: nil)
            request.creationDate = Date()
            made.id = request.placeholderForCreatedAsset?.localIdentifier
        }
        if let id = made.id {
            UserDefaults.standard.set((UserDefaults.standard.stringArray(forKey: savedKey) ?? []) + [id], forKey: savedKey)
        }
    }

    private final class Made: @unchecked Sendable { var id: String? }
}
