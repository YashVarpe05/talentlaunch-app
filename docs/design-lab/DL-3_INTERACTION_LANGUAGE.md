# DL-3: Interaction Language Study

**Status:** Exploring; not approved for production  
**Baseline:** TalentLaunch Alpha 1.0 candidate-facing language  
**Scope:** Terminology, controls, AI feedback, empty states, errors, and progress language  
**Production authority:** None

## 1. Objective

Explore whether clearer and more consistent language helps candidates understand what TalentLaunch
is doing, which Resume artifact will change, why an AI suggestion exists, and what action to take
next.

DL-3 does not authorize production copy changes. It prepares controlled language variants for
testing if PV-1 identifies terminology, trust, or next-action problems.

## 2. Product Questions

The study asks:

1. Can candidates distinguish their main Resume from a job-specific draft?
2. Can they predict the result of a button before pressing it?
3. Can they explain the difference between evidence, confidence, measured score, and projected gain?
4. Do AI processing messages describe real work without pretending to expose hidden reasoning?
5. Do save, offline, conflict, empty, and error messages explain recovery without blame?
6. Does each view present one clear primary action?

## 3. Current Language Hypotheses

These are code-informed observations, not validated product findings:

- `Base Resume` is architecturally precise but may be unfamiliar without a short explanation.
- `Application Draft`, `Resume variant`, `Resume version`, and `Tailored Resume` describe related but
  different artifacts and may be difficult to distinguish.
- AI decisions use both `Accept / Reject` and `Approve / Reject` across workflows.
- `Apply fix`, `Review change`, and `Improve Resume` imply different levels of user control.
- `Confidence` can be mistaken for hiring probability unless its subject is named.
- `ATS score`, `Resume quality`, `job match`, and `application readiness` need stable boundaries.
- Some processing states name a broad activity such as `Analyzing`; candidates may benefit from a
  truthful description of the current stage.

PV-1 must confirm whether any of these are real comprehension problems.

## 4. Language Principles

### Candidate goal before system noun

Prefer language that describes what the candidate is trying to accomplish. Keep precise domain
terms when they prevent data or trust mistakes, and explain them where they first matter.

### Action labels describe outcomes

Use verbs that reveal the immediate result:

- `Review suggested change` rather than `Fix` when nothing changes yet.
- `Use this change` rather than `Apply` when the candidate is accepting visible text.
- `Keep my wording` rather than `Reject` when preserving authored content is the outcome.
- `Save as a job-specific Resume` rather than `Create variant` in candidate-facing flows.

These are test candidates, not approved replacements.

### Name the subject of uncertainty

Avoid standalone `Confidence`. Test explicit labels such as:

- `Evidence confidence`
- `Match confidence`
- `Parsing confidence`

Confidence describes the system's support for a conclusion. It never describes the probability of
an interview, offer, or ATS acceptance.

### State facts, not personality

TalentLaunch can be calm and supportive without pretending to be a person. Avoid celebratory or
judgmental language when reporting candidate data.

### Explain recovery

Errors answer:

1. What could not be completed?
2. What work is still safe?
3. What can the candidate do next?

## 5. Canonical Meaning Boundaries

The language can be tested, but these meanings cannot drift:

| Domain concept | Meaning that must remain stable |
| --- | --- |
| Base Resume | The candidate's main authored Resume and source for job-specific work |
| Resume version | An immutable saved point in the Base Resume history |
| Job-specific Resume | A draft or reviewed variant derived from one Base Resume version and job context |
| Recommendation | A proposed action supported by analysis; it has not changed the Resume |
| Evidence | The exact candidate-owned information supporting a claim or recommendation |
| Confidence | Strength of support for a specific system conclusion |
| Measured score | Result calculated from the artifact currently analyzed |
| Projected gain | Bounded estimate that remains unmeasured until the artifact changes and is analyzed again |
| Saved | The acknowledged server state, not merely local input |

## 6. Language Direction A: Domain Precise

### Intent

Keep the existing domain vocabulary and improve definitions, consistency, and local help.

```text
Base Resume
Your canonical Resume used to create job-specific variants.

[Review recommendation]
[Create Resume version]
[Create job-specific variant]
```

| Dimension | Assessment |
| --- | --- |
| Strength | Maximum architectural precision and easiest alignment with documentation and support. |
| Cognitive load | High for first-time candidates. |
| Trust | Strong when users understand the terms; potentially alienating before then. |
| Risk | Explanations become necessary everywhere, producing dense interfaces. |

## 7. Language Direction B: Candidate Plain

### Intent

Use everyday labels while preserving precise definitions in help text and metadata.

```text
Your main Resume
The Resume you keep updated. Job-specific Resumes start here.

[Review suggested change]
[Save this point in history]
[Create a Resume for this job]
```

| Dimension | Assessment |
| --- | --- |
| Strength | Faster first-use comprehension and clearer button outcomes. |
| Cognitive load | Low. |
| Trust | Strong if plain labels still expose the artifact that changes. |
| Risk | Oversimplification can blur version and variant boundaries. |

## 8. Language Direction C: Guided Explanation

### Intent

Pair short labels with one sentence explaining consequence at decision points.

```text
Review suggested change
Nothing changes until you choose to use the proposed wording.

[Use this change]
[Keep my wording]
[Edit it first]
```

| Dimension | Assessment |
| --- | --- |
| Strength | Best support for trust-sensitive AI decisions and unfamiliar artifact transitions. |
| Cognitive load | Medium; explanations appear only at consequential steps. |
| Trust | Potentially high because control and consequence are explicit. |
| Risk | Repeated explanations can feel slow or patronizing after users learn the workflow. |

## 9. Language Direction D: Mission Context

### Intent

Use the company, role, and current task to make abstract artifacts concrete.

```text
Resume for Google - Software Engineer Intern
Based on Base Resume version 3

[Continue reviewing 3 changes]
[Return to your main Resume]
```

| Dimension | Assessment |
| --- | --- |
| Strength | Makes job-specific work and navigation context immediately visible. |
| Cognitive load | Low when valid job context exists. |
| Trust | Strong traceability between job, Resume, and source version. |
| Risk | Long or missing company and role values can produce awkward labels; it does not solve general Builder terminology. |

## 10. Prototype Synthesis

DL-3 should prototype a bounded combination rather than replacing all product language:

- Candidate Plain for navigation and frequent controls.
- Guided Explanation for AI approval, destructive actions, conflicts, and artifact creation.
- Mission Context for job-specific work.
- Domain Precise terminology in methodology, history, audit, and technical help.

This is a prototype direction only. It has no production authority.

## 11. Artifact Label Study

| Current or internal term | Candidate variants to test | Meaning guardrail |
| --- | --- | --- |
| Base Resume | `Base Resume`; `Your main Resume`; `Main Resume (Base Resume)` | Never imply it is an unchanging original file |
| Application Draft | `Tailored Resume draft`; `Resume for [company]`; `[role] Resume draft` | Must remain separate from the Base Resume |
| Resume variant | `Job-specific Resume`; `Saved Resume for [role]` | Must retain Base version and job traceability |
| Resume version | `Version [n]`; `Saved point in history`; `Base Resume version [n]` | Must not be confused with a job-specific Resume |
| Recommendation | `Suggested improvement`; `Recommended next step`; `Proposed change` | Must communicate that no edit has happened |
| Confidence | `Evidence confidence`; `Match confidence`; `Parsing confidence` | Must name the conclusion being assessed |
| Projected gain | `Estimated effect`; `Possible score change after review` | Must remain visibly different from measured outcome |

Terms that reduce truth or traceability are excluded even if they appear simpler.

## 12. Control Label Study

| Intent | Variants to test | Avoid |
| --- | --- | --- |
| Open AI proposal | `Review suggested change` | `Fix automatically` |
| Accept visible wording | `Use this change` | `Boost score` |
| Preserve authored wording | `Keep my wording` | `Ignore AI` |
| Modify proposal | `Edit before using` | `Customize` without an object |
| Open exact Resume target | `Show in Resume` | `Go` |
| Create job-specific work | `Create Resume for this job` | `Generate perfect Resume` |
| Save immutable history | `Create version` with explanatory help | `Save` when autosave already owns persistence |
| Export | `Download PDF`; `Download DOCX` | Generic `Export` when only one format is available |

Buttons remain concise. Consequences belong in nearby supporting text or confirmation, not inside
very long button labels.

## 13. AI Processing Language

Use only stages the runtime can truthfully identify.

```text
Reading your Experience section
Checking the selected claim against your evidence
Comparing the Resume with the Software Engineer role
Preparing a wording proposal
Ready for your review
```

Rules:

- Do not expose private chain-of-thought or claim to show hidden model reasoning.
- Do not rotate fake stage labels on a timer.
- If the backend cannot identify a stage, use a stable state such as `Preparing your suggestion`.
- Distinguish deterministic checks from AI writing.
- Keep job context and evidence source visible when they affect the proposal.
- Completion means `Ready for review`, not `Fixed`.

## 14. Save and Recovery Language

| State | Candidate message |
| --- | --- |
| Saving | `Saving changes...` |
| Saved | `Saved just now` or an accessible timestamp |
| Offline | `You are offline. Your latest changes have not been saved yet.` |
| Retrying | `Connection restored. Saving your changes...` |
| Conflict | `This Resume changed elsewhere. Compare both versions before continuing.` |
| Read-only | `You can review this Resume, but you cannot edit it.` |
| Save failure | `We could not save the latest changes. Your text is still open here.` |

Avoid blaming the user or saying work is safe unless the application can prove where it remains.

## 15. Empty and Error State Grammar

### Empty state

```text
What is missing
Why it matters here
One action that creates value
Optional secondary help
```

Example prototype:

```text
No job-specific Resume yet
Create one when you want to tailor your main Resume for a role.
[Choose an application]
```

### Error state

```text
What failed
What remains unchanged or available
How to recover
Request ID only when useful for support
```

Avoid `Something went wrong` when a more specific safe explanation is available.

## 16. Accessibility and Localization

- Visible labels and accessible names use the same primary verb.
- Status text remains understandable without icons, color, or punctuation animation.
- Avoid abbreviations unless expanded on first use; `ATS` needs a nearby explanation for new users.
- Keep sentences short enough for narrow mobile layouts and 200% zoom.
- Avoid idioms, jokes, and culturally specific metaphors in consequential actions.
- Do not encode state through capitalization alone.
- Live announcements report changed state once and do not repeat long explanations.
- Dynamic company, role, and filename values have safe fallbacks and bounded display behavior.
- Test language expansion before localization; controls must tolerate longer translated labels.

## 17. Prototype Rules

- Do not alter production strings or translation files.
- Use identical screen structure and behavior when comparing language variants.
- Change one language variable at a time where possible.
- Use anonymized Resume and application fixtures.
- Record every exact phrase shown in a completed test.
- Do not tell participants the intended meaning before the comprehension task.
- Do not use preference as a substitute for correct interpretation.

## 18. Validation Protocol

Run after PV-1 identifies a repeated language, trust, or next-action problem.

### Tasks

1. Explain what the Base Resume is and whether the current action changes it.
2. Distinguish a Resume version from a job-specific Resume.
3. Predict what happens after selecting the primary CTA.
4. Explain what a displayed confidence value refers to.
5. Explain whether a projected score gain has already been measured.
6. Recover from an offline save state and a conflicting update.
7. Interpret an AI processing stage without assuming the Resume has changed.

### Metrics

| Metric | Measurement |
| --- | --- |
| Artifact comprehension | Correct identification of the Resume artifact affected |
| Action prediction | Correct description of the button outcome before activation |
| Recommendation understanding | Correct explanation of what, why, evidence, and consequence |
| Confidence interpretation | Correct identification of the confidence subject |
| Next-action time | Seconds to identify the intended primary action |
| Recovery accuracy | Correct recovery action without assuming saved or lost work |
| Trust | Self-report plus observed evidence inspection |
| Accessibility | Screen-reader label clarity, zoom reflow, and live-state comprehension |

### Decision rule

A language change can be promoted only when it improves comprehension or task completion without
reducing truth, control, accessibility, or artifact traceability. Record the result as a `PI-*`
insight before engineering begins.

## 19. Decision Record

Complete after testing:

```text
Triggering PI insight:
Baseline phrase:
Tested variants:
Participant count:
Comprehension result:
Task result:
Trust result:
Accessibility result:
Decision: promote / iterate / archive / inconclusive
Approved production scope:
Round 2 validation plan:
```
