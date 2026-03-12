import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRuntimeStore } from "../src/storage/runtime-store.js";

test("runtime store creates run artifacts", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-bridge-store-"));
  const store = createRuntimeStore({ dataDir: tempDir });
  const run = store.createRun({
    task: "Ship the bridge",
    mode: "auto",
    cwd: process.cwd(),
    dryRun: true,
    maxTurns: 2,
    startSpeaker: "codex",
  });

  store.appendEvent(run.runDir, { type: "test.event" });
  store.updateCheckpoint(run.runDir, { runId: run.runId, lastTurn: 1 });

  assert.ok(fs.existsSync(path.join(run.runDir, "manifest.json")));
  assert.ok(fs.existsSync(path.join(run.runDir, "events.ndjson")));
  assert.ok(fs.existsSync(path.join(run.runDir, "checkpoint.json")));
});
