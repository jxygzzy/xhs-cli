import fs from "node:fs";
import path from "node:path";
import { CliResult } from "./types";
import { ensureDir } from "./utils";

export function printResult<T>(result: CliResult<T>, outputFile?: string): void {
  const text = JSON.stringify(result, null, 2);
  if (outputFile) {
    ensureDir(path.dirname(outputFile));
    fs.writeFileSync(outputFile, `${text}\n`, "utf8");
  }
  process.stdout.write(`${text}\n`);
}

export async function runCommand<T>(
  action: () => Promise<T> | T,
  outputFile?: string
): Promise<void> {
  try {
    const data = await action();
    printResult({ ok: true, data }, outputFile);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    printResult(
      {
        ok: false,
        error: {
          message
        }
      },
      outputFile
    );
    process.exitCode = 1;
  }
}
