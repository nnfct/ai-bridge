import test from "node:test";
import assert from "node:assert/strict";
import { extractStructuredJson } from "../src/adapters/base.js";
import { redactClaudeAuthPayload } from "../src/adapters/claude.js";
import { normalizeBridgeReply } from "../src/protocol/schema.js";

test("extractStructuredJson parses fenced json", () => {
  const parsed = extractStructuredJson("```json\n{\"reply\":\"hi\",\"stop_reason\":\"continue\"}\n```");
  assert.equal(parsed.reply, "hi");
  assert.equal(parsed.stop_reason, "continue");
});

test("extractStructuredJson finds structured_output envelope", () => {
  const parsed = extractStructuredJson(
    "{\"type\":\"result\",\"structured_output\":{\"reply\":\"ok\",\"stop_reason\":\"done\"}}"
  );
  assert.equal(parsed.reply, "ok");
  assert.equal(parsed.stop_reason, "done");
});

test("extractStructuredJson finds fenced json inside result string", () => {
  const parsed = extractStructuredJson(
    "{\"type\":\"result\",\"result\":\"```json\\n{\\n  \\\"reply\\\": \\\"ok\\\",\\n  \\\"stop_reason\\\": \\\"done\\\"\\n}\\n```\"}"
  );
  assert.equal(parsed.reply, "ok");
  assert.equal(parsed.stop_reason, "done");
});

test("extractStructuredJson finds structured json inside jsonl item text", () => {
  const parsed = extractStructuredJson(
    "{\"type\":\"thread.started\"}\n{\"type\":\"item.completed\",\"item\":{\"text\":\"{\\\"reply\\\":\\\"ok\\\",\\\"stop_reason\\\":\\\"done\\\"}\"}}"
  );
  assert.equal(parsed.reply, "ok");
  assert.equal(parsed.stop_reason, "done");
});

test("claude doctor redacts pii fields", () => {
  const redacted = redactClaudeAuthPayload({
    loggedIn: true,
    authMethod: "claude.ai",
    email: "user@example.com",
    orgId: "secret",
    subscriptionType: "max",
  });
  assert.deepEqual(redacted, {
    loggedIn: true,
    authMethod: "claude.ai",
    subscriptionType: "max",
  });
});

test("normalizeBridgeReply rejects invalid stop_reason", () => {
  assert.throws(
    () => normalizeBridgeReply({ reply: "x", stop_reason: "oops" }),
    /stop_reason/
  );
});
