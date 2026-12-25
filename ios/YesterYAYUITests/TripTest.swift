import XCTest

/// Goes through the app like a person: allow access, get picks, save them.
final class TripTest: XCTestCase {
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUp() { continueAfterFailure = false }

    @MainActor func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a)
    }

    @MainActor func start(from: String, to: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.resetAuthorizationStatus(for: .photos)
        app.launchEnvironment["YESTERYAY_FORM"] = "{name:'Test trip',from:'\(from)',to:'\(to)',notes:'we had a huge pizza lunch, then saw elephants. met this dog'}"
        app.launch()
        XCTAssertTrue(app.webViews.buttons["Find my photos"].waitForExistence(timeout: 30))
        return app
    }

    @MainActor func answer(_ labels: [String]) {
        let alert = springboard.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 20), "The photo access pop-up did not appear")
        shot("popup")
        for l in labels where alert.buttons[l].exists { alert.buttons[l].tap(); return }
        XCTFail("No such button: \(alert.buttons.allElementsBoundByIndex.map(\.label))")
    }

    @MainActor func testAllowThenSave() {
        let app = start(from: "2026-06-04", to: "2026-06-08"); shot("setup")
        app.webViews.buttons["Find my photos"].tap()
        answer(["Allow Full Access", "Allow Access to All Photos"])
        let save = app.webViews.buttons.matching(NSPredicate(format: "label MATCHES 'Save [0-9]+ photos?'")).firstMatch
        XCTAssertTrue(save.waitForExistence(timeout: 240)); shot("picks")
        XCTAssertTrue(app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS 'from 40 photos'")).firstMatch.exists, "Should find the 40 trip photos and nothing else")
        XCTAssertFalse(app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS 'did not load'")).firstMatch.exists)
        app.webViews.buttons["Photo 1. Open it"].tap()
        XCTAssertTrue(app.webViews.buttons["Done"].waitForExistence(timeout: 10)); sleep(2); shot("viewer")
        app.webViews.buttons["Done"].tap()
        XCTAssertTrue(save.waitForExistence(timeout: 30)); save.tap()
        XCTAssertTrue(app.webViews.buttons["Open Instagram"].waitForExistence(timeout: 60)); shot("saved")
    }

    @MainActor func testSayNo() {
        let app = start(from: "2026-06-04", to: "2026-06-08")
        app.webViews.buttons["Find my photos"].tap()
        answer(["Don’t Allow", "Don't Allow"])
        XCTAssertTrue(app.webViews.buttons["Open Settings"].waitForExistence(timeout: 10)); shot("denied")
    }

    @MainActor func testNoPhotosThen() {
        let app = start(from: "2019-01-01", to: "2019-01-02")
        app.webViews.buttons["Find my photos"].tap()
        answer(["Allow Full Access", "Allow Access to All Photos"])
        XCTAssertTrue(app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS 'no photos on this phone'")).firstMatch.waitForExistence(timeout: 10)); shot("none")
    }
}
