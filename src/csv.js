import { readFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";

export async function readRespondents(path) {
  const contents = await readFile(path, "utf8");
  const rows = parse(contents, {
    bom: true,
    columns(headers) {
      const normalized = headers.map((header) => header.trim());
      if (normalized.some((header) => !header)) {
        throw new Error("CSV headers must not be empty.");
      }
      if (new Set(normalized).size !== normalized.length) {
        throw new Error("CSV headers must be unique after trimming.");
      }
      return normalized;
    },
    skip_empty_lines: true,
  });

  if (!rows.length) {
    throw new Error("The CSV must include a header and at least one respondent row.");
  }
  return rows;
}

export function isBlank(value) {
  return value == null || String(value).trim() === "";
}

export function splitOptions(value) {
  return String(value)
    .split("|")
    .map((option) => option.trim())
    .filter(Boolean);
}
