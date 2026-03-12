import { spawn } from "node:child_process";

export class AdapterProcessError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "AdapterProcessError";
    this.code = details.code ?? null;
    this.signal = details.signal ?? null;
    this.timedOut = Boolean(details.timedOut);
    this.rawStdout = details.stdout ?? "";
    this.rawStderr = details.stderr ?? "";
  }
}

export async function spawnCommand({
  command,
  args,
  cwd,
  env,
  timeoutMs,
}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 1000).unref();
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("close", (code, signal) => {
      clearTimeout(timeout);
      resolve({
        code,
        signal,
        stdout,
        stderr,
        timedOut,
      });
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      resolve({
        code: null,
        signal: null,
        stdout,
        stderr: `${stderr}\n${error.message}`.trim(),
        timedOut,
      });
    });
  });
}

export function extractStructuredJson(input) {
  const text = String(input ?? "").trim();

  if (!text) {
    throw new Error("No structured output found.");
  }

  const direct = tryParseStructured(text);
  if (direct) {
    return direct;
  }

  const fencedMatch = text.match(/```json\s*([\s\S]*?)```/i);
  if (fencedMatch) {
    const fenced = tryParseStructured(fencedMatch[1]);
    if (fenced) {
      return fenced;
    }
  }

  for (const line of text.split("\n")) {
    const parsed = tryParseStructured(line.trim());
    if (parsed) {
      return parsed;
    }
  }

  throw new Error("Unable to parse structured JSON output.");
}

export function assertProcessResult(result, label) {
  if (result.timedOut) {
    throw new AdapterProcessError(`${label} timed out.`, result);
  }

  if (result.code !== 0) {
    throw new AdapterProcessError(
      `${label} exited with code ${result.code ?? "unknown"}.`,
      result
    );
  }
}

function tryParseStructured(text) {
  if (!text) {
    return null;
  }

  try {
    const parsed = JSON.parse(text);
    return findStructuredPayload(parsed);
  } catch {
    return null;
  }
}

function findStructuredPayload(value) {
  if (!value) {
    return null;
  }

  if (typeof value === "string") {
    const direct = tryParseStructured(value);
    if (direct) {
      return direct;
    }

    const fencedMatch = value.match(/```json\s*([\s\S]*?)```/i);
    if (fencedMatch) {
      const fenced = tryParseStructured(fencedMatch[1]);
      if (fenced) {
        return fenced;
      }
    }

    const objectMatch = value.match(/\{[\s\S]*\}/);
    if (objectMatch) {
      const objectPayload = tryParseStructured(objectMatch[0]);
      if (objectPayload) {
        return objectPayload;
      }
    }

    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findStructuredPayload(item);
      if (found) {
        return found;
      }
    }
    return null;
  }

  if (typeof value !== "object") {
    return null;
  }

  if (typeof value.reply === "string" && typeof value.stop_reason === "string") {
    return value;
  }

  if (value.structured_output) {
    const found = findStructuredPayload(value.structured_output);
    if (found) {
      return found;
    }
  }

  if (value.item?.text) {
    const found = findStructuredPayload(value.item.text);
    if (found) {
      return found;
    }
  }

  for (const nested of Object.values(value)) {
    const found = findStructuredPayload(nested);
    if (found) {
      return found;
    }
  }

  return null;
}
