// Stand-ins for exercising the generated scene callbacks in Linux CI.
import Foundation

class UIResponder {}
protocol UIWindowSceneDelegate {}
class UIScene {}
class UIWindowScene: UIScene {}
struct UIColor {
    let red, green, blue, alpha: Double
    static let white = UIColor(red: 1, green: 1, blue: 1, alpha: 1)
}
struct UIFont {
    enum Weight { case heavy }
    static func systemFont(ofSize: Double, weight: Weight) -> UIFont { UIFont() }
}
class UILabel {
    enum Size { case flexibleWidth, flexibleHeight }
    enum Alignment { case center }
    var autoresizingMask: Set<Size> = []
    var backgroundColor, textColor: UIColor?
    var text: String?
    var font: UIFont?
    var textAlignment: Alignment?
    var isOpaque = false, isUserInteractionEnabled = false, accessibilityViewIsModal = false
    weak var superview: UIWindow?
    var frame: CGRect
    init(frame: CGRect) { self.frame = frame }
    func removeFromSuperview() {
        superview?.views.removeAll { $0 === self }
        superview = nil
    }
}
class UIWindow {
    var windowScene: UIWindowScene? = UIWindowScene()
    var bounds = CGRect(x: 0, y: 0, width: 390, height: 844)
    var views: [UILabel] = []
    func addSubview(_ view: UILabel) {
        view.removeFromSuperview()
        views.append(view)
        view.superview = self
    }
    func bringSubviewToFront(_ view: UILabel) {
        precondition(view.superview === self)
        addSubview(view)
    }
}

// Installed delegate

let delegate = SceneDelegate()
let window = UIWindow(), other = UIWindowScene()
let scene = window.windowScene!
let profile = UILabel(frame: window.bounds)
window.addSubview(profile)
delegate.sceneWillResignActive(scene)
delegate.window = window
delegate.sceneWillResignActive(other)
precondition(window.views.count == 1)
delegate.sceneWillResignActive(scene)
let cover = window.views.last!
precondition(window.views.count == 2 && cover !== profile && cover.text == "RUNNIT")
precondition(cover.frame == window.bounds && cover.isOpaque && cover.backgroundColor?.alpha == 1)
precondition(cover.autoresizingMask == [.flexibleWidth, .flexibleHeight])
precondition(cover.accessibilityViewIsModal && cover.isUserInteractionEnabled)
delegate.sceneDidBecomeActive(other)
precondition(window.views.last === cover)

// A presentation and a rotation land before iOS takes its snapshot.
let sheet = UILabel(frame: window.bounds)
window.addSubview(sheet)
window.bounds = CGRect(x: 0, y: 0, width: 844, height: 390)
delegate.sceneDidEnterBackground(scene)
delegate.sceneDidEnterBackground(scene)
precondition(window.views.count == 3 && window.views.last === cover && cover.frame == window.bounds)
delegate.sceneDidBecomeActive(scene)
delegate.sceneDidBecomeActive(scene)
precondition(window.views.count == 2 && window.views.first === profile && window.views.last === sheet)
precondition(cover.superview == nil)

// Direct background entry and a short interruption both recover.
delegate.sceneDidEnterBackground(scene)
precondition(window.views.count == 3 && window.views.last !== cover)
delegate.sceneDidBecomeActive(scene)
delegate.sceneWillResignActive(scene)
precondition(window.views.count == 3)
delegate.sceneDidBecomeActive(scene)
precondition(window.views.count == 2 && window.views.last === sheet)
