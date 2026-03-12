import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  spawnCommand,
  extractStructuredJson,
  assertProcessResult,
  AdapterProcessError,
} from "./base.js";
import { BRIDGE_RESPONSE_SCHEMA, normalizeBridgeReply, buildRelayPrompt } from "../protocol/schema.js";

export function redactClaudeAuthPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const allowedKeys = [
    "loggedIn",
    "authMethod",
    "apiProvider",
    "subscriptionType",
  ];

  return Object.fromEntries(
    Object.entries(value).filter(([key]) => allowedKeys.includes(key))
  );
}

export function createClaudeAdapter({ dryRun = false, model = "", timeoutMs = 90000 } = {}) {
  return {
    name: "claude",
    async runTurn(packet) {
      if (dryRun) {
        return {
          reply: `[dry-run claude] Turn ${packet.turn}: challenge the assumptions and refine acceptance criteria.`,
          stopReason: packet.turn >= 4 ? "done" : "continue",
          summary: "Claude dry-run reply",
          confidence: "medium",
          rawStdout: "",
          rawStderr: "",
          sessionPointer: packet.sessionPointer ?? crypto.randomUUID(),
        };
      }

      const prompt = buildRelayPrompt(packet);
      const sessionId = packet.sessionPointer ?? crypto.randomUUID();
      const args = [
        "-p",
        "--output-format",
        "json",
        "--tools",
        "",
        "--permission-mode",
        "default",
        "--json-schema",
        JSON.stringify(BRIDGE_RESPONSE_SCHEMA),
        "--session-id",
        sessionId,
      ];

      if (model) {
        args.push("--model", model);
      }

      args.push(prompt);

      const result = await spawnCommand({
        command: "claude",
        args,
        cwd: packet.cwd,
        env: process.env,
        timeoutMs,
      });
      assertProcessResult(result, "claude -p");

      let structured;
      try {
        structured = normalizeBridgeReply(extractStructuredJson(result.stdout));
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
        sessionPointer: sessionId,
      };
    },
    async smoke() {
      fs.mkdtempSync(path.join(os.tmpdir(), "ai-bridge-claude-smoke-"));
      const result = await this.runTurn({
        turn: 1,
        mode: "auto",
        task: 'Reply with JSON. Put "ok" in reply and "done" in stop_reason.',
        cwd: process.cwd(),
        speaker: "claude",
        previousSpeaker: null,
        previousReply: "",
        contextDigest: "",
        sessionPointer: null,
      });

      return {
        ok: result.reply === "ok" && result.stopReason === "done",
        reply: result.reply,
        stopReason: result.stopReason,
      };
    },
    async doctor() {
      const version = await spawnCommand({
        command: "claude",
        args: ["--version"],
        cwd: process.cwd(),
        env: process.env,
        timeoutMs: 10000,
      });
      const auth = await spawnCommand({
        command: "claude",
        args: ["auth", "status", "--json"],
        cwd: process.cwd(),
        env: process.env,
        timeoutMs: 10000,
      });

      let authJson = auth.stdout.trim();
      try {
        authJson = JSON.stringify(redactClaudeAuthPayload(JSON.parse(auth.stdout)), null, 2);
      } catch {}

      return {
        engine: "claude",
        ok: version.code === 0,
        version: version.stdout.trim(),
        auth: authJson || auth.stderr.trim(),
      };
    },
  };
}
