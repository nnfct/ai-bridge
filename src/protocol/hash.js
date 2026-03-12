import crypto from "node:crypto";

export function stableHash(value) {
  const input = typeof value === "string" ? value : JSON.stringify(value);
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function normalizeForLoopDetection(text) {
  return String(text ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function createContextDigest(turns) {
  if (!Array.isArray(turns) || turns.length === 0) {
    return "";
  }

  return turns
    .slice(-3)
    .map((turn) => `${turn.speaker}: ${String(turn.reply).slice(0, 220)}`)
    .join("\n");
}
