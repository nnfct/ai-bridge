#!/usr/bin/env node

import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCliArgs, printHelp } from "../src/core/arg-parser.js";
import { createRuntimeStore } from "../src/storage/runtime-store.js";
import { createCodexAdapter } from "../src/adapters/codex.js";
import { createClaudeAdapter } from "../src/adapters/claude.js";
import { runAutoMode } from "../src/modes/auto.js";
import { runMediatorMode } from "../src/modes/mediator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

function printRunResult(result) {
  console.log(`status: ${result.status}`);
  console.log(`stop_reason: ${result.stopReason}`);
  console.log(`run_id: ${result.run.runId}`);
  console.log(`run_dir: ${result.run.runDir}`);

  for (const turn of result.turns) {
    console.log(`\n[turn ${turn.turn}] ${turn.speaker}`);
    console.log(turn.reply);
  }
}

async function runDoctor(adapters, jsonOutput, smoke) {
  const report = {
    projectRoot,
    engines: await Promise.all([adapters.codex.doctor(), adapters.claude.doctor()]),
    note: smoke ? "includes real-turn smoke probes" : "version/auth only; pass --smoke for real-turn probes",
  };

  if (smoke) {
    report.smoke = {
      codex: await adapters.codex.smoke(),
      claude: await adapters.claude.smoke(),
    };
  }

  if (jsonOutput) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`project_root: ${report.projectRoot}`);
  for (const engine of report.engines) {
    console.log(`\n[${engine.engine}]`);
    console.log(`ok: ${engine.ok}`);
    console.log(`version: ${engine.version}`);
    console.log(`auth: ${engine.auth}`);
  }
}

async function main() {
  const { command, options } = parseCliArgs(process.argv.slice(2));
  const store = createRuntimeStore();
  const adapters = {
    codex: createCodexAdapter({
      dryRun: options.dryRun,
      model: options["codex-model"] || "",
      timeoutMs: options.timeoutMs,
    }),
    claude: createClaudeAdapter({
      dryRun: options.dryRun,
      model: options["claude-model"] || "",
      timeoutMs: options.timeoutMs,
    }),
  };

  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  if (command === "doctor") {
    await runDoctor(adapters, options.json, Boolean(options.smoke));
    return;
  }

  if (!options.task) {
    throw new Error("`--task` is required for auto and mediator modes.");
  }

  const common = {
    task: options.task,
    cwd: options.cwd,
    startSpeaker: options.startSpeaker,
    maxTurns: options.maxTurns,
    timeoutMs: options.timeoutMs,
    store,
    adapters,
    dryRun: options.dryRun,
    decisionScript: options.decisionScript,
  };

  if (command === "auto") {
    const result = await runAutoMode(common);
    printRunResult(result);
    return;
  }

  if (command === "mediator") {
    const result = await runMediatorMode(common);
    printRunResult(result);
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
