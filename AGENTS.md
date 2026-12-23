# Maintaining Apple Product Page Assets

## Where changes belong

| File | Responsibility |
| --- | --- |
| [README.md](README.md) | Installation, first local proof, updates and removal |
| [SKILL.md](SKILL.md) | Agent discovery, scope and routing to detailed instructions |
| [agents/openai.yaml](agents/openai.yaml) | Codex display name, description and default prompt |
| [Capture guide](references/production.md) | Real UI capture, window recording, artwork and playback checks |
| [Plan guide](references/plan.md) | JSON fields, themes, display groups and local validation |
| [Publishing guide](references/publishing.md) | Credentials, operation boundaries, confirmations and recovery |

Keep `SKILL.md` at the root and use `apple-product-page-assets` as the installed name. The GitHub repository name ends in `-skill`. Resolve bundled files relative to the skill directory and media paths relative to the plan. The agent normally runs inside a separate app repository.

## Editing the workflow

- Keep the main instructions portable across Codex, Claude Code and Gemini CLI. Put optional client-specific metadata in `agents/`.
- Update the matching reference when a script changes an argument, accepted field, output or failure mode. Check the README example whenever the renderer or validator changes.
- Keep local work usable without credentials. Separate account reads, library uploads, listing edits, withdrawal and resubmission. Preserve the target build, release setting, unrelated placements and other platforms.
- Check Apple’s current reference data before changing examples of dimensions or placement limits. Keep examples fictional. Exclude private captures, account identifiers, keys, signed URLs, API responses and snapshots from commits.

## Verification

Use Bun for TypeScript and FFmpeg for media fixtures. Run checks from the skill checkout.

```sh
bash scripts/doctor.sh check
bash scripts/doctor.sh preview
bun test
git diff --check
```

- **Docs** — Check relative links and JSON examples. Run [the first proof](README.md#make-your-first-proof) in a fresh directory with a disposable capture. Confirm the original stays unchanged and a second run refuses to overwrite the outputs.
- **Installation** — Use a temporary home and an empty app directory. Redirect agent configuration paths there too. Verify the installed `SKILL.md`, scripts and references for both global and project installs. Check the Claude Code link as well as the shared directory used by Codex and Gemini CLI.
- **Media** — Run the relevant `doctor.sh` mode on macOS. Inspect the gallery and individual screenshots at their intended sizes. Play exported previews and inspect their streams.
- **Publishing** — Exercise [the offline workflow tests](tests/workflow.test.ts) with synthetic media and simulated account data. Include interrupted requests, stale targets and full groups when changing those paths. Never use live uploads or review actions as tests.
