#!/usr/bin/env node
import {
  closeSync,
  fstatSync,
  openSync,
  readFileSync,
  statSync,
} from "node:fs";
import { extname } from "node:path";
import { compareFiles, MAX_INPUT_BYTES, type LocalExport } from "./adapters.ts";

const help = [
  "SlotParity · local voice booking reconciliation",
  "Usage: node src/cli.ts CALLS.csv|CALLS.json CALENDAR.csv|CALENDAR.json [--review]",
  "Use two local files. JSON supports configured Vapi or Retell calls and Google events.list.",
  "Default output is an aggregate JSON summary. --review emits exception CSV with record numbers only.",
  "Exit 0 all matched, 1 review required, 2 invalid input or usage. See adapters.md.",
  "",
].join("\n");

function load(path: string, label: string): LocalExport {
  const suffix = extname(path).toLowerCase();
  if (suffix !== ".json" && suffix !== ".csv")
    throw new Error(label + " must be a local .csv or .json file.");
  const format = suffix === ".csv" ? "csv" : "json";
  const limit = format === "csv" ? 5 * 1024 * 1024 : MAX_INPUT_BYTES;
  let bytes: Buffer;
  try {
    if (!statSync(path).isFile()) throw new Error();
    const fd = openSync(path, "r");
    try {
      const file = fstatSync(fd);
      if (!file.isFile()) throw new Error();
      if (file.size > limit) throw new RangeError();
      bytes = readFileSync(fd);
      if (bytes.length > limit) throw new RangeError();
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    if (error instanceof RangeError)
      throw new Error(
        label + " exceeds the file limit of " + limit / 1024 / 1024 + " MiB.",
      );
    throw new Error(label + " must be a readable regular file.");
  }
  try {
    return {
      format,
      text: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    };
  } catch {
    throw new Error(label + " must be UTF-8 encoded.");
  }
}

function run(args: string[]): number {
  const [calls, events, flag] = args;
  if (args.length === 1 && (calls === "--help" || calls === "-h")) {
    process.stdout.write(help);
    return 0;
  }
  if (
    !calls ||
    !events ||
    args.length > 3 ||
    (flag !== undefined && flag !== "--review")
  ) {
    process.stderr.write(help);
    return 2;
  }
  try {
    const result = compareFiles(load(calls, "Calls"), load(events, "Calendar"));
    process.stdout.write(
      flag === "--review"
        ? result.reviewCsv
        : JSON.stringify(result.summary) + "\n",
    );
    return result.summary.review > 0 ? 1 : 0;
  } catch (error) {
    process.stderr.write(
      "SlotParity: " +
        (error instanceof Error
          ? error.message
          : "Could not read the exports.") +
        "\n",
    );
    return 2;
  }
}

process.exitCode = run(process.argv.slice(2));
