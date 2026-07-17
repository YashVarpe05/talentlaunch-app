# PV-1 Evidence Capture

**Use with:** `docs/PRODUCT_VALIDATION_PV1.md` and `docs/PRODUCT_INSIGHTS.md`  
**Storage:** Save completed copies in the private, gitignored `pv1-evidence/` workspace

This file is a reusable worksheet. Blank fields are not evidence. Record observable behavior before
interpretation, use participant IDs instead of names, and remove Resume, job, profile, account, and
contact content before sharing a copy for analysis.

## 1. Session Record

```text
Participant ID:
Research round:
Session date:
Moderator:
Note taker:
Observers:
Information-sheet version:
Consent evidence location:

Participant segment:
Experience with Resume tools: none / limited / regular
Primary device type:
Browser and viewport:
Accessibility setup or accommodation:
Test account and artifact version:

Session start:
Mission start:
Mission end:
Session end:
Recording modes approved:
Technical failures:
Moderator deviations:
Potential confounds:
```

Do not record age, health, disability, ethnicity, precise location, employer, college, or other
sensitive or identifying information unless it is required by an approved research question and
covered by the participant information and consent process.

## 2. Timeline Notes

Record one observable event per row. Separate what happened from the researcher's interpretation.

| Timestamp | Route/state | Participant action or exact non-sensitive words | Observable result | Help provided | Tag |
| --- | --- | --- | --- | --- | --- |
| 00:00 |  |  |  | None |  |

Useful events include first hesitation longer than five seconds, wrong destination, repeated scroll,
trust break, evidence opened, recommendation decision, recovery, and completion claim.

## 3. Task Outcomes

| Required task | Independent / Help / Not completed | Time | Evidence note |
| --- | --- | ---: | --- |
| Confirm the main Resume |  |  |  |
| Add and confirm the job description |  |  |  |
| Explain what TalentLaunch found in the role |  |  |  |
| Explain one strong and one weak match with evidence |  |  |  |
| Choose the highest-value recommendation |  |  |  |
| Review and accept or reject one proposed change |  |  |  |
| Return to the application and identify the next action |  |  |  |
| Explain which Resume changed |  |  |  |

Overall completion: independent / with help / abandoned  
Exact help given:  
Completion definition met: yes / no  

## 4. Timing and Behavior Metrics

Use the definitions in the canonical runbook. Record `not reached` rather than inventing a value.

```text
Time to first report:
Time to confirmed job:
Time to first review:
Time to First Value:
Time to First Improvement:
Time to Application Ready:
Wrong clicks:
Hesitations longer than five seconds:
Scroll loops:
Terminology questions:
Ignored recommendations:
Trust breaks:
```

## 5. Comprehension and Trust

```text
Base Resume comprehension: correct / uncertain / incorrect
Next-action comprehension: correct / uncertain / incorrect
Recommendation trust probe: correct / partial / incorrect
Participant explanation:
Supporting evidence they identified:
Unsupported assumption they made:
```

## 6. Session Scorecard

Use the shared 1-5 anchors from the runbook. Scores describe observed behavior; they do not replace
the evidence note.

| Category | Score (1-5) | Evidence note |
| --- | ---: | --- |
| Upload experience |  |  |
| Understanding analysis |  |  |
| Trust in AI |  |  |
| Recommendation clarity |  |  |
| Builder transition |  |  |
| AI review |  |  |
| Navigation |  |  |
| Overall confidence |  |  |
| Professional feel |  | Asked only after task completion |
| Confidence using this for a real application |  | Asked only after task completion |

Professional-feel and functional-confidence scores must remain separate. Do not infer that visual
quality caused trust or distrust unless the participant explains that relationship.

## 7. Quotes and Debrief

```text
What confused the participant most:
What created the most confidence:
What they expected next:
Recommendation they would use outside TalentLaunch:
What felt inconsistent or unfinished:
How appearance affected trust, in their words:
Other participant feedback:

Short redacted quotes:
- Timestamp:
  Quote:
  Context:
```

Do not include a quote when redaction changes its meaning or the participant could reasonably be
identified from its context.

## 8. Evidence Coding Taxonomy

Assign the smallest useful set of tags. Tags support clustering; they are not findings.

| Tag | Use when the observation concerns |
| --- | --- |
| `NAVIGATION` | Finding a route, returning, orientation, or wrong destination |
| `NEXT_ACTION` | Identifying or choosing the highest-value next step |
| `TERMINOLOGY` | Misreading or questioning candidate-facing language |
| `TRUST` | Believing, doubting, or misunderstanding a claim or recommendation |
| `AI_EXPLANATION` | What, why, evidence, confidence, impact, or approval understanding |
| `BASE_RESUME` | Main Resume persistence, versions, or overwrite expectations |
| `RESUME_REPORT` | Score, diagnostics, evidence, or recommendation discovery |
| `BUILDER` | Editing, selection, review, accept/reject, or save behavior |
| `JOB_TAILORING` | Job understanding, matching, plan, or role-specific Resume behavior |
| `PERFORMANCE` | Perceived or measured delay, blocking, or rendering instability |
| `LOADING` | Understanding current processing state or whether work is still active |
| `ERROR_RECOVERY` | Failure comprehension, retry, preservation, or recovery |
| `ACCESSIBILITY` | Keyboard, screen reader, zoom, contrast, motion, touch, or accommodation |
| `MOBILE` | Viewport-specific comprehension or interaction issue |
| `VISUAL_HIERARCHY` | Primary action, grouping, prominence, density, or scanning |
| `VISUAL_QUALITY` | Participant-described professionalism, consistency, or finish |
| `PRIVACY` | Data collection, recording, storage, sharing, or consent concern |
| `RELIABILITY` | Lost work, stale data, incorrect state, outage, or repeatability problem |

## 9. Severity and Frequency

Use severity from impact and evidence confidence from repetition. Never multiply them into an
unreviewed priority score.

| Severity | Meaning |
| --- | --- |
| `Blocker` | Prevents mission completion or risks unsafe, unsupported, private, or incorrect action |
| `High` | Requires help, breaks trust, or hides the correct next action |
| `Medium` | Causes hesitation, backtracking, or partial misunderstanding |
| `Low` | Noticeable friction without meaningful effect on completion or trust |

| Frequency | Interpretation |
| --- | --- |
| One participant | Observation; investigate immediately only for blocker, safety, privacy, or data loss |
| Two participants | Emerging pattern; inspect shared context and possible confounds |
| Three or more independent participants | High-confidence `PI-*` candidate under the current canonical rules |
| Multiple methods or independent expert confirmation | Stronger confidence, but not automatic Product Council approval |

Do not optimize for averages alone. Look for independent use of similar words, repeated screens or
journey steps, differences between participant segments, and relationships between behavior and
ratings. Correlation does not prove that appearance, latency, or any other factor caused the outcome.

## 10. Session Interpretation

Complete this only after factual notes and metrics are saved.

```text
Strongest observed value moment:
Most consequential friction:
Possible pattern, not yet an insight:
Alternative explanation:
Evidence that would disconfirm the interpretation:
Follow-up question for another participant:
Operational exception requiring immediate review:
```

## 11. Round Analysis Worksheet

Analyze after the round, not by rewriting individual session notes.

```text
Round:
Participants completed:
Independent completions:
Completions with help:
Abandoned:

Median Time to First Value:
Median Time to First Improvement:
Median Time to Application Ready:
Score distributions:

Repeated behaviors by tag:
Segment differences:
Convergent language:
Trust and visual-quality relationship:
Expert agreement or disagreement:
Operational incidents:

Candidate patterns:
Evidence against each pattern:
Candidate PI records:
Insufficient-evidence observations:
Next validation requirement:
```

Analysis sequence:

```text
Raw observation
  -> Redacted evidence
  -> Cross-session pattern
  -> Root-cause hypothesis
  -> Candidate PI record
  -> Severity and confidence review
  -> Product Council decision
  -> Authorized action or continued observation
  -> Revalidation
```

AI may cluster redacted observations and calculate distributions after sessions. A human researcher
must verify source timestamps, context, redaction, and every proposed pattern before Council review.
