import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRuntimeStore } from "../src/storage/runtime-store.js";
import { runMediatorMode } from "../src/modes/mediator.js";

test("mediator mode honors scripted halt", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-bridge-mediator-"));
  const store = createRuntimeStore({ dataDir: tempDir });
  const adapters = {
    codex: {
      async runTurn() {
        return {
          reply: "codex proposes a change",
          stopReason: "continue",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: null,
        };
      },
    },
    claude: {
      async runTurn() {
        return {
          reply: "claude would answer next",
          stopReason: "continue",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: null,
        };
      },
    },
  };

  const result = await runMediatorMode({
    task: "Review the bridge architecture",
    cwd: process.cwd(),
    startSpeaker: "codex",
    maxTurns: 4,
    timeoutMs: 1000,
    dryRun: false,
    store,
    adapters,
    decisionScript: ["halt"],
  });

  assert.equal(result.status, "halted");
  assert.equal(result.stopReason, "mediator_halt");
  assert.equal(result.turns.length, 1);
});

test("mediator skip excludes skipped turn from future context digest", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-bridge-skip-"));
  const store = createRuntimeStore({ dataDir: tempDir });
  const seenDigests = [];
  const adapters = {
    codex: {
      async runTurn() {
        return {
          reply: "SECRET-SHOULD-BE-SKIPPED",
          stopReason: "continue",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: null,
        };
      },
    },
    claude: {
      async runTurn(packet) {
        seenDigests.push(packet.contextDigest);
        return {
          reply: "done",
          stopReason: "done",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: null,
        };
      },
    },
  };

  const result = await runMediatorMode({
    task: "Check skip behavior",
    cwd: process.cwd(),
    startSpeaker: "codex",
    maxTurns: 3,
    timeoutMs: 1000,
    dryRun: false,
    store,
    adapters,
    decisionScript: ["skip", "approve"],
  });

  assert.equal(result.status, "completed");
  assert.deepEqual(seenDigests, [""]);
});

test("repeat detection hashes forwarded mediator text", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-bridge-repeat-"));
  const store = createRuntimeStore({ dataDir: tempDir });
  let count = 0;
  let claudeCount = 0;
  const adapters = {
    codex: {
      async runTurn() {
        count += 1;
        return {
          reply: "ORIGINAL",
          stopReason: count >= 3 ? "done" : "continue",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: null,
        };
      },
    },
    claude: {
      async runTurn() {
        claudeCount += 1;
        return {
          reply: `OTHER-${claudeCount}`,
          stopReason: "continue",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: null,
        };
      },
    },
  };

  const result = await runMediatorMode({
    task: "Check repeat hashing",
    cwd: process.cwd(),
    startSpeaker: "codex",
    maxTurns: 5,
    timeoutMs: 1000,
    dryRun: false,
    store,
    adapters,
    decisionScript: ["edit:FORWARDED-A", "approve", "edit:FORWARDED-B", "approve"],
  });

  assert.notEqual(result.stopReason, "repeat_detected");
});
