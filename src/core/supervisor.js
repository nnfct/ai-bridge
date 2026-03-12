import { stableHash, normalizeForLoopDetection, createContextDigest } from "../protocol/hash.js";

function nextSpeaker(speaker) {
  return speaker === "codex" ? "claude" : "codex";
}

export async function runBridge({
  task,
  mode,
  cwd,
  startSpeaker,
  maxTurns,
  timeoutMs,
  store,
  adapters,
  decisionProvider,
  dryRun,
}) {
  const run = store.createRun({
    task,
    mode,
    cwd,
    dryRun,
    maxTurns,
    startSpeaker,
  });
  const turns = [];
  const recentHashes = [];
  const sessionPointers = {
    codex: null,
    claude: null,
  };

  let currentSpeaker = startSpeaker;
  let previousRelay = null;

  for (let turn = 1; turn <= maxTurns; turn += 1) {
    const packet = {
      runId: run.runId,
      turn,
      mode,
      task,
      cwd,
      speaker: currentSpeaker,
      previousSpeaker: previousRelay?.speaker ?? null,
      previousReply: previousRelay?.reply ?? "",
      contextDigest: createContextDigest(turns.filter((item) => item.includeInDigest !== false)),
      timeoutMs,
      sessionPointer: sessionPointers[currentSpeaker],
    };

    store.appendEvent(run.runDir, {
      type: "turn.started",
      speaker: currentSpeaker,
      turn,
    });

    let result;
    try {
      result = await adapters[currentSpeaker].runTurn(packet, run);
    } catch (error) {
      if (typeof error.rawStdout === "string") {
        store.writeRawOutput(
          run.rawDir,
          `${String(turn).padStart(2, "0")}-${currentSpeaker}.stdout.log`,
          error.rawStdout
        );
      }
      if (typeof error.rawStderr === "string") {
        store.writeRawOutput(
          run.rawDir,
          `${String(turn).padStart(2, "0")}-${currentSpeaker}.stderr.log`,
          error.rawStderr
        );
      }
      store.appendEvent(run.runDir, {
        type: "turn.error",
        speaker: currentSpeaker,
        turn,
        error: error.message,
        code: error.code ?? null,
        signal: error.signal ?? null,
        timedOut: error.timedOut ?? false,
      });
      return {
        status: "error",
        stopReason: "adapter_error",
        run,
        turns,
        error: error.message,
      };
    }

    sessionPointers[currentSpeaker] = result.sessionPointer ?? sessionPointers[currentSpeaker];
    store.writeRawOutput(
      run.rawDir,
      `${String(turn).padStart(2, "0")}-${currentSpeaker}.stdout.log`,
      result.rawStdout ?? ""
    );
    store.writeRawOutput(
      run.rawDir,
      `${String(turn).padStart(2, "0")}-${currentSpeaker}.stderr.log`,
      result.rawStderr ?? ""
    );

    store.appendEvent(run.runDir, {
      type: "turn.completed",
      speaker: currentSpeaker,
      turn,
      stopReason: result.stopReason,
      replyPreview: result.reply.slice(0, 200),
    });

    let forwardedReply = result.reply;
    let decision = { action: "approve" };

    if (mode === "mediator" && typeof decisionProvider === "function") {
      decision = await decisionProvider({
        currentSpeaker,
        nextSpeaker: nextSpeaker(currentSpeaker),
        result,
        turn,
      });
      store.appendEvent(run.runDir, {
        type: "turn.decision",
        speaker: currentSpeaker,
        turn,
        action: decision.action,
      });

      if (decision.action === "edit" && typeof decision.reply === "string" && decision.reply.trim()) {
        forwardedReply = decision.reply.trim();
      }
    }

    const includeInDigest = decision.action !== "skip";
    const normalizedHash = includeInDigest
      ? stableHash(normalizeForLoopDetection(forwardedReply))
      : null;
    const repeated = normalizedHash ? recentHashes.slice(-2).includes(normalizedHash) : false;
    if (normalizedHash) {
      recentHashes.push(normalizedHash);
    }

    const turnRecord = {
      speaker: currentSpeaker,
      turn,
      reply: forwardedReply,
      stopReason: result.stopReason,
      confidence: result.confidence ?? null,
      summary: result.summary ?? null,
      includeInDigest,
    };
    turns.push(turnRecord);
    store.updateCheckpoint(run.runDir, {
      runId: run.runId,
      lastTurn: turn,
      currentSpeaker,
      nextSpeaker: nextSpeaker(currentSpeaker),
      sessionPointers,
      turns,
    });

    if (decision.action === "halt") {
      return {
        status: "halted",
        stopReason: "mediator_halt",
        run,
        turns,
      };
    }

    if (repeated) {
      return {
        status: "stopped",
        stopReason: "repeat_detected",
        run,
        turns,
      };
    }

    if (result.stopReason !== "continue") {
      return {
        status: "completed",
        stopReason: result.stopReason,
        run,
        turns,
      };
    }

    if (decision.action === "skip") {
      previousRelay = null;
    } else {
      previousRelay = {
        speaker: currentSpeaker,
        reply: forwardedReply,
      };
    }

    currentSpeaker = nextSpeaker(currentSpeaker);
  }

  return {
    status: "stopped",
    stopReason: "max_turns",
    run,
    turns,
  };
}
