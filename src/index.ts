#!/usr/bin/env node
import { createCli } from "./cli";
import { initAppHome } from "./state";

async function main() {
  initAppHome();
  const cli = createCli();
  await cli.parseAsync(process.argv);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
