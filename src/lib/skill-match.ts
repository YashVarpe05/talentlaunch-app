// ─────────────────────────────────────────────────────────────────────
// Word-boundary skill matching — the ONE way any code decides whether a
// text mentions a skill. Plain substring containment breaks the moment
// the vocabulary has short names: "R" is inside every sentence, "RAG"
// is inside "average", "Java" is inside "JavaScript". The custom
// boundary classes handle skill names \b can't: "C++", "C#", "Node.js".
// Used by the resume scorer, keyword table, project-gap analysis and
// the LinkedIn audit — keep them consistent by never inlining a copy.
// ─────────────────────────────────────────────────────────────────────

const cache = new Map<string, RegExp>();

/** Boundary-aware, case-insensitive matcher for one skill name. */
function skillRegex(skill: string): RegExp {
  let re = cache.get(skill);
  if (!re) {
    // Escape regex chars in names like "C++" / "CI/CD" / "Node.js".
    const safe = skill.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    // No \b: "+" and "#" are non-word chars, so \b would accept "C" inside
    // "C++" and similar. These classes reject a match glued to
    // letters/digits/+/# on either side, while still matching the skill in
    // "(React)", "R,", or "Vue" inside "Vue.js" ("." is a valid boundary).
    re = new RegExp(`(?<![\\w+#])${safe}(?![\\w+#])`, "i");
    cache.set(skill, re);
  }
  return re;
}

/** Does the text mention this skill as a standalone term? */
export function textHasSkill(text: string, skill: string): boolean {
  return skillRegex(skill).test(text);
}

/** How many times does the text mention this skill? */
export function countSkill(text: string, skill: string): number {
  const re = new RegExp(skillRegex(skill).source, "gi");
  return (text.match(re) ?? []).length;
}
