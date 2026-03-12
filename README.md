# ai-bridge

Global standalone bridge between `codex` and `claude` with two modes:

- `mediator`: pause after each turn and let a human approve, edit, skip, or halt
- `auto`: alternate automatically until a stop condition fires

The project is intentionally CLI-native. It does not depend on `tmux` for transport.

## Requirements

- Node.js 20+
- `codex` on `PATH`
- `claude` on `PATH`

## Commands

```bash
npm test
npm run doctor
npm run doctor -- --smoke
npm run dry-run:auto
npm run dry-run:mediator
```

Direct use:

```bash
node ./bin/ai-bridge.js doctor
node ./bin/ai-bridge.js doctor --smoke
node ./bin/ai-bridge.js mediator --task "Debate the rollout plan." --dry-run
node ./bin/ai-bridge.js auto --task "Find the sharpest tradeoffs." --max-turns 4 --dry-run
```

## Runtime layout

- state/logs: `~/.local/share/ai-bridge/runs/<run-id>/`
- transcripts: `events.ndjson`
- checkpoints: `checkpoint.json`
- raw child output: `raw/*.log`

## Notes

- Codex runs through `codex exec --json --skip-git-repo-check`.
- Claude runs through `claude -p --output-format json`.
- The bridge enforces read-only/planning-style prompts by default.
- `auto` mode is usable, but `mediator` is the safer default for real runs.
- `tmux` can be added later as an observer UX, not as the core transport.
