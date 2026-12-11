export function validateFormUrl(value) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !["docs.google.com", "forms.google.com", "forms.gle"].includes(url.hostname)
  ) {
    throw new Error("Use an HTTPS Google Forms URL (docs.google.com, forms.google.com, or forms.gle).");
  }
  return url.toString();
}
