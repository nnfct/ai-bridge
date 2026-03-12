import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  spawnCommand,
  extractStructuredJson,
  assertProcessResult,
  AdapterProcessError,
} from "./base.js";
import { BRIDGE_RESPONSE_SCHEMA_PATH, normalizeBridgeReply, buildRelayPrompt } from "../protocol/schema.js";

function findSessionPointer(text) {
  const lines = String(text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    try {
      const parsed = JSON.parse(line);
      const value = findFirstSessionValue(parsed);
      if (value) {
        return value;
      }
    } catch {}
  }

  return null;
}

function findFirstSessionValue(value) {
  if (!value || typeof value !== "object") {
    return null;
  }

  for (const key of ["thread_id", "session_id", "sessionId"]) {
    if (typeof value[key] === "string" && value[key]) {
      return value[key];
    }
  }

  for (const nested of Object.values(value)) {
    const found = findFirstSessionValue(nested);
    if (found) {
      return found;
    }
  }

  return null;
}

export function createCodexAdapter({ dryRun = false, model = "", timeoutMs = 90000 } = {}) {
  return {
    name: "codex",
    async runTurn(packet, context) {
      if (dryRun) {
        return {
          reply: `[dry-run codex] Turn ${packet.turn}: tighten the task around "${packet.task.slice(0, 48)}".`,
          stopReason: packet.turn >= 3 ? "done" : "continue",
          summary: "Codex dry-run reply",
          confidence: "medium",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: null,
        };
      }

      const messagePath = path.join(
        context.rawDir,
        `codex-turn-${String(packet.turn).padStart(2, "0")}.json`
      );
      const prompt = buildRelayPrompt(packet);
      const args = packet.sessionPointer
        ? [
            "exec",
            "resume",
            "--json",
            "--skip-git-repo-check",
            "--output-schema",
            BRIDGE_RESPONSE_SCHEMA_PATH,
            "-o",
            messagePath,
            packet.sessionPointer,
          ]
        : [
            "exec",
            "--json",
            "--skip-git-repo-check",
            "-s",
            "read-only",
            "-C",
            packet.cwd,
            "--output-schema",
            BRIDGE_RESPONSE_SCHEMA_PATH,
            "-o",
            messagePath,
          ];

      if (model) {
        args.push("--model", model);
      }

      args.push(prompt);

      const result = await spawnCommand({
        command: "codex",
        args,
        cwd: packet.cwd,
        env: process.env,
        timeoutMs,
      });
      assertProcessResult(result, "codex exec");

      const rawMessage = fs.existsSync(messagePath)
        ? fs.readFileSync(messagePath, "utf8")
        : result.stdout;
      let structured;
      try {
        structured = normalizeBridgeReply(extractStructuredJson(rawMessage));
      } catch (error) {
        throw new AdapterProcessError(error.message, result);
      }

      return {
        reply: structured.reply,
        stopReason: structured.stop_reason,
        summary: structured.summary,
        confidence: structured.confidence,
        rawStdout: result.stdout,
        rawStderr: result.stderr,
        sessionPointer: findSessionPointer(result.stdout),
      };
    },
    async smoke() {
      const rawDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-bridge-codex-smoke-"));
      const result = await this.runTurn(
        {
          turn: 1,
          mode: "auto",
          task: 'Reply with JSON. Put "ok" in reply and "done" in stop_reason.',
          cwd: process.cwd(),
          speaker: "codex",
          previousSpeaker: null,
          previousReply: "",
          contextDigest: "",
          sessionPointer: null,
        },
        { rawDir }
      );

      return {
        ok: result.reply === "ok" && result.stopReason === "done",
        reply: result.reply,
        stopReason: result.stopReason,
      };
    },
    async doctor() {
      const version = await spawnCommand({
        command: "codex",
        args: ["--version"],
        cwd: process.cwd(),
        env: process.env,
        timeoutMs: 10000,
      });
      const login = await spawnCommand({
        command: "codex",
        args: ["login", "status"],
        cwd: process.cwd(),
        env: process.env,
        timeoutMs: 10000,
      });

      return {
        engine: "codex",
        ok: version.code === 0,
        version: version.stdout.trim(),
        auth: login.stdout.trim() || login.stderr.trim(),
      };
    },
  };
}
