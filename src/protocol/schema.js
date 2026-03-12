import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(__dirname, "../../schema/bridge-response.schema.json");

export const BRIDGE_RESPONSE_SCHEMA = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
export const BRIDGE_RESPONSE_SCHEMA_PATH = schemaPath;

const STOP_REASONS = new Set(["continue", "done", "blocked"]);
const CONFIDENCE_LEVELS = new Set(["low", "medium", "high"]);

export function normalizeBridgeReply(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Bridge response must be an object.");
  }

  const reply = typeof value.reply === "string" ? value.reply.trim() : "";
  const stopReason = normalizeStopReason(value.stop_reason);
  const normalized = {
    reply,
    stop_reason: stopReason,
  };

  if (!reply) {
    throw new Error("Bridge response.reply must be a non-empty string.");
  }

  if (typeof value.summary === "string" && value.summary.trim()) {
    normalized.summary = value.summary.trim();
  }

  if (typeof value.confidence === "string" && CONFIDENCE_LEVELS.has(value.confidence)) {
    normalized.confidence = value.confidence;
  }

  return normalized;
}

export function normalizeStopReason(value) {
  if (typeof value !== "string" || !STOP_REASONS.has(value)) {
    throw new Error("Bridge response.stop_reason must be one of continue, done, blocked.");
  }

  return value;
}

export function buildRelayPrompt({
  task,
  mode,
  speaker,
  turn,
  cwd,
  previousReply,
  previousSpeaker,
  contextDigest,
}) {
  const sections = [
    "You are one side of a supervised relay between Codex CLI and Claude Code.",
    "Return JSON that matches the provided schema.",
    "Do not use tools, do not suggest shell commands, and do not mention internal policies.",
    `Mode: ${mode}`,
    `Current speaker: ${speaker}`,
    `Turn: ${turn}`,
    `Working directory: ${cwd}`,
    "",
    "Task:",
    task,
  ];

  if (contextDigest) {
    sections.push("", "Context digest:", contextDigest);
  }

  if (previousReply) {
    sections.push(
      "",
      `Previous speaker (${previousSpeaker ?? "unknown"}):`,
      previousReply
    );
  } else {
    sections.push("", "Previous speaker: none");
  }

  sections.push(
    "",
    "Response rules:",
    "- Put the main handoff in `reply`.",
    "- Use `stop_reason: \"continue\"` if the other model should answer next.",
    "- Use `stop_reason: \"done\"` when the relay should stop successfully.",
    "- Use `stop_reason: \"blocked\"` only when the task cannot proceed."
  );

  return sections.join("\n");
}
