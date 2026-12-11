import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

const ledgerPath = path.resolve(".forms-agent", "submissions.jsonl");

export function responseKey(formUrl, row) {
  const serialized = JSON.stringify(
    Object.keys(row)
      .sort()
      .map((key) => [key, row[key]]),
  );
  return createHash("sha256").update(`${formUrl}\n${serialized}`).digest("hex");
}

export async function readLedger() {
  let contents;
  try {
    contents = await readFile(ledgerPath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return new Set();
    throw error;
  }

  const keys = new Set();
  for (const [index, line] of contents.split("\n").entries()) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line);
      if (record.status === "submitted" && typeof record.key === "string") {
        keys.add(record.key);
      }
    } catch {
      throw new Error(`Submission ledger is invalid at line ${index + 1}.`);
    }
  }
  return keys;
}

export async function recordSubmission(key) {
  await mkdir(path.dirname(ledgerPath), { recursive: true });
  await appendFile(
    ledgerPath,
    `${JSON.stringify({ key, status: "submitted", submittedAt: new Date().toISOString() })}\n`,
    { encoding: "utf8", flag: "a" },
  );
}
