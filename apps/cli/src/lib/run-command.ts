import pc from "picocolors";
import type { Result } from "./result.js";

/**
 * Adapter that translates a `Result`-returning command into terminal
 * output + exit code. Action handlers stay pure (return Result), and
 * every Commander `.action(...)` wraps the call in `runCommand` so
 * failures look identical across commands.
 */
export const runCommand = async <T, E>(
  fn: () => Promise<Result<T, E>>,
  formatError: (error: E) => string,
): Promise<void> => {
  try {
    const result = await fn();
    if (!result.ok) {
      process.stderr.write(`${pc.red("error:")} ${formatError(result.error)}\n`);
      process.exitCode = 1;
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    process.stderr.write(`${pc.red("error:")} ${message}\n`);
    process.exitCode = 1;
  }
};
