#!/usr/bin/env node

/**
 * ccfg — Claude Code Config Manager
 * CLI entry point
 */

const ccfg = require('../src/ccfg');

async function main() {
  const exitCode = await ccfg.dispatch(process.argv.slice(2));
  process.exit(exitCode ?? 0);
}

main().catch((err) => {
  console.error(`\n[X] Unexpected error: ${err.message}`);
  process.exit(1);
});
