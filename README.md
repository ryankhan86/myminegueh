# Google Forms Automation

A Node.js CLI for inspecting Google Forms and mapping CSV respondent data to form questions. It uses the visible form UI through Playwright; it does not call private Google endpoints, bypass access controls, or solve CAPTCHAs.

## Setup

```sh
npm install
npx playwright install chromium
```

## Use

Inspect the currently visible section and print question titles, detected types, required status, and available options. Both regular Google Forms URLs and `forms.gle` short links are accepted:

```sh
npm start -- inspect "https://docs.google.com/forms/d/e/FORM_ID/viewform"
```

Create a UTF-8 CSV whose column names exactly match the question titles. For checkboxes, separate selected option labels with `|`. Values are not inferred or fabricated.

```csv
Full name,Favorite color,Topics
Alex,Blue,"Research|Teaching"
```

Validate respondent rows by navigating the sections reached by each row's answers. This is the default and does not submit:

```sh
npm start -- run "https://docs.google.com/forms/d/e/FORM_ID/viewform" respondents.csv
```

Submit only when authorized to submit these actual respondent answers. Submission requires an explicit positive cap no greater than the number of CSV rows:

```sh
npm start -- run "https://docs.google.com/forms/d/e/FORM_ID/viewform" respondents.csv --submit --max-submissions 10
```

Use `--headed` to display the browser. If Google redirects to its sign-in page, an interactive terminal lets you sign in manually before the run continues. The tool will not bypass login, access restrictions, or CAPTCHA.

## Behavior and limitations

- Supported fields: short/paragraph answers, date/time, multiple choice, checkboxes, and dropdowns. Use `YYYY-MM-DD` for dates and `HH:MM` (optionally followed by `AM` or `PM`) for times. Grid questions and other unrecognized controls are reported as unsupported.
- `inspect` reports the currently displayed section. Conditional sections are discovered during `run` by following the respondent's answers; branches not taken by the provided records cannot be inspected.
- Missing required answers mark a row incomplete. Other row errors are reported without stopping later records.
- Submissions are sequential and use `.forms-agent/submissions.jsonl` to skip previously confirmed identical form/row submissions. The ledger contains hashes and timestamps, not answer values. Keep it with the execution environment to preserve duplicate protection.
- A response is recorded as submitted only after the form's confirmation message appears. If the browser or network fails during submission before confirmation, verify the form's response destination before retrying.
- Dry runs still fill and navigate the page in the browser to validate the mapped path, but never click Submit.

Run the local tests with `npm test`.
