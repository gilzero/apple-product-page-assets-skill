# Maintaining Apple Product Page Assets

- Keep `SKILL.md` at the repository root so the Skills CLI can discover it. Resolve bundled scripts and references relative to the installed skill.
- Keep the workflow portable across Codex, Claude Code and Gemini CLI. Avoid machine-specific paths, account details and client-specific tool requirements.
- Use Bun for TypeScript. Run `bun test` with FFmpeg installed. Keep tests offline and use synthetic media and simulated account data.
- Keep account reads, uploads, placement edits, withdrawal and resubmission separately scoped. Never use live review actions to test a change.
- Check both installation and the installed files in a temporary home directory before publishing installer changes. Keep local captures, keys and operation snapshots out of Git.
