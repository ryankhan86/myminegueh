#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { chromium } from "playwright";
import { readRespondents } from "./csv.js";
import { completeRespondent, inspectCurrentPage, validateRespondent } from "./forms.js";
import { readLedger, recordSubmission, responseKey } from "./ledger.js";
import { validateFormUrl } from "./url.js";

function usage() {
  console.log(`Usage:
  forms-agent inspect <google-form-url> [--headed]
  forms-agent run <google-form-url> <respondents.csv> [--submit --max-submissions N] [--headed]

CSV headers must exactly match the form's question titles. Separate checkbox answers with "|".
Run is a dry run unless --submit is provided. Submissions require an explicit finite limit.`);
}

function parseArgs(args) {
  const positional = [];
  const flags = new Set();
  let maxSubmissions;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--max-submissions") {
      maxSubmissions = Number(args[index + 1]);
      index += 1;
    } else if (args[index].startsWith("--")) {
      flags.add(args[index]);
    } else {
      positional.push(args[index]);
    }
  }
  return { positional, flags, maxSubmissions };
}

function isGoogleFormDestination(value) {
  return ["docs.google.com", "forms.google.com"].includes(new URL(value).hostname);
}

async function navigateToForm(page, formUrl, headed) {
  await page.goto(formUrl, { waitUntil: "domcontentloaded" });
  const currentHost = new URL(page.url()).hostname;
  if (currentHost === "accounts.google.com") {
    if (!headed || !process.stdin.isTTY) {
      throw new Error("Google sign-in is required. Retry with --headed in an interactive terminal to sign in manually.");
    }
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
      await prompt.question("Complete Google sign-in in the browser, then press Enter to continue. ");
    } finally {
      prompt.close();
    }
    await page.goto(formUrl, { waitUntil: "domcontentloaded" });
    if (new URL(page.url()).hostname === "accounts.google.com") {
      throw new Error("Google sign-in was not completed; stopping without submitting.");
    }
  }
  if (!isGoogleFormDestination(page.url())) {
    throw new Error("The link did not resolve to docs.google.com or forms.google.com.");
  }
}

async function main() {
  const { positional, flags, maxSubmissions } = parseArgs(process.argv.slice(2));
  const [command, rawUrl, csvPath] = positional;
  if (!command || command === "--help" || command === "-h") {
    usage();
    return;
  }
  if (!["inspect", "run"].includes(command) || !rawUrl) {
    usage();
    process.exitCode = 2;
    return;
  }

  const formUrl = validateFormUrl(rawUrl);
  const submitting = flags.has("--submit");
  if (command === "run" && !csvPath) throw new Error("Provide a respondent CSV file.");
  if (command === "run" && submitting && (!Number.isInteger(maxSubmissions) || maxSubmissions < 1)) {
    throw new Error("--submit requires a positive integer --max-submissions limit.");
  }
  if (command === "run" && !submitting && maxSubmissions !== undefined) {
    throw new Error("--max-submissions is only valid with --submit.");
  }
  const respondents = command === "run" ? await readRespondents(csvPath) : [];
  if (submitting && respondents.length > maxSubmissions) {
    throw new Error(`CSV has ${respondents.length} rows, exceeding the submission limit of ${maxSubmissions}.`);
  }

  const browser = await chromium.launch({ headless: !flags.has("--headed") });
  try {
    const page = await browser.newPage();
    if (command === "inspect") {
      await navigateToForm(page, formUrl, flags.has("--headed"));
      const questions = await inspectCurrentPage(page);
      console.log(JSON.stringify(questions, null, 2));
      return;
    }

    const ledger = submitting ? await readLedger() : new Set();
    const report = {
      records: respondents.length,
      validated: 0,
      submitted: 0,
      duplicates: 0,
      incomplete: 0,
      failed: 0,
    };
    for (const [index, respondent] of respondents.entries()) {
      const key = submitting ? responseKey(formUrl, respondent) : null;
      if (submitting && ledger.has(key)) {
        report.duplicates += 1;
        console.log(`Row ${index + 1}: skipped as an already submitted duplicate.`);
        continue;
      }

      try {
        if (submitting && report.submitted > 0) await page.waitForTimeout(1000);
        await navigateToForm(page, formUrl, flags.has("--headed"));
        const result = submitting
          ? await completeRespondent(page, respondent)
          : await validateRespondent(page, respondent);
        if (result.status === "submitted") {
          await recordSubmission(key);
          ledger.add(key);
          report.submitted += 1;
          console.log(`Row ${index + 1}: submitted.`);
        } else if (result.status === "validated") {
          report.validated += 1;
          console.log(`Row ${index + 1}: validated; no response submitted.`);
        } else if (result.status === "incomplete") {
          report.incomplete += 1;
          console.log(`Row ${index + 1}: incomplete - ${result.detail}`);
        } else {
          report.failed += 1;
          console.log(`Row ${index + 1}: failed - ${result.detail}`);
        }
      } catch (error) {
        report.failed += 1;
        console.log(`Row ${index + 1}: failed - ${error.message}`);
      }
    }
    console.log(JSON.stringify({ ...report, status: report.failed || report.incomplete ? "completed-with-errors" : "completed" }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
