export function guessName(text: string): string {
  const first = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0 && line.length < 40 && !/@|\d{3}/.test(line));
  return first ?? "Your Name";
}

export function firstNameFromText(text: string): string {
  const first = guessName(text).split(/\s+/)[0]?.replace(/[^A-Za-z'-]/g, "").trim();
  return first || "there";
}

