import { isBlank, splitOptions } from "./csv.js";

const questionSelector = '[role="listitem"]';

async function questionDetails(question) {
  return question.evaluate((element) => {
    const heading = element.querySelector('[role="heading"]');
    const title = heading?.innerText?.trim() ?? "";
    const radios = [...element.querySelectorAll('[role="radio"]')];
    const checkboxes = [...element.querySelectorAll('[role="checkbox"]')];
    const listbox = element.querySelector('[role="listbox"]');
    const grid = element.querySelector('[role="grid"], table');
    const inputs = [...element.querySelectorAll("input, textarea")];
    const inputLabels = inputs.map((input) =>
      `${input.getAttribute("aria-label") ?? ""} ${input.getAttribute("placeholder") ?? ""}`.toLowerCase(),
    );
    const isRequired =
      element.querySelector('[aria-required="true"], [required], [data-required="true"]') !== null ||
      /required/i.test(element.getAttribute("aria-label") ?? "");

    let type = "unsupported";
    if (grid) type = "grid";
    else if (radios.length) type = "multiple-choice";
    else if (checkboxes.length) type = "checkboxes";
    else if (listbox) type = "dropdown";
    else if (
      inputs.some((input) => input.type === "date") ||
      (inputLabels.some((label) => label.includes("month")) &&
        inputLabels.some((label) => label.includes("year")))
    ) type = "date";
    else if (
      inputs.some((input) => input.type === "time") ||
      (inputLabels.some((label) => label.includes("hour")) &&
        inputLabels.some((label) => label.includes("minute")))
    ) type = "time";
    else if (inputs.some((input) => input.tagName === "TEXTAREA")) type = "paragraph";
    else if (inputs.some((input) => input.type === "text")) type = "short-answer";

    const options = [...radios, ...checkboxes].map((option) =>
      (option.getAttribute("aria-label") || option.innerText || "").trim(),
    );
    return { title, type, required: isRequired, options: [...new Set(options.filter(Boolean))] };
  });
}

export async function inspectCurrentPage(page) {
  const questions = page.locator(questionSelector);
  const results = [];
  for (let index = 0; index < await questions.count(); index += 1) {
    const question = questions.nth(index);
    const details = await questionDetails(question);
    if (details.type === "dropdown") {
      await question.getByRole("listbox").click();
      const options = page.getByRole("option");
      for (let optionIndex = 0; optionIndex < await options.count(); optionIndex += 1) {
        const label = (await options.nth(optionIndex).innerText()).trim();
        if (label) details.options.push(label);
      }
      await page.keyboard.press("Escape");
    }
    if (details.title) results.push(details);
  }
  return results;
}

function questionLocator(page, title) {
  return page
    .locator(questionSelector)
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

async function fillQuestion(page, question, value) {
  const locator = questionLocator(page, question.title);
  const answer = String(value);

  switch (question.type) {
    case "short-answer":
      await locator.locator('input[type="text"]').fill(answer);
      break;
    case "paragraph":
      await locator.locator("textarea").fill(answer);
      break;
    case "date":
      if (await locator.locator('input[type="date"]').count()) {
        await locator.locator('input[type="date"]').fill(answer);
      } else {
        const [year, month, day] = answer.split("-");
        if (!year || !month || !day || answer.split("-").length !== 3) {
          throw new Error(`Date answer for "${question.title}" must use YYYY-MM-DD.`);
        }
        await locator.getByPlaceholder(/month/i).fill(String(Number(month)));
        await locator.getByPlaceholder(/day/i).fill(String(Number(day)));
        await locator.getByPlaceholder(/year/i).fill(year);
      }
      break;
    case "time":
      if (await locator.locator('input[type="time"]').count()) {
        await locator.locator('input[type="time"]').fill(answer);
      } else {
        const [clock, period] = answer.split(/\s+/);
        const [hour, minute] = clock.split(":");
        if (!hour || !minute) throw new Error(`Time answer for "${question.title}" must use HH:MM.`);
        await locator.getByPlaceholder(/hour/i).fill(hour);
        await locator.getByPlaceholder(/minute/i).fill(minute);
        const periodInput = locator.getByPlaceholder(/am.?pm/i);
        if (await periodInput.count() && period) await periodInput.fill(period);
      }
      break;
    case "multiple-choice":
      await locator.getByRole("radio", { name: answer, exact: true }).click();
      break;
    case "checkboxes":
      for (const option of splitOptions(answer)) {
        await locator.getByRole("checkbox", { name: option, exact: true }).check();
      }
      break;
    case "dropdown": {
      await locator.getByRole("listbox").click();
      await page.getByRole("option", { name: answer, exact: true }).click();
      break;
    }
    case "grid":
      throw new Error(`Grid question "${question.title}" is not supported yet.`);
    default:
      throw new Error(`Question "${question.title}" has an unsupported answer type.`);
  }
}

async function hasAnswer(page, question) {
  const locator = questionLocator(page, question.title);
  switch (question.type) {
    case "short-answer":
      return (await locator.locator("input").first().inputValue()) !== "";
    case "date":
      return (await locator.locator("input").count()) > 0;
    case "time":
      return (await locator.locator("input").count()) > 0;
    case "paragraph":
      return (await locator.locator("textarea").inputValue()) !== "";
    case "multiple-choice":
      return (await locator.getByRole("radio", { checked: true }).count()) > 0;
    case "checkboxes":
      return (await locator.getByRole("checkbox", { checked: true }).count()) > 0;
    case "dropdown":
      return true;
    default:
      return false;
  }
}

async function fillCurrentPage(page, row) {
  const questions = await inspectCurrentPage(page);
  for (const question of questions) {
    const value = row[question.title];
    if (!isBlank(value)) await fillQuestion(page, question, value);
  }

  const missing = [];
  for (const question of questions) {
    if (question.required && (isBlank(row[question.title]) || !(await hasAnswer(page, question)))) {
      missing.push(question.title);
    }
  }
  return missing;
}

export async function validateRespondent(page, row) {
  for (let section = 0; section < 100; section += 1) {
    const missing = await fillCurrentPage(page, row);
    if (missing.length) {
      return { status: "incomplete", detail: `Required answers missing: ${missing.join(", ")}` };
    }
    if (await clickNavigation(page, "Next")) continue;
    return { status: "validated" };
  }
  return { status: "failed", detail: "Stopped after 100 form sections to avoid an infinite loop." };
}

async function clickNavigation(page, name) {
  const button = page.getByRole("button", { name: new RegExp(`^${name}$`, "i") });
  if ((await button.count()) === 0) return false;
  await button.first().click();
  await page.waitForTimeout(300);
  return true;
}

async function hasConfirmation(page) {
  try {
    await page.waitForFunction(
      () => /your response has been recorded|response recorded|your response was submitted/i.test(document.body.innerText),
      null,
      { timeout: 10000 },
    );
    return true;
  } catch (error) {
    if (error.name === "TimeoutError") return false;
    throw error;
  }
}

export async function completeRespondent(page, row) {
  for (let section = 0; section < 100; section += 1) {
    const missing = await fillCurrentPage(page, row);
    if (missing.length) {
      return { status: "incomplete", detail: `Required answers missing: ${missing.join(", ")}` };
    }
    if (await clickNavigation(page, "Next")) continue;
    if (!(await clickNavigation(page, "Submit"))) {
      return { status: "failed", detail: "Could not find a Next or Submit button." };
    }
    if (await hasConfirmation(page)) return { status: "submitted" };
    return { status: "failed", detail: "Submission confirmation was not detected." };
  }
  return { status: "failed", detail: "Stopped after 100 form sections to avoid an infinite loop." };
}
