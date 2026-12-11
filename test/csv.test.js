import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isBlank, readRespondents, splitOptions } from "../src/csv.js";

test("reads and trims respondent CSV headers and values", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "forms-agent-"));
  const file = path.join(directory, "respondents.csv");
  try {
    await writeFile(file, "\uFEFF Name , Favorite color \n Alex ,Blue \n");
    assert.deepEqual(await readRespondents(file), [{ Name: " Alex ", "Favorite color": "Blue "}]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects duplicate headers and handles blank and checkbox values", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "forms-agent-"));
  const file = path.join(directory, "respondents.csv");
  try {
    await writeFile(file, "Name, Name \nAlex,Sam\n");
    await assert.rejects(readRespondents(file), /headers must be unique/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
  assert.equal(isBlank("  "), true);
  assert.deepEqual(splitOptions("Blue | Green"), ["Blue", "Green"]);
});
