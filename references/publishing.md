# App Store Connect publishing

## Confirm scope

Use the authority granted for this task. Generation is local. Upload stages files. An approved listing update can attach media and edit the requested copy. Withdrawal and submission each need authorization. If the version is locked and the user has yet to decide, explain that withdrawal restarts the review wait. Leave the review in place while staging files.

Use one [plan](plan.md) per platform, version and locale. Set `SKILL` to the skill directory, `PLAN` to the JSON path and `WORK` to an existing private working directory excluded from Git. Use the app’s existing credentials. The Bun helpers read these environment variables.

- `APP_STORE_CONNECT_API_KEY_ID`
- `APP_STORE_CONNECT_API_ISSUER_ID`
- `APP_STORE_CONNECT_API_KEY_PATH` pointing to the private key

Run `bash "$SKILL/scripts/doctor.sh" asc` for exported variables. For a trusted local environment file, pass `--env-file="$ENV_FILE"` immediately after `bun` instead. Keep keys, signed URLs, snapshots and raw API responses out of commits and public logs. Run the tools only with trusted local plans and snapshots. Review all input paths and media before upload.

## Choose the command

Read each result before continuing. For a write, set the confirmation variable to the ID you independently checked for this operation. The field names below refer to the command’s printed JSON.

| Command | Effect | Confirmation |
| --- | --- | --- |
| `assets.ts inspect` | Reads current rules, target, library and placements | None |
| `assets.ts upload` | Stages missing files in the shared library | `APP_ID` matches `target.appId` from inspection |
| `publish.ts snapshot` | Saves the original listing and planned edits in a new local file | None |
| `publish.ts status` | Compares the saved operation with live state | None |
| `publish.ts withdraw` | Cancels the matching waiting review | `ORIGINAL_SUBMISSION_ID` from `originalSubmission` |
| `publish.ts apply` | Changes the selected localization’s placements and requested copy | `LOCALE_ID` from `localeId` |
| `publish.ts resubmit` | Queues the same build after an authorized withdrawal | `BUILD_RESOURCE_ID` from `buildId` |

The original snapshot file stores internal field names. Use the printed `snapshot` or `status` report to find the confirmation IDs. The visible build number in the plan and the locale code are unsuitable as confirmation IDs.

## Inspect and stage

The bundled commands require an existing version, a valid attached build and the requested localization. They check the app and bundle IDs, platform, version, build number and locale. They never attach a binary. For a library-only task without a version, use the project’s existing client and [Apple’s Asset Library API](https://developer.apple.com/documentation/appstoreconnectapi/app-asset-library).

```sh
bun "$SKILL/scripts/assets.ts" inspect "$PLAN"
```

This is a read-only inspection. Check the target, file matches, current inventory, placement IDs and any device-specific overrides. It reads `/v1/appAssetLibraryRefData` for current specifications and limits. For older uploads with different names, confirm provenance and pin each verified `assetId` in the plan.

Run the following only for requested uploads.

```sh
bun "$SKILL/scripts/assets.ts" upload "$PLAN" "$APP_ID"
bun "$SKILL/scripts/assets.ts" inspect "$PLAN"
```

The helper checks the entire batch for invalid files, mismatched pins, ambiguous matches and blocked reservations before its first upload. It reuses compatible matches by the generated filename with a content hash, category, media kind and size. New uploads use [Apple’s reservation, transfer and commit process](https://developer.apple.com/documentation/appstoreconnectapi/uploading-and-managing-image-assets). An interrupted transfer can leave a reservation. Inspect it before retrying. Never repeat a reservation blindly.

Monitor `inspect` at increasing intervals for a bounded period. Investigate `FAILED`, `REJECTED` or `AWAITING_UPLOAD` using the library resource and its state details. A rerun can reuse completed uploads. The helper cannot resume a partial byte transfer. Report unresolved processing. A `ready` result checks processing and specification compatibility. Apple can still restrict placement based on [submission status](https://developer.apple.com/help/app-store-connect/reference/app-information/app-and-submission-statuses). Stop after inspection when the user requested staging only.

## Snapshot the intended change

For listing updates, finish staging all replacements first. Remove `promotionalText` from the plan unless a copy change was requested. List only authorized placements to detach in `removePlacementIds`. Choose a new private path ending in `.snapshot.json` in an ignored working directory. Keep the same plan, files and snapshot throughout that operation.

```sh
SNAP="$WORK/ios-en-US.snapshot.json"
bun "$SKILL/scripts/publish.ts" snapshot "$PLAN" "$SNAP"
bun "$SKILL/scripts/publish.ts" status "$PLAN" "$SNAP"
```

Both commands are read-only on Apple’s side. Snapshot saves the original release setting, build resource, locale, copy, placement IDs and order, other platform submissions and intended edits. Check the proposed additions, removals, final groups and copy. If `desiredOrderMatches` and `copyMatches` are already true, leave the review alone.

The helper supports a matching single-item waiting submission or an editable version without an open submission. Stop on a shared review, an unexpected draft, unknown placement state or a mismatched target. For a multi-locale refresh, stage and assess every locale first. Coordinate one withdrawal and one final submission per platform. Snapshot additional locales while editable, then apply and verify all of them before resubmission. Each snapshot verifies its own locale only.

## Withdraw only when authorized

Skip this step for an editable version. Use `originalSubmission` from the verified snapshot. Recheck that the authorized platform and version match. A review that has advanced or acquired additional items blocks cancellation.

```sh
bun "$SKILL/scripts/publish.ts" withdraw "$PLAN" "$SNAP" "$ORIGINAL_SUBMISSION_ID"
```

The command checks the original build, release mode, submission and complete item list, requests cancellation and waits for an editable version without an active review. A canceled submission may leave the version in `DEVELOPER_REJECTED`. If cancellation takes longer, check `status` before resuming.

## Apply and verify

Use `localeId` from the snapshot. The command creates and checks [placements and display order](https://developer.apple.com/documentation/appstoreconnectapi/placing-assets-on-your-app-store-surfaces), then saves the requested promotional text. It adds media before detaching old placements where capacity permits. At capacity it frees one authorized slot at a time. Shared library files remain intact.

```sh
bun "$SKILL/scripts/publish.ts" apply "$PLAN" "$SNAP" "$LOCALE_ID"
bun "$SKILL/scripts/publish.ts" status "$PLAN" "$SNAP"
```

After a successful apply, expect `desiredOrderMatches`, `inventoryMatchesReceipt`, `copyMatches` and `allAssetsReady` to be `true` and `pending` to be `null`. A matching receipt alone can describe the original inventory before any edits. Compare the placement counts and gallery order for each device. Stop here unless resubmission was requested.

For copy-only work, use the app’s client to patch only `promotionalText` on the exact version localization and read it back. Do not withdraw a review for an editable copy-only change.

## Resubmit the same build

Use `buildId` from the original withdrawal snapshot. This is the Apple resource ID, distinct from the visible build number. The helper only replaces a review it withdrew. It checks the requested placements, copy, release mode and build, creates a draft, attaches just that version and verifies the complete item list before submitting.

```sh
bun "$SKILL/scripts/publish.ts" resubmit "$PLAN" "$SNAP" "$BUILD_RESOURCE_ID"
bun "$SKILL/scripts/publish.ts" status "$PLAN" "$SNAP"
```

Verify the new submission ID and status, attached version and build, media and other platform submission IDs. Report waiting for review separately from approval or release.

## Recover an interrupted command

- Run `status` first. Compare `pending.step` with the live state. Wait for processing and eventual consistency. Resume the same command with its original confirmation ID when the effect is visible. The helper reconciles the completed step before continuing.
- If you independently confirm that the request had no effect and the original authorization still applies, append the current `pending.token` as the final argument to that same command. It permits retrying only the recorded step. Never automate retries with that token.
- If a new draft appeared without a confirmed ID, inspect its origin and all items with the project client. The helper refuses to adopt an unknown draft. Stop for unexpected changes or uncertain ownership. Preserve the snapshot and keep incomplete listings out of review.
- A local `.lock` file protects an active mutation. Only remove a stale lock after confirming the process stopped. Never edit a snapshot to force a match. To restore prior media, use the recorded library IDs and order in a separately authorized recovery plan.
