# Asset plan and commands

Use one JSON file per platform, version and locale. Paths inside the plan resolve relative to the JSON file. Paths passed directly on the command line resolve from the current directory. Set `SKILL` to the directory containing this skill’s `SKILL.md` and `PLAN` to the path to the JSON file.

For a local proof, start with the [one-screenshot example](../README.md#make-your-first-proof). To use the same plan with App Store Connect, add the target fields below. Quote every value, including numeric IDs and build numbers.

| Field | Value |
| --- | --- |
| `platform` | `IOS` for iPhone and iPad or `MAC_OS` for Mac. Required for both local and remote checks. |
| `appId` | Numeric Apple app ID from App Store Connect |
| `bundleId` | Exact bundle identifier for that app |
| `version` | Marketing version on the selected platform |
| `build` | Visible number of the attached build |
| `locale` | Existing version localization, such as `en-US` |

The optional `promotionalText` field points to a UTF-8 text file. After trimming whitespace, the copy must contain 1–170 characters. The optional `gallery` field names the local JPEG proof. Only entries in `files` are candidates for upload.

## Example

This example refreshes one iPhone display group and the header. Replace the sample identifiers and paths. Prepare the background and header images separately. The renderer includes finished stills in the proof and skips videos.

```json
{
  "appId": "123456789",
  "bundleId": "com.example.Trails",
  "platform": "IOS",
  "version": "2.0.1",
  "build": "54",
  "locale": "en-US",
  "promotionalText": "en-US/Promotional-Text.txt",
  "background": "art/background.png",
  "gallery": "proofs/iOS.jpg",
  "files": [
    {
      "type": "APP_SCREENSHOT",
      "group": "IPHONE_DYNAMIC_ISLAND_MEDIUM_PROFILE",
      "path": "en-US/Screenshots/iPhone/01-Route.png",
      "source": "captures/route.png",
      "title": "Plan your",
      "accent": "next walk"
    },
    {
      "type": "APP_PREVIEW",
      "group": "IPHONE_DYNAMIC_ISLAND_MEDIUM_PROFILE",
      "path": "en-US/AppPreviews/Trails-iPhone.mp4"
    },
    {
      "type": "PRODUCT_PAGE_HEADER_ASSET",
      "group": "DEFAULT_PROFILE",
      "path": "en-US/Header.png"
    }
  ]
}
```

Include at least one entry in `files`. Give each a `path`, `type` and `group`. Keep the desired order within each placement type and group. Use `source` only for real captures being composed into new screenshots. To make a proof from finished stills, omit their `source` fields and set a fresh `gallery` path. Omit `promotionalText` to preserve the current copy.

The publishing helper puts the listed files first, then keeps other placements in their existing relative order. To replace specific placements, add `"removePlacementIds": ["OLD_PLACEMENT_ID"]` to the plan. Take IDs from `inspect` for that localization, check each against the authorized scope and include the corresponding replacement media. Never put library asset IDs in this list. A snapshot checks the final counts including retained placements. Keep separate display overrides unless their removal was requested.

For an asset previously uploaded under another name, first confirm it matches visually and by provenance, then add its Apple library resource ID as `assetId` on the file. The helper requires that ID to exist in the target library and checks kind, byte count, category and available specification. These checks alone cannot prove identical content.

Common groups are listed below. Read the current reference data when available. Screenshot and movie dimensions differ. Apple may change the eligible sizes or groups.

| Display | Group | Example screenshot | Example video |
| --- | --- | --- | --- |
| iPhone medium | `IPHONE_DYNAMIC_ISLAND_MEDIUM_PROFILE` | 1206 × 2622 | 886 × 1920 |
| iPhone large | `IPHONE_DYNAMIC_ISLAND_LARGE_PROFILE` | 1320 × 2868 | 886 × 1920 |
| iPhone Duo | `IPHONE_DUO_PROFILE` | 2853 × 2007 inner, 1398 × 2034 outer | Check current mapping |
| 13-inch iPad | `IPAD_13_PROFILE` | 2048 × 2732 | 1200 × 1600 |
| Mac | `MAC_PROFILE` | 2560 × 1600 | 1920 × 1080 |

For Mac use `MAC_OS`. Set numeric `width` and `height` on each rendered screenshot when its canvas differs from the captured window. Keep both Duo displays in a single ordered group. The iOS header and search image placements use `PRODUCT_PAGE_HEADER_ASSET` and `APP_STORE_SEARCH_RESULTS_ASSET` with `DEFAULT_PROFILE`.

## Screenshot design

Set an optional top-level `theme` object to match the app. This example uses a warm background and green accent.

```json
{
  "layout": "top",
  "backgroundColor": "#F4EEE1",
  "titleColor": "#1F1C18",
  "accentColor": "#106545",
  "fontName": "Georgia-Bold",
  "titleScale": 0.88,
  "cornerRadius": 0.02,
  "margin": 0.045,
  "shadow": false
}
```

Use `top`, `bottom` or `left` to position the caption. Each rendered screenshot needs a `title` and can include an `accent`. Choose `full` for a capture without a caption. It defaults to zero margins, square corners and no shadow. All layouts preserve the capture’s aspect ratio.

Use `#RRGGBB` colors and an installed font name. Omitting `fontName` uses the system bold font. Set `titleScale` from 0.6 to 1.3, `margin` from 0 to 0.15 of each canvas dimension and `cornerRadius` from 0 to 0.2 of the shorter screenshot edge. An optional top-level `background` image covers the solid color. Omit both for a dark canvas.

## Local production

For the example above, run these commands from the folder containing `plan.json`. Supply `recording.mov` for the video and use a fresh output filename for each revision.

```bash
PLAN="$PWD/plan.json"
swift "$SKILL/scripts/compose.swift" "$PLAN"
bash "$SKILL/scripts/preview.sh" recording.mov 886x1920 en-US/AppPreviews/Trails-iPhone.mp4
bun "$SKILL/scripts/assets.ts" check "$PLAN"
```

- The Swift tool runs on Mac. It exports opaque sRGB PNGs with a short two-part caption and optionally a JPEG proof in plan order. It preserves the source aspect ratio. Use a new output path for revisions. Review corner clipping, legibility and positioning at actual size.
- The FFmpeg helper accepts a trimmed 15–30 second screen recording, creates a silent AAC track and encodes common H.264 preview sizes. It replaces all input audio. Use a separate encode when the brief includes voiceover or sound. Choose the matching orientation and check for excessive padding.
- `check` uses Bun and ffprobe offline. It accepts opaque PNG or JPEG stills and H.264 app previews with audio. It checks file properties, duplicate media within a group and type, and the length of any promotional text. Review the content, safe areas and required device coverage separately.

Without a reference file, `checkedAgainstReference` is `false`. To check dimensions, file sizes, categories and group limits offline, save the JSON response from `GET /v1/appAssetLibraryRefData` as `ref.json` in your private working folder. The validator accepts the response with its `data` field or the resource array itself.

```sh
bun "$SKILL/scripts/assets.ts" check "$PLAN" ref.json
```

A `true` result for `checkedAgainstReference` means the validator used the supplied rules. It cannot establish how recent those rules are. [Authenticated inspection](publishing.md#inspect-and-stage) reads current reference data directly.

Keep final files separate from proofs and originals. A practical layout uses `Design/AppStore/<locale>/` for iOS, a `macOS/` subfolder for Mac and `Design/AppStore/Reference/<locale>/<platform>/` for original captures and galleries. Preserve the app's existing layout when present.
