# Apple Product Page Assets

An agent skill for creating App Store screenshots, preview videos, header and search artwork, and promotional text for iPhone, iPad and Mac. Start with real app captures, review a gallery, then stage or publish the approved media through App Store Connect.

## Install

Install for Codex, Claude Code and Gemini CLI with the [Skills CLI](https://github.com/vercel-labs/skills).

```sh
npx skills add gilzero/apple-product-page-assets-skill -g -a codex claude-code gemini-cli -y
```

With Bun, use the same command with `bunx`.

```sh
bunx skills add gilzero/apple-product-page-assets-skill -g -a codex claude-code gemini-cli -y
```

For a single agent, keep its name after `-a`. Omit `-g` to install in the current project. From a local checkout, run `npx skills add . -g -a codex claude-code gemini-cli -y`. Start a new agent session if the skill is missing from the current one.

## Try it

Open the app repository and ask your agent to use the skill.

> Use apple-product-page-assets to create an English (U.S.) iPhone and iPad gallery from this app. Show the finished workflow first. Save the originals and a contact sheet locally. Stop before upload.

You can also start with existing screenshots or validate a [media plan](references/plan.md). No Apple credentials are needed for local work.

## Requirements

Installation adds the skill files. Check the tools for your task from the installed directory or the repository root.

```sh
bash scripts/doctor.sh check
```

| Mode | Checks |
| --- | --- |
| `check` | Bun and ffprobe for local validation |
| `compose` | macOS with the Swift toolchain for captions and galleries |
| `ios` | Xcode and an available iOS Simulator runtime |
| `mac` | macOS 15+, Swift and Screen Recording access for window recording |
| `preview` | FFmpeg with libx264, AAC and ffprobe |
| `asc` | Validation tools, exported API key and issuer IDs, and a readable private key path |

Run `bash scripts/doctor.sh` for all local checks. The optional `asc` check makes no network requests.

## Workflow

1. [Capture and produce](references/production.md) real UI, original artwork and previews. Keep private data out of the captures.
2. [Plan and validate](references/plan.md) one platform, build and locale at a time. Choose a layout, colors and typeface. Inspect the gallery before upload.
3. [Stage and publish](references/publishing.md) only as requested. Uploading puts files in the Asset Library. Applying a plan changes placements and optional copy. Withdrawal and same-build resubmission use separate commands and require authorization.

The publishing helper handles an existing version with a valid attached build. It preserves the release setting and leaves other platforms alone. A queued review can lose its place after withdrawal.

## Development

Run `bun test` with FFmpeg and ffprobe available. The tests create temporary images and simulate App Store Connect, including interrupted writes and full galleries. They need no Apple account. The [skill instructions](SKILL.md) are the entry point for agents.
