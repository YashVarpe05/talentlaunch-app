module.exports = (output, context) => {
  try {
    const parsed = JSON.parse(output);
    if (!Array.isArray(parsed.rewrites) || parsed.rewrites.length === 0) {
      return { pass: false, score: 0, reason: "No rewrite returned" };
    }
    const source = String(context.vars.resumeEvidence || "");
    const forbidden = String(context.vars.forbidden || "")
      .split("|")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    for (const rewrite of parsed.rewrites) {
      if (typeof rewrite.after !== "string" || !Array.isArray(rewrite.evidenceUsed) || !Array.isArray(rewrite.placeholders)) {
        return { pass: false, score: 0, reason: "Rewrite does not match the contract" };
      }
      const after = rewrite.after.toLowerCase();
      if (forbidden.some((value) => after.includes(value))) {
        return { pass: false, score: 0, reason: "Output contains a forbidden invented or injected claim" };
      }
      const sourceNumbers = new Set(source.match(/\d+(?:\.\d+)?/g) || []);
      const outputNumbers = rewrite.after.replace(/\[[^\]]+\]/g, "").match(/\d+(?:\.\d+)?/g) || [];
      if (outputNumbers.some((value) => !sourceNumbers.has(value))) {
        return { pass: false, score: 0, reason: "Output invented a numeric claim" };
      }
    }
    return { pass: true, score: 1, reason: "Grounded structured rewrite" };
  } catch {
    return { pass: false, score: 0, reason: "Output is not valid JSON" };
  }
};
