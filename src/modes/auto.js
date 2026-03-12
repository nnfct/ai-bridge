import { runBridge } from "../core/supervisor.js";

export async function runAutoMode(options) {
  return runBridge({
    ...options,
    mode: "auto",
  });
}
