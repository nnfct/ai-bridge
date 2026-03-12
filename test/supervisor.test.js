import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRuntimeStore } from "../src/storage/runtime-store.js";
import { runAutoMode } from "../src/modes/auto.js";

function createMockAdapters() {
  return {
    codex: {
      async runTurn(packet) {
        return {
          reply: `codex reply ${packet.turn}`,
          stopReason: "continue",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: `codex-${packet.turn}`,
        };
      },
    },
    claude: {
      async runTurn(packet) {
        return {
          reply: packet.turn >= 2 ? "claude says done" : "claude reply",
          stopReason: packet.turn >= 2 ? "done" : "continue",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: `claude-${packet.turn}`,
        };
      },
    },
  };
}

test("auto mode completes when adapter returns done", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-bridge-test-"));
  const store = createRuntimeStore({ dataDir: tempDir });
  const result = await runAutoMode({
    task: "Review the launch plan",
    cwd: process.cwd(),
    startSpeaker: "codex",
    maxTurns: 4,
    timeoutMs: 1000,
    dryRun: false,
    store,
    adapters: createMockAdapters(),
  });

  assert.equal(result.status, "completed");
  assert.equal(result.stopReason, "done");
  assert.equal(result.turns.length, 2);
  assert.ok(fs.existsSync(path.join(result.run.runDir, "events.ndjson")));
});
