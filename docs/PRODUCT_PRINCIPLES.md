# TalentLaunch Product Principles

**Status:** Canonical and stable
**Applies to:** Product, design, engineering, AI, operations, research, and go-to-market
**Change policy:** Change only through an explicit PRD decision backed by user or operational evidence

These principles are the highest-level product constraints for TalentLaunch. Requirements, designs,
experiments, prompts, and implementation choices must comply with them.

## 1. One Career Truth

The Base Resume is the canonical user-authored career record. Immutable versions preserve history.
Unified Career Profile and Evidence Graph are derived views, not competing sources of truth.

## 2. Evidence Before Claims

Candidate claims and recommendations must be supported by visible evidence or clearly marked as
unknown, weak, or unsupported. Job-description relevance is not proof that a candidate has a skill.

## 3. AI Proposes, Humans Decide

AI may analyze, explain, draft, and recommend. It may not silently change meaningful career data,
publish externally, submit applications, or present a proposal as accepted work. Users preview and
approve every meaningful change.

## 4. Deterministic Before Generative

Parsing, validation, scoring, matching, permissions, payments, and evidence verification use stable
logic when stable logic can own the result. AI improves language and coaching within those bounds.

## 5. One Editing Workspace

The Builder is the only Resume editing surface. Other journeys identify problems and open the Builder
at the correct context rather than creating parallel editors.

## 6. Variants, Not Copies

Job-specific Resumes derive from an immutable Base Resume version. They remain traceable to their job
context and never overwrite the Base Resume.

## 7. Explain Every Recommendation

Every meaningful recommendation answers:

- What should change?
- Why does it matter?
- What evidence supports it?
- How confident is the system?
- What measurable impact is expected?
- What happens after the user accepts or rejects it?

Unsupported suggestions remain blocked or ask the user for evidence.

## 8. Honest Outcomes, Not Score Theater

TalentLaunch does not guarantee interviews, placement, ATS acceptance, ranking, or a 90+ score. A
score changes only when the analyzed artifact changes. Projected gains remain visibly separate from
measured results, and unavailable data is never shown as failure or success.

## 9. Privacy by Default and Comprehension

Collect and retain only data required for an understood user purpose. Explain what is stored, shared,
sent to AI, imported, or written externally. Resume content, job descriptions, profile text, secrets,
and AI output do not belong in analytics or public logs.

## 10. Assist, Do Not Impersonate

TalentLaunch helps candidates prepare and decide. It does not scrape prohibited sources, fabricate
experience, impersonate users, or perform unattended professional actions.

## 11. One Clear Next Action

Every view should make the highest-value next action obvious. Secondary tools must not compete with
the current user goal. Progress and verified improvement matter more than a wall of scores.

## 12. Evidence-Led Roadmap

Major candidate features are driven by validated user needs, not architectural readiness, competitor
checklists, or internal enthusiasm. Security, privacy, reliability, compliance, and incident work are
the explicit exceptions.

## Enforcement

Before accepting a product decision, design, or implementation, confirm:

1. It preserves one career truth and one editing workspace.
2. It separates evidence, inference, proposal, approval, and measured outcome.
3. It does not create unsupported claims or silent mutations.
4. It exposes the next action without hiding uncertainty or limitations.
5. It protects private career data and external-account control.
6. It cites validated evidence or a production obligation.

An exception must identify the conflicting principle, evidence, owner, trade-off, review date, and
locked PRD decision. Convenience alone is not an exception.
