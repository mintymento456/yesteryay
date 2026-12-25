# YesterYAY! for iPhone

The same screens as the website, plus access to the photo library: type the trip and its dates, allow photo access once, and it finds the photos itself. Photos never leave the phone. Needs iOS 16 or later, and Xcode 16 or later to build.

## Put it on your own iPhone (free)
1. Open `ios/YesterYAY.xcodeproj` in Xcode.
2. Click **YesterYAY** at the top of the left sidebar, then the **YesterYAY** target, then **Signing & Capabilities**. Under **Team**, choose your Apple account (add it if it isn't there). If Xcode says the bundle identifier is taken, add something to the end of it.
3. Plug in the iPhone, unlock it, and tap **Trust**. Choose it from the device menu at the top of the window.
4. Press the play button. The first time, the iPhone asks you to turn on Developer Mode in **Settings > Privacy & Security**, and to trust your account in **Settings > General > VPN & Device Management**.

With a free account the app stops opening after 7 days. Press play again to renew it.

## Send it to someone (TestFlight)
Needs the Apple Developer Program, $99 a year.
1. In App Store Connect, create an app with the same bundle identifier.
2. In Xcode choose **Any iOS Device**, then **Product > Archive**, then **Distribute App > App Store Connect**.
3. In App Store Connect, open **TestFlight** and invite the tester by email. Apple reviews the first build before people outside your account can install it.

## How it works
`WebScreen.swift` shows the screens from the folder above. `PhotoLibrary.swift` finds, reads and saves photos. `native.js` is the web side of that. GitHub builds the app and tests it on a simulator after every push to `ios-app`.
