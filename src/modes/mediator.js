import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { runBridge } from "../core/supervisor.js";

function buildScriptDecision(script, indexRef) {
  const instruction = script[indexRef.current] ?? "approve";
  indexRef.current += 1;

  if (instruction.startsWith("edit:")) {
    return {
      action: "edit",
      reply: instruction.slice("edit:".length),
    };
  }

  if (instruction === "halt" || instruction === "skip") {
    return {
      action: instruction,
    };
  }

  return {
    action: "approve",
  };
}

export async function runMediatorMode(options) {
  const scriptIndex = { current: 0 };
  const rl = options.decisionScript.length === 0
    ? readline.createInterface({ input, output })
    : null;

  const result = await runBridge({
    ...options,
    mode: "mediator",
    decisionProvider: async ({ currentSpeaker, nextSpeaker, result: turnResult, turn }) => {
      if (options.decisionScript.length > 0) {
        return buildScriptDecision(options.decisionScript, scriptIndex);
      }

      console.log(`\n[turn ${turn}] ${currentSpeaker} -> ${nextSpeaker}`);
      console.log(turnResult.reply);
      const action = (await rl.question("Decision [approve/edit/skip/halt]: ")).trim().toLowerCase();

      if (action === "edit") {
        const reply = await rl.question("Edited relay text: ");
        return { action: "edit", reply };
      }

      if (action === "skip" || action === "halt") {
        return { action };
      }

      return { action: "approve" };
    },
  });

  await rl?.close();
  return result;
}
