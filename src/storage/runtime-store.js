import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

export function createRuntimeStore({ dataDir } = {}) {
  const rootDir = dataDir ?? path.join(os.homedir(), ".local", "share", "ai-bridge");
  const runsDir = path.join(rootDir, "runs");

  function ensureBaseDirs() {
    fs.mkdirSync(runsDir, { recursive: true });
  }

  function createRun({ task, mode, cwd, dryRun, maxTurns, startSpeaker }) {
    ensureBaseDirs();
    const runId = crypto.randomUUID();
    const runDir = path.join(runsDir, runId);
    const rawDir = path.join(runDir, "raw");
    fs.mkdirSync(rawDir, { recursive: true });

    const manifest = {
      runId,
      task,
      mode,
      cwd,
      dryRun,
      maxTurns,
      startSpeaker,
      createdAt: new Date().toISOString(),
    };

    fs.writeFileSync(path.join(runDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    fs.writeFileSync(path.join(runDir, "events.ndjson"), "");
    fs.writeFileSync(path.join(runDir, "checkpoint.json"), `${JSON.stringify({ runId }, null, 2)}\n`);

    return {
      ...manifest,
      runDir,
      rawDir,
    };
  }

  function appendEvent(runDir, event) {
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      ...event,
    });
    fs.appendFileSync(path.join(runDir, "events.ndjson"), `${line}\n`);
  }

  function updateCheckpoint(runDir, checkpoint) {
    fs.writeFileSync(
      path.join(runDir, "checkpoint.json"),
      `${JSON.stringify(checkpoint, null, 2)}\n`
    );
  }

  function writeRawOutput(rawDir, fileName, content) {
    const target = path.join(rawDir, fileName);
    fs.writeFileSync(target, content);
    return target;
  }

  return {
    ensureBaseDirs,
    createRun,
    appendEvent,
    updateCheckpoint,
    writeRawOutput,
    rootDir,
    runsDir,
  };
}
