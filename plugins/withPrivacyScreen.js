const { withDangerousMod } = require('@expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');
const fs = require('fs');
const path = require('path');

// Covers the app's content in the iOS App Switcher snapshot (and in a screen-recording/mirroring
// passthrough) with a plain branded screen, the instant the scene resigns active -- the same
// mechanism banking/health apps use so sensitive data never shows up in that snapshot. Removed the
// instant the scene becomes active again.
//
// This has to be native: a JS-side AppState listener reacts too late -- iOS takes the App Switcher
// snapshot before React Native's JS thread gets a chance to respond, so a pure-JS overlay still lets
// a frame of real content through. Hooking `sceneWillResignActive`/`sceneDidBecomeActive` directly
// on the native scene delegate is the only reliable way to beat the snapshot.
//
// Targets the scene-based lifecycle template Expo moved to for the iOS 27 SDK (SceneDelegate.swift
// subclassing ExpoAppSceneDelegate), not the older AppDelegate-only lifecycle. If a future Expo SDK
// changes that template, this plugin should fail loudly (see the thrown errors below) rather than
// silently do nothing.

const TAG = 'matilda-privacy-screen';

const SWIFT_BLOCK = `
  // MATILDA: cover the app's content in the iOS App Switcher snapshot (and any screen-recording/
  // mirroring passthrough) so health data never appears there. Added by
  // plugins/withPrivacyScreen.js -- idempotent via mergeContents, safe to re-run on every prebuild.
  private var matildaPrivacyOverlay: UIView?

  override func sceneWillResignActive(_ scene: UIScene) {
    super.sceneWillResignActive(scene)
    guard matildaPrivacyOverlay == nil, let window = self.window else { return }
    let overlay = UIView(frame: window.bounds)
    overlay.backgroundColor = UIColor(red: 0.051, green: 0.106, blue: 0.165, alpha: 1.0) // #0d1b2a
    overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    overlay.isUserInteractionEnabled = false

    let label = UILabel()
    label.text = "MATILDA"
    label.textColor = UIColor(red: 0.0, green: 0.737, blue: 0.831, alpha: 1.0) // #00bcd4
    label.font = UIFont.systemFont(ofSize: 28, weight: .semibold)
    label.textAlignment = .center
    label.translatesAutoresizingMaskIntoConstraints = false
    overlay.addSubview(label)
    NSLayoutConstraint.activate([
      label.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
      label.centerYAnchor.constraint(equalTo: overlay.centerYAnchor)
    ])

    window.addSubview(overlay)
    window.bringSubviewToFront(overlay)
    matildaPrivacyOverlay = overlay
  }

  override func sceneDidBecomeActive(_ scene: UIScene) {
    super.sceneDidBecomeActive(scene)
    matildaPrivacyOverlay?.removeFromSuperview()
    matildaPrivacyOverlay = nil
  }
`;

function findSceneDelegatePath(iosRoot) {
  // Lives at ios/<ProjectName>/SceneDelegate.swift -- the folder matches the Xcode project/display
  // name, not necessarily the npm package name, so search for it rather than hardcode a path.
  const entries = fs.readdirSync(iosRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(iosRoot, entry.name, 'SceneDelegate.swift');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

const withPrivacyScreen = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const iosRoot = config.modRequest.platformProjectRoot;
      const filePath = findSceneDelegatePath(iosRoot);
      if (!filePath) {
        throw new Error(
          'withPrivacyScreen: could not find SceneDelegate.swift under ' + iosRoot +
          ' -- this plugin targets the scene-based lifecycle template (introduced for the iOS 27 ' +
          'SDK). If the project has moved to a different native template, this plugin needs a ' +
          'matching update, not a silent skip.'
        );
      }
      const src = fs.readFileSync(filePath, 'utf-8');
      const anchor = /class SceneDelegate: ExpoAppSceneDelegate \{/;
      if (!anchor.test(src)) {
        throw new Error(
          'withPrivacyScreen: SceneDelegate.swift did not match the expected class declaration ("class ' +
          'SceneDelegate: ExpoAppSceneDelegate {") -- the template changed, so this plugin needs a ' +
          'matching update rather than silently applying nothing.'
        );
      }
      const { contents } = mergeContents({
        src,
        newSrc: SWIFT_BLOCK,
        tag: TAG,
        anchor,
        offset: 1,
        comment: '//',
      });
      fs.writeFileSync(filePath, contents, 'utf-8');
      return config;
    },
  ]);
};

module.exports = withPrivacyScreen;
