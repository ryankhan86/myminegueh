import assert from "node:assert/strict";
import test from "node:test";
import { validateFormUrl } from "../src/url.js";

test("accepts HTTPS Google Forms short links", () => {
  assert.equal(
    validateFormUrl("https://forms.gle/1cybgDwnY67VM4Zu6"),
    "https://forms.gle/1cybgDwnY67VM4Zu6",
  );
});

test("rejects non-Google and non-HTTPS form links", () => {
  assert.throws(() => validateFormUrl("https://example.com/form"), /Google Forms URL/);
  assert.throws(() => validateFormUrl("http://forms.gle/example"), /Google Forms URL/);
});
