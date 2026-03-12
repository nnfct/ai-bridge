export function parseCliArgs(argv) {
  const [command = "help", ...rest] = argv;
  const options = {
    cwd: process.cwd(),
    startSpeaker: "codex",
    maxTurns: 6,
    timeoutMs: 90000,
    dryRun: false,
    json: false,
    decisionScript: [],
  };

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];

    if (token === "--dry-run") {
      options.dryRun = true;
      continue;
    }

    if (token === "--json") {
      options.json = true;
      continue;
    }

    if (!token.startsWith("--")) {
      continue;
    }

    const key = token.slice(2);
    const nextValue = rest[index + 1];

    if (nextValue == null || nextValue.startsWith("--")) {
      options[key] = true;
      continue;
    }

    options[key] = nextValue;
    index += 1;
  }

  if (typeof options["max-turns"] === "string") {
    options.maxTurns = Number.parseInt(options["max-turns"], 10);
  }

  if (typeof options["timeout-ms"] === "string") {
    options.timeoutMs = Number.parseInt(options["timeout-ms"], 10);
  }

  if (typeof options["start-speaker"] === "string") {
    options.startSpeaker = options["start-speaker"];
  }

  if (typeof options["decision-script"] === "string") {
    options.decisionScript = options["decision-script"]
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  if (typeof options.task !== "string" || !options.task.trim()) {
    options.task = "";
  }

  if (typeof options.cwd !== "string" || !options.cwd.trim()) {
    options.cwd = process.cwd();
  }

  return {
    command,
    options,
  };
}

export function printHelp() {
  console.log(`ai-bridge

Usage:
  ai-bridge doctor [--json] [--smoke]
  ai-bridge mediator --task "..." [--cwd PATH] [--max-turns N] [--start-speaker codex|claude] [--dry-run]
  ai-bridge auto --task "..." [--cwd PATH] [--max-turns N] [--start-speaker codex|claude] [--dry-run]

Useful flags:
  --decision-script approve,halt   Scripted decisions for mediator mode
  --codex-model MODEL              Optional Codex model override
  --claude-model MODEL             Optional Claude model override
  --timeout-ms 90000               Per-turn timeout
  --smoke                          Run a cheap real-turn probe in doctor
  --json                           JSON output for doctor
`);
}
