# 0048. The macOS helper ships as a notarized Developer ID app in a disk image

- Status: Accepted
- Date: 2026-10-28
- Source: Task M3; builds on M1 (#84, the Swift sidecar) and M2 (#85, the menu bar agent), and on
  the publish script of #66

## Context

M1 and M2 made the helper work on macOS: the Go helper plus the Swift sidecar `openlive-capture`
(capture, and the `agent` with the menu bar item, notifications and shortcuts). They ran as
development builds signed with an Apple Development certificate, which only this Mac trusts. To
give the helper to friends, macOS needs a build that Gatekeeper opens without a warning on any
Mac, an install a non-developer can do, and a way to get it to them from the instance's Download
page, as the Linux files already are (`pnpm run helper:publish`, PLANO 17.2).

macOS's rules that shape this (Apple's "Notarizing macOS software before distribution" and
"Placing content in a bundle"):

- Outside the App Store, Gatekeeper accepts software signed with a **Developer ID Application**
  certificate and **notarized** by Apple. Notarization requires the **hardened runtime** and a
  secure timestamp on every executable, and the ticket can be **stapled** so the first launch
  works offline.
- TCC (Screen Recording, notifications) keys its grants on the code identity of the
  **responsible process**: the app that started it.
- UserNotifications only works in a process with a bundle identity, which an executable gets by
  living in the bundle's `Contents/MacOS/` (M2).

## Decision

**A drag-to-install disk image.** `openlive-helper-<version>-macos.dmg` holds `Openlive
Helper.app` and a link to `/Applications`. Not a `.pkg`: the helper installs nothing outside the
user's home, so no installer, no root and no Developer ID Installer certificate are needed, and
removing it is dragging it to the Trash.

**One app, both executables in `Contents/MacOS/`.** `openlive-helper` (Go) is the
`CFBundleExecutable`; `openlive-capture` (Swift) sits next to it, where the helper finds it first
and where the agent gets the bundle's identity for UserNotifications. Bundle id
`dev.hfps.OpenliveHelper` (as the Linux app id and the development bundle), `LSUIElement` (no
Dock icon: it lives in the menu bar), `LSMinimumSystemVersion` 13.0 (ScreenCaptureKit's per-app
audio), the version from the project version, the icon from the helper's Linux icon redrawn on
macOS's icon grid (`packaging/macos/AppIcon.svg`), `LICENSE` and `THIRD_PARTY_NOTICES` in
`Resources`. The only usage string is `NSScreenCaptureUsageDescription`: the helper sends no Apple
Events of its own (the dialogs and the fallback notifications run in `osascript`, a separate
Apple-signed process), and it never uses the microphone or the camera.

**Universal (arm64 + x86_64).** Go builds darwin/amd64 without cgo by changing `GOARCH`, Swift
builds both with `--arch`, and `lipo` joins the Go pair: no extra machine or step, for a disk
image of about 12 MB instead of 7. Intel Macs on macOS 13+ (2017 and later) all have a hardware
H.264 encoder, which is what the sidecar needs. **Intel is supported best-effort and untested**:
there is no Intel Mac to measure on; a person on one should send `openlive-helper doctor`.

**Signed inside out, hardened runtime, timestamp, no entitlements.** The sidecar first
(`dev.hfps.OpenliveHelper.capture`), then the bundle, which signs the main executable and seals
the rest. No entitlement is needed, so none is granted:

| Entitlement                                                           | Why not                                                                                       |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `com.apple.security.cs.allow-jit`, `allow-unsigned-executable-memory` | Go and Swift are compiled ahead of time; nothing generates code at run time                   |
| `com.apple.security.cs.disable-library-validation`                    | Only Apple's frameworks are loaded; the darwin build has no cgo and no third-party dylib      |
| `com.apple.security.cs.allow-dyld-environment-variables`              | Nothing relies on `DYLD_*`                                                                    |
| `com.apple.security.device.audio-input`, `.camera`                    | App audio comes from ScreenCaptureKit, not the microphone; no camera                          |
| `com.apple.security.automation.apple-events`                          | No Apple Events from the app (`osascript` is its own process)                                 |
| `com.apple.security.app-sandbox`                                      | Not an App Store app; the sandbox would forbid `launchctl`, `~/Library/LaunchAgents` and more |

Screen Recording is not an entitlement: it is a TCC grant the person gives, which the hardened
runtime does not affect.

**Notarized and stapled twice.** The app is zipped, submitted with `xcrun notarytool submit
--wait --keychain-profile …`, and stapled; then the disk image is signed, notarized and stapled
too, so Gatekeeper accepts the download itself and the app copied out of it, also offline.

**Built on the maintainer's Mac, published from anywhere.** `packaging/macos/build-app.sh` runs
the whole build → sign → notarize → staple → dmg on a Mac, in a Terminal of the logged-in session
(codesign and notarytool need the unlocked login keychain; an SSH session has it locked). The
signing identity and the notary credentials stay in that keychain and reach the script only as a
name (`MAC_SIGN_IDENTITY`, `MAC_NOTARY_PROFILE`); nothing secret is in the repository, in CI or
in the output (the script hides the team in `spctl`'s and `codesign`'s output).
`pnpm run helper:publish -- --mac-dmg <path>` adds the finished image to the release: uploaded
next to the Linux files, listed in `SHA256SUMS` and in `helper/latest.json` (`kind: dmg`, `os:
macos`, `arch: universal`, size and SHA-256), and offered by the Download page's macOS card. We
chose `--mac-dmg` over running the Mac build from `helper:publish` over SSH: SSH cannot reach the
keychain anyway, and copying one file keeps the publish machine free of Mac tooling.

**First run sets everything up.** Finder starts the app with no arguments, which the helper takes
as "the app was opened" (`helper/cmd/openlive-helper/app.go`):

1. Opened from the disk image or from App Translocation (a quarantined app run where it was
   downloaded), it asks to be dragged to Applications first: a LaunchAgent pointing there would
   break.
2. Not paired: a dialog asks for the instance address, the browser opens the confirmation page
   with the code filled in, and the instance becomes the default.
3. The sidecar's `list` lets macOS ask for **Screen Recording** (its own prompt, once, for
   "Openlive Helper").
4. It writes `~/Library/LaunchAgents/dev.hfps.OpenliveHelper.plist` (`run --instance <it>
--minimized` with the bundle's binary, the app's version and the system locale) and has
   launchd start it now. `run`, with the menu bar item, is always that LaunchAgent's process;
   opening the app again only starts it when it is not running. A new version in the same place
   changes the plist, so opening it replaces the running helper.

We keep the plain LaunchAgent that `autostart enable` already wrote, not `SMAppService` (macOS
13), which would need the plist inside the bundle and a call from the Swift side; macOS lists the
LaunchAgent under Login Items as an item of the app's developer, and the person can turn it off
there.

## Consequences

- One Screen Recording grant, for the app: the helper under launchd and the sidecars it starts
  all count as "Openlive Helper". **Grants given to development builds do not carry over** (another
  code identity: Apple Development certificate, other identifiers); after installing the app, a
  developer allows it once more, and may remove the old entries.
- macOS shows "Background Items Added" when the LaunchAgent is first loaded; expected.
- A release needs the Mac: Henrique runs `build-app.sh`, copies the image to the publishing
  machine and passes it to `helper:publish`. Notarization takes a few minutes per submission (two
  per release). A CI job on a macOS runner would need the certificate and the notary key as
  GitHub secrets; not now.
- Updates are manual: Quit from the menu, download the new image, replace the app in
  Applications, open it (while the menu bar agent runs, macOS may treat the app as open and not
  start it again). The
  signed auto-update (`signature` in `latest.json`) stays future work.
- Intel builds are shipped but unmeasured; the Download page says "Apple silicon or Intel".
