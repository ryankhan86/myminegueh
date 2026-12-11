import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { completeRespondent, inspectCurrentPage, validateRespondent } from "../src/forms.js";

let browser;

before(async () => {
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
});

async function openForm(html) {
  const page = await browser.newPage();
  await page.setContent(html);
  return page;
}

const formHtml = `<div role="listitem">
  <h2 role="heading">Full name</h2>
  <input type="text" aria-required="true">
</div>
<button type="button" onclick="document.body.innerText = 'Your response has been recorded'">Submit</button>`;

test("inspects required questions and validates a respondent without submitting", async () => {
  const page = await openForm(formHtml);
  try {
    assert.deepEqual(await inspectCurrentPage(page), [
      { title: "Full name", type: "short-answer", required: true, options: [] },
    ]);
    assert.deepEqual(await validateRespondent(page, { "Full name": "Alex" }), { status: "validated" });
    assert.equal(await page.locator("input").inputValue(), "Alex");
    assert.equal(await page.getByRole("button", { name: "Submit" }).count(), 1);
  } finally {
    await page.close();
  }
});

test("flags missing required answers and detects a confirmed submission", async () => {
  const incompletePage = await openForm(formHtml);
  try {
    assert.deepEqual(await validateRespondent(incompletePage, {}), {
      status: "incomplete",
      detail: "Required answers missing: Full name",
    });
  } finally {
    await incompletePage.close();
  }

  const submissionPage = await openForm(formHtml);
  try {
    assert.deepEqual(await completeRespondent(submissionPage, { "Full name": "Alex" }), {
      status: "submitted",
    });
  } finally {
    await submissionPage.close();
  }
});
