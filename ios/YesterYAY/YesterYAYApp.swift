import SwiftUI

@main
struct YesterYAYApp: App {
    var body: some Scene {
        WindowGroup {
            WebScreen().ignoresSafeArea().preferredColorScheme(.light)
        }
    }
}
