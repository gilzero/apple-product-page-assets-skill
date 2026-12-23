# Apple Product Page Assets

Create App Store screenshots, preview videos and promotional text for iPhone, iPad and Mac with Codex, Claude Code or Gemini CLI. Use real app captures, review the gallery locally, then upload approved files to App Store Connect. Eligible iOS listings can also use header and search artwork.

## Install

Use the [Skills CLI](https://github.com/vercel-labs/skills) to install for all three agents across your projects.

```sh
npx skills add gilzero/apple-product-page-assets-skill -g -a codex claude-code gemini-cli -y
```

With Bun, run the equivalent command.

```sh
bunx skills add gilzero/apple-product-page-assets-skill -g -a codex claude-code gemini-cli -y
```

- **One agent** — Keep just its name after `-a`, for example `-a claude-code`.
- **One project** — Run the command in the app repository and omit `-g`.
- **Local checkout** — From the skill repository, run `npx skills add . -g -a codex claude-code gemini-cli -y`.

## Try it in your app

Start a new agent session in the app repository. Use the installed name `apple-product-page-assets` in your request.

**Create a gallery locally**

> Use apple-product-page-assets to create an English (U.S.) iPhone and iPad gallery. Lead with the finished result, then show how to get there. Save the original captures and a contact sheet. Stop before upload.

**Check an existing listing**

> Use apple-product-page-assets to compare my Mac media plan with the current English (U.S.) listing in App Store Connect. Report the attached build, missing files and differences in screenshot order. Make no changes.

**Upload approved files**

> Use apple-product-page-assets to upload the approved files in my iOS plan to the Asset Library. Report processing status. Leave placements, promotional text and App Review unchanged.

## Check your setup

The installer adds the skill files. Local validation uses [Bun](https://bun.sh/) and [ffprobe](https://ffmpeg.org/ffprobe.html) even if you installed with `npx`. For the global install above, run this from your app directory.

```sh
SKILL="$HOME/.agents/skills/apple-product-page-assets"
bash "$SKILL/scripts/doctor.sh" check
```

For a project install, use `SKILL="$PWD/.agents/skills/apple-product-page-assets"` from the app root. For a checkout, use `SKILL="$PWD"` from the skill root. If your agent uses a custom directory, find the folder containing [SKILL.md](SKILL.md) and `scripts/`.

Replace `check` with the mode for your task. The diagnostic script makes no App Store Connect requests.

| Mode | What it checks |
| --- | --- |
| `check` | Bun and ffprobe for offline media validation |
| `compose` | macOS and Swift for captions and galleries |
| `ios` | Xcode and an available iOS Simulator runtime |
| `mac` | macOS 15+, Swift and Screen Recording access for window recording |
| `preview` | FFmpeg with libx264, AAC and ffprobe |
| `asc` | Validation tools, exported API key and issuer IDs, and a readable private key path |

## Make your first proof

On a Mac, put an iPhone screenshot named `capture.png` in a new working folder. Save this example as `plan.json` beside it. Replace the caption with a feature visible in your screenshot.

```json
{
  "platform": "IOS",
  "gallery": "proof.jpg",
  "files": [
    {
      "type": "APP_SCREENSHOT",
      "group": "IPHONE_DYNAMIC_ISLAND_MEDIUM_PROFILE",
      "source": "capture.png",
      "path": "01-route.png",
      "title": "Plan your",
      "accent": "next walk"
    }
  ]
}
```

In that folder, with `SKILL` set as above, run the following commands. No Apple credentials are needed.

```sh
bash "$SKILL/scripts/doctor.sh" compose
swift "$SKILL/scripts/compose.swift" plan.json
bun "$SKILL/scripts/assets.ts" check plan.json
```

Open `01-route.png` at full size and `proof.jpg` at thumbnail size. The renderer preserves the original capture and refuses to overwrite either output. For another pass, choose fresh paths for both. The report shows `checkedAgainstReference: false` until you supply [Apple reference data](references/plan.md#local-production).

## Go from proof to listing

- [Capture and production](references/production.md) covers simulator capture, Mac window recording, preview encoding and artwork.
- [Media plans](references/plan.md) explain display groups, themes, gallery order and the target fields needed for account work.
- [Publishing and recovery](references/publishing.md) covers credentials, read-only inspection, upload, placement changes and same-build resubmission.

Uploading adds files to the Asset Library. Applying a plan updates the selected localization’s placements and optional promotional text. The publishing helper needs an existing version with a valid attached build. Withdrawing a queued submission restarts the review wait. Withdrawal and resubmission each require authorization.

## Update or remove

For a global GitHub install, use the command that matches your goal. You can substitute `bunx` for `npx`.

| Goal | Command |
| --- | --- |
| List installed skills | `npx skills list -g` |
| Check for changes | `npx skills check apple-product-page-assets -g` |
| Update this skill | `npx skills update apple-product-page-assets -g` |
| Remove this skill | `npx skills remove apple-product-page-assets -g` |

For project installs, run from the app root. Use `-p` in place of `-g` for check and update. Omit `-g` for list and remove. Start a new session if your agent still sees the old instructions.

## Contribute

Read [AGENTS.md](AGENTS.md) for the repository layout and verification steps. Run `bun test` from the checkout with FFmpeg and ffprobe installed. The tests use temporary images and a simulated App Store Connect account.
