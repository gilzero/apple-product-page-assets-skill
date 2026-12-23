# Capture and production

## Choose the story

Inspect the real app, release notes, existing artwork and user-supplied examples. Choose actions that show what someone can accomplish on this device. Use the same fictional project, account or content across the sequence so changes are understandable. Favor distinct views over filling slots. Draft localized, verifiable captions. Write promotional text separately for each platform, within 170 characters. Check terminology against that build.

## Screenshots

Read [Apple’s screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) for the supported devices. Capture the app with release behavior and an isolated sample data set. Close unrelated overlays. Inspect for account names, private paths, notifications, contact details and debugging controls. Keep a clean original. Never synthesize the app UI with an image model.

- **iPhone and iPad** — Use a compatible simulator build or device. Prefer a dedicated simulator if state changes could affect the user. Record the UDID, app identifier and build. Set consistent status-bar values if supported. Wait for the app and sample data to settle before each capture. Exercise real navigation, including any wide-screen detail view.
- **Duo** — Capture folded and unfolded layouts on the corresponding simulator or device. Verify the actual PNG dimensions after each hinge change. A stale display can remain active during transition. Do not stretch a phone screen into a foldable layout.
- **Mac** — Use an isolated instance, sample data and a private clipboard if supported. Identify the app's own window by process ID, bundle and bounds. Use window-only capture without the shadow. Size the window to keep primary controls, inspector and result visible. Set a 16:10 canvas for stills and a 16:9 recording window for the preview. Use ScreenCaptureKit with `SCContentFilter(desktopIndependentWindow:)`, no child windows or microphone, for a window-only movie. Exclude menu bar, Dock and other apps.
- On exit, clean up only temporary devices, sample files and processes created for this task. Restore any user settings that were changed.

Useful native commands, with paths and identifiers resolved from the target app, include the following.

```bash
xcrun simctl bootstatus "$UDID" -b
xcrun simctl io "$UDID" screenshot "$CAPTURE"
xcrun simctl io "$UDID" recordVideo --codec=h264 "$MOVIE"
screencapture -x -o -l"$WINDOW_ID" "$CAPTURE"
```

Stop the specific recording with SIGINT and wait for the movie to finalize. Inspect first and last frames plus a contact sheet at intervals. Trim startup, loading and pauses. Let the final action settle so the result is readable. If using titles, align them with the recorded actions. Check the [preview specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications/) before encoding. Open the final file and inspect playback as well as stream metadata.

## Mac window recording

On macOS 15 or later with Screen Recording access, compile the [window recorder](../scripts/record-window.swift) into an ignored working directory. Set `SKILL` to this skill directory. Supply the bundle ID and PID of the intended app instance. The first run lists only its visible window IDs and bounds. Select the intended 16:9 window, for example 1216 × 684 points. Verify the chosen window with a still before recording.

```bash
swiftc -parse-as-library "$SKILL/scripts/record-window.swift" -o "$WORK/record-window"
"$WORK/record-window" "$BUNDLE_ID" "$PID"
"$WORK/record-window" "$BUNDLE_ID" "$PID" "$WINDOW_ID" 23 "$WORK/raw.mov"
```

Wait for the recording start message before performing the actions. The helper excludes the pointer, child windows, microphone and system audio. Keep the selected window open throughout. Inspect the recording before passing it to the [preview encoder](plan.md).

## Artwork and layout

For eligible iOS and iPadOS listings, check [creative asset specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications) and [platform availability](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-your-app-store-assets/). A shared Asset Library does not imply Mac header or search placements.

Use supplied or owned artwork when requested. For new illustrations use the available image generation tool. Ground the visual concept in the app’s function. Describe a focal subject, material, light, background, crop and exclusions. Keep key details inside Apple’s safe areas. For example, a wide 3840 × 1646 header and a 3840 × 2560 search image can use the same visual idea with independently composed crops. Verify current sizes. Keep artwork free from fake UI and promotional copy.

Choose a quiet part of the background beneath the heading. Keep real controls and primary content readable at thumbnail size. Match the [renderer theme](plan.md#screenshot-design) to the app’s colors, type and imagery. Inspect light and dark UI against the background, title line breaks, margins and screen corners. Review the whole contact sheet in intended order and play each final video.
