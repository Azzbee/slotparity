#!/usr/bin/env node
/** Compare promised branches and single-capacity calendars in one local snapshot. */
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
} from "node:fs";
import { check, InputError, LIMIT, networkAudit } from "./network-core.ts";
export { networkAudit };

function readSnapshot(path: string) {
  check(
    path.endsWith(".json") && lstatSync(path).isFile(),
    "Supply a local .json file.",
  );
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const { size } = fstatSync(fd);
    check(
      size > 0 && size <= LIMIT,
      "Expected a non-empty snapshot up to 10 MiB.",
    );
    const bytes = Buffer.alloc(size + 1);
    let used = 0;
    while (used < bytes.length) {
      const n = readSync(fd, bytes, used, bytes.length - used, null);
      if (!n) break;
      used += n;
    }
    check(used === size, "Snapshot size changed while reading.");
    return new TextDecoder("utf-8", { fatal: true }).decode(
      bytes.subarray(0, used),
    );
  } finally {
    closeSync(fd);
  }
}

function run(args: string[]) {
  const usage =
    "Usage: node src/network.ts SNAPSHOT.json\nSee network.md for the format and synthetic examples.\n";
  if (args.length === 1 && args[0] === "--help") {
    process.stdout.write(usage);
    return 0;
  }
  if (args.length !== 1 || !args[0]) {
    process.stderr.write(usage);
    return 2;
  }
  try {
    const result = networkAudit(readSnapshot(args[0]));
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    return result.requiresReview ? 1 : 0;
  } catch (error) {
    process.stderr.write(
      "SlotParity: " +
        (error instanceof InputError
          ? error.message
          : "Check the local UTF-8 snapshot and file access.") +
        "\n",
    );
    return 2;
  }
}

if (import.meta.main) process.exitCode = run(process.argv.slice(2));
