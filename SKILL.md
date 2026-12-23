---
name: apple-product-page-assets
description: Create and refresh Apple App Store product page assets for iPhone, iPad, iPhone Duo and Mac. Use for real app screenshots, preview videos, header and search artwork, promotional text, App Store Connect Asset Library uploads, placement checks and authorized same-build resubmissions after media changes.
---

# Apple product page assets

Keep the app, targets, languages, requested deliverables and release state in view. An asset refresh can use the same binary. Check local release instructions and use the project's existing tools when they cover the task. Work in the app repository, with generated working files in an ignored directory. Resolve skill resources relative to this file.

## Choose the scope

- **Generate** produces the requested local files, a visual proof and any requested package. No account access is needed for offline work.
- **Upload** includes sending the requested media to the correct app’s Asset Library. If the user wants the listing updated, attach the files and save the requested copy where editable. Distinguish uploaded files from active placements and submitted items.
- **Review** is a separate action. Check the user's authorization before removing, submitting or resubmitting a version. If authorized already, proceed within that scope. A locked version can still have assets staged in the library. Explain the review queue impact if a new decision is needed.
- **Repository handoff** follows the user’s local conventions for docs, commits and pushes when requested. Preserve finished files, approved originals and galleries. Exclude secrets, signed URLs, temporary tools, upload receipts and redundant ZIPs.

## Produce the listing

Set `SKILL` to the directory containing this file. Before using a bundled tool, run `bash "$SKILL/scripts/doctor.sh" MODE` for the relevant mode. Choose `ios` or `mac` for capture, `compose` for screenshot design, `preview` for encoding, `check` for offline verification and `asc` for exported account settings. Resolve missing dependencies for the requested phase only. The checks make no account calls.

1. Resolve platform, device families, locale and build from the project and the user's selection. For account work, read the actual version and submission for each platform. A shared bundle ID and build number can identify different binaries.
2. Follow [capture and production](references/production.md) for real UI, original artwork, captions, preview encoding and visual review. Use the app's own branding and a small, believable example. Show the outcome early. Keep the product promise specific to that platform.
3. Follow [the asset plan](references/plan.md) for a machine-readable inventory, local checks and the optional bundled tools. Never glob a whole design directory into an upload. Keep the finished gallery order explicit.
4. For App Store Connect work, follow [publishing and verification](references/publishing.md). Use `assets.ts` for inspection and staging. Use `publish.ts` to snapshot, apply and verify approved listing changes. Run its withdrawal or resubmission commands only when authorized. Respect platform eligibility even when creative assets share an app-level library.
5. Hand back the files or links. For remote work, report the exact platform, version, build, asset counts, saved copy, placement status and review state you verified. Identify anything still processing, locked, rejected or omitted and why.
