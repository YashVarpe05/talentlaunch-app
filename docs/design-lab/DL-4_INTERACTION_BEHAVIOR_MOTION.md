# DL-4: Interaction Behavior and Motion Study

**Status:** Exploring; not approved for production  
**Baseline:** TalentLaunch Alpha 1.0 interaction behavior  
**Scope:** Feedback, motion, loading, empty, error, success, focus, AI status, and future sound  
**Production authority:** None

## 1. Objective

Explore a consistent behavioral language for how TalentLaunch responds when a candidate points,
focuses, presses, waits, uploads, edits, reviews, accepts, rejects, saves, recovers, and completes a
meaningful journey.

This is not a second production design system. Existing production components and motion rules in
`docs/FRONTEND_DESIGN_ROADMAP.md` remain stable during Alpha. DL-4 prepares behavior hypotheses for
testing if PV-1 identifies inconsistency, uncertainty, or feedback problems.

DL-4 is the final planned Design Lab study before PV-1 evidence.

## 2. Product Questions

1. Does every interaction acknowledge input quickly enough to feel reliable?
2. Does feedback remain close to the object or task it describes?
3. Can candidates distinguish pending, complete, failed, offline, and conflicting states?
4. Do long-running tasks explain truthful stages without fake percentages or theatrical AI?
5. Does motion clarify continuity without slowing repeated work or causing discomfort?
6. Does a success state identify the next useful action rather than merely celebrate?
7. Does the interface adapt to writing, reviewing, exporting, and recovery intent?

## 3. Current Behavior Inventory

TalentLaunch already includes:

- shared buttons, progress, skeleton, empty, processing, alert, dialog, and confirmation primitives;
- a 150ms control color rhythm and approximately 160-180ms shell, toast, and dialog entrances;
- reduced-motion handling for key route and Builder interactions;
- accurate progress components plus indeterminate treatment when completion cannot be measured;
- stage-specific Resume upload and analysis language in several workflows;
- inline save, offline, conflict, AI review, and export-verification states;
- route-local motion for score changes, progress widths, upload readiness, and result reveals.

The following are hypotheses, not validated findings:

- Route-local state behavior may feel inconsistent even when each instance is individually usable.
- Repeated spinners and pulse effects may not always explain what is happening.
- Reduced-motion handling exists but may not be uniformly applied to every route-local animation.
- Success feedback ranges from quiet save status to prominent journey completion without a shared
  significance rule.
- Some progress bars animate for visual continuity even when users may prefer immediate updates.
- Operational cards occasionally lift on hover while other cards change only border or color.

PV-1 and a dedicated prototype comparison must determine whether these differences create a real
user problem.

## 4. Behavioral Principles

### Acknowledge input immediately

Pointer and touch input receive visible pressed or selected feedback without waiting for a network
response. Keyboard commands remain immediate and do not animate.

### Preserve context

Drawers emerge from their trigger side, proposals remain connected to their exact evidence, and
focus returns to its origin after transient UI closes.

### Match feedback to significance

- Routine success stays local and quiet.
- Recoverable failure explains the next action near the affected work.
- Data-loss risk or irreversible action may interrupt with confirmation.
- Journey completion can receive one deliberate completion moment.

### Describe real work

Stages and progress come from runtime facts. Timer-driven labels, fake percentages, and staged
theater are excluded.

### Motion never carries meaning alone

Text, state, focus, and semantics communicate the outcome. Motion reinforces continuity only.

### One memorable moment per journey

Delight is reserved for a rare, meaningful transition. It is not layered onto every card, score,
button, or notification.

## 5. Common Interaction State Model

```text
Idle
  -> Hover or focus
  -> Pressed or selected
  -> Pending, when asynchronous
  -> Success or recoverable error
  -> Stable next state
```

Rules:

- `Disabled` is a capability state, not a substitute for `Pending`.
- Pending controls retain a stable label or provide a specific pending label.
- Success and error states identify the object affected.
- A failed mutation preserves user input and offers one primary recovery action.
- Repeated operations do not replay rare delight behavior.
- Status changes announce once through a scoped live region.

## 6. Motion Vocabulary

These values are prototype hypotheses aligned with the existing production rhythm. They do not
authorize new tokens or CSS changes.

| Behavior | Target duration | Purpose |
| --- | ---: | --- |
| Keyboard command | `0ms` | High-frequency actions must feel immediate |
| Pointer press feedback | `90-120ms` | Confirm direct manipulation |
| Hover or focus color | `120-150ms` | Clarify interactivity without movement |
| Local disclosure | `150-180ms` | Prevent a jarring state replacement |
| Page content entrance | `180ms` | Preserve route continuity without delaying navigation |
| Dialog or popover | `160-200ms` | Connect a transient layer to its trigger or task |
| Drawer | `200-220ms` | Explain spatial origin and destination |
| Reorder settle | `220ms` | Confirm direct manipulation after drop |
| Rare journey reveal | `220-280ms` | Mark a meaningful completion without spectacle |

### Easing

- Enter and exit: the existing strong ease-out, approximately
  `cubic-bezier(0.22, 1, 0.36, 1)`.
- On-screen movement or reorder: a restrained ease-in-out, only when direct manipulation needs it.
- Hover and color: standard ease.
- Continuous indeterminate progress: linear movement or a consistent bounded loop.
- Never use `ease-in` for UI entrance.

### Property rules

- Prefer `transform` and `opacity` for movement.
- Use color and border transitions for operational cards; elevation is not a global hover behavior.
- Do not animate layout dimensions for routine disclosure when a transform or instant reflow works.
- Do not animate from `scale(0)`.
- High-frequency keyboard, search, selection, and typing actions do not animate.

## 7. Component Behavior Matrix

| Component | Input acknowledgment | Pending | Completion | Motion limit |
| --- | --- | --- | --- | --- |
| Primary button | Color plus subtle pointer press | Stable width, spinner only with text | Update nearby task state | No keyboard animation; pointer press only |
| Secondary button | Border or background response | Specific pending label | Quiet local confirmation | No elevation |
| Icon command | Tooltip on focus/hover, immediate pressed state | Disabled only when the command cannot repeat safely | Preserve focus | No entrance animation |
| Link or navigation row | Color and direction cue | Navigation remains interruptible | Destination owns completion | No delayed route transition |
| Card | Border/color change only when clickable | Local skeleton or status | Content replaces in stable geometry | Static metric cards do not lift |
| Tab or segmented control | Selected indicator and ARIA state | Keep current panel until replacement is ready | New panel receives heading focus only when appropriate | 120-150ms color; no sliding indicator required |
| Menu or popover | Opens from trigger | Busy items remain labelled | Returns focus to trigger | 125-180ms |
| Drawer | Scrim, labelled panel, focus placement | Content skeleton inside panel | Returns focus and preserves page location | 200-220ms transform |
| Dialog | Immediate backdrop and focus trap | Footer shows specific pending action | Close only when outcome is stable | 160-200ms; no bounce |
| Toast | Passive and nonblocking | Not used for long-running work | Names completed object | 180ms; no repeated keyframe restart |
| Progress | Label plus actual value or indeterminate state | Stage text remains stable | Replaced by outcome and next action | Width animation optional; reduced motion is immediate |
| Drag and drop | Lift or outline only during direct manipulation | Not applicable | Stable drop indicator and announcement | 220ms settle; keyboard alternative |
| Tooltip | Appears after established delay; immediate when moving among toolbar items | Not applicable | Disappears without moving surrounding content | Opacity only |

## 8. Resume Upload Behavior

The upload experience uses real stages from the existing processing pipeline.

```text
File selected
  -> Uploading securely
  -> Reading Resume text
  -> Detecting Resume sections
  -> Checking ATS compatibility
  -> Building the Resume report
  -> Ready for review
```

Rules:

- Display a stage only when the server or client can identify it truthfully.
- Completed stages use text and an icon; they do not rely on a green color alone.
- Do not show a percentage when the total work is unknown.
- Keep the filename and cancellation or recovery path visible where supported.
- A parsing failure names the file type problem and offers supported alternatives.
- The report reveal begins only after the complete report exists.

## 9. Resume Report Behavior

- Preserve the report frame while sections become ready; avoid shifting the page around a spinner.
- Measured scores appear as measured values, not a theatrical count from zero.
- The highest-priority recommendation receives focus through hierarchy, not repeated pulsing.
- Expanding evidence uses a local disclosure and preserves reading position.
- Opening a fix keeps the original evidence and score context available.
- A report export shows local progress and ends with a concrete download or recovery state.

## 10. Builder Behavior

- Selecting a Resume block uses a short border or background transition without moving the page.
- Contextual actions appear near the selection and have keyboard and touch equivalents.
- AI processing names the actual selected section or evidence task when known.
- Before/after review remains static and readable; animation does not conceal changed words.
- Accepting a proposal changes only the draft, then starts measured re-analysis.
- A score change appears only after analysis; no projected value animates into a measured value.
- Autosave stays quiet. Conflict and offline states become prominent only when candidate action is
  required.
- Focus mode removes supporting chrome immediately or with a single restrained disclosure; typing
  and caret movement remain unanimated.

## 11. Application and Tailoring Behavior

- Job understanding exposes deterministic extraction stages before comparison begins.
- Evidence match rows reveal details locally and preserve the selected requirement.
- Tailoring progress counts reviewed recommendations, not elapsed animation time.
- Accept, reject, and manual edit outcomes remain visible in the plan history.
- Application-ready completion identifies remaining blockers before showing success.
- Moving to Builder preserves application, recommendation, and exact Resume target context.

## 12. Loading Behavior

### Latency bands

| Observed duration | Prototype response |
| --- | --- |
| Under approximately 300ms | Preserve stable content; acknowledge the initiating control without flashing a spinner |
| 300ms-1s | Show local pending feedback with a stable label |
| 1s-10s | Show task or stage language and indeterminate progress when total work is unknown |
| Over 10s | Explain the current stage, expected continuation behavior, and any safe cancel or leave option |

The interface does not intentionally delay a fast response to satisfy these bands.

### Geometry

- Initial skeletons match final geometry.
- Local refresh preserves existing data until replacement is ready unless stale data would be
  unsafe.
- Long-running AI does not blank the document or report.
- Multiple spinners do not compete on one task surface.

## 13. Empty States

Every empty state answers:

1. What is absent?
2. Why would it be useful here?
3. What is the one best next action?

```text
No job-specific Resume yet
Create one when you are ready to tailor your main Resume for a role.
[Choose an application]
```

Rules:

- Do not use `No data` as the full message.
- Do not show a primary CTA when the user lacks permission or prerequisite data.
- Empty states use one restrained icon or visual signal, not decorative illustration by default.
- Repeated empty records use compact rows rather than large cards.

## 14. Error and Recovery States

An error state contains:

```text
What could not be completed
What candidate work remains available or unchanged
One primary recovery action
Optional support detail or request ID
```

Example prototype:

```text
We could not read this PDF
No Base Resume was changed.
[Choose another PDF or DOCX]
```

Behavior rules:

- Move focus to the error summary or invalid field when action is required.
- Keep entered values and selected files where safely possible.
- Use border, icon, text, and focus rather than a default shake animation.
- A shake may be explored only for a rare, local invalid direct-manipulation gesture, never for a
  form, payment, Resume upload, or assistive-technology workflow.
- Alerts interrupt only for data loss, security, payment, or irreversible consequences.

## 15. Success States

Success significance determines presentation:

| Level | Example | Feedback |
| --- | --- | --- |
| Routine | Autosave completed | Quiet status near the document |
| Task | Report exported | Local confirmation with the resulting action |
| Milestone | First evidence-backed improvement accepted | Brief result plus measured next step |
| Journey | Job-specific Resume is reviewed and verified | Dedicated completion state with the next journey action |

Success copy answers what is ready and what the candidate can do next. It does not celebrate every
network mutation.

## 16. Intent-Adaptive Focus

| Intent | Keep visible | De-emphasize |
| --- | --- | --- |
| Writing | Resume, caret, local formatting, save state | Scores, versions, global recommendations |
| Reviewing | Exact target, before/after, evidence, decision controls | Templates and unrelated settings |
| Designing | Semantic preview, ATS-safe template controls | AI queue and detailed report |
| Exporting | Artifact, format, verification, download state | Editing controls |
| Recovering | Local/server difference, preservation status, recovery actions | Scores and secondary navigation |

Changing intent preserves the candidate's document selection and does not imply a different Resume
artifact unless explicitly stated.

## 17. AI Personality and Feedback

TalentLaunch communicates as an evidence system, not a conversational persona.

Prefer:

```text
Evidence found
Recommendation available
Estimated effect
Ready for your review
No supporting evidence found
```

Avoid:

```text
I think
I fixed your Resume
Trust me
Perfect match
Guaranteed improvement
```

Rules:

- Name the source, target, and uncertainty when they matter.
- Do not expose or simulate private chain-of-thought.
- Never imply a proposal has been accepted.
- Use professional, concise language and no artificial enthusiasm.
- A failed AI request preserves the selected content and offers manual editing.

## 18. Sound Research Boundary

No sound is proposed for Alpha.

If later evidence justifies exploration:

- sound remains optional and off by default for web use;
- it is reserved for a rare, significant completion, never typing, saving, hovering, or routine AI;
- visual text communicates the same outcome;
- system mute, browser autoplay restrictions, user preference, and public environments are respected;
- no Resume, application, or account information is encoded in a sound;
- user testing includes people who cannot perceive audio and people sensitive to unexpected sound.

The likely value is low until evidence shows that off-screen completion feedback is needed.

## 19. Delight Budget

One candidate moment may be explored per journey:

- Resume journey: first complete report reveal.
- Builder journey: first accepted recommendation followed by a real measured improvement.
- Job journey: reviewed job-specific Resume reaches its actual readiness gate.
- Interview journey: completed practice session with a saved report.

Constraints:

- No confetti, autoplay audio, bouncing scores, or repeated celebration.
- Do not celebrate unsupported score projections.
- Returning users receive quieter feedback than first-time users.
- Reduced motion uses an immediate visual state and concise message.
- A completion moment must expose the next action within the same viewport.

## 20. Accessibility Requirements

- Honor `prefers-reduced-motion` globally in every prototype.
- Reduced motion removes transform and layout animation while preserving necessary opacity, color,
  text, and focus feedback.
- Important state is available without motion, sound, hover, or color.
- Pointer-only micro-interactions have keyboard and touch equivalents.
- Focus remains visible and follows the task rather than the animated element.
- Live regions announce state changes once and avoid repeated stage narration.
- Auto-dismissed feedback never contains the only recovery instruction.
- Flashing, parallax, large peripheral motion, and repeated scale effects are excluded.
- Test at 200% zoom, 400% text reflow, reduced motion, keyboard only, and screen reader.

## 21. Prototype Variants

### Variant A: Quiet Utility

Only color, border, focus, and opacity feedback. Drawers and dialogs use the existing short motion.
This is the lowest-motion control.

### Variant B: Spatial Continuity

Adds restrained transforms for drawers, reordering, and contextual review so origin and destination
remain understandable.

### Variant C: Stage Transparency

Keeps Variant A motion but invests in truthful processing stages, local status, and task completion
language.

### Variant D: Milestone Delight

Uses Variant C plus one rare completion transition per journey. Routine interactions remain quiet.

No variant changes task capability or backend timing.

## 22. Validation Protocol

Run only after PV-1 identifies a repeated feedback, waiting, recovery, or interaction-consistency
problem.

### Tasks

1. Upload and analyze a Resume while explaining the current system state.
2. Accept one recommendation and identify when the draft and measured score actually change.
3. Recover from a failed upload, offline save, and conflicting Builder update.
4. Navigate and edit using keyboard only.
5. Repeat the core task with reduced motion enabled.
6. Identify the next action after report, export, and application-ready success.

### Metrics

| Metric | Measurement |
| --- | --- |
| State comprehension | Correct identification of idle, pending, complete, and failed states |
| Perceived responsiveness | Rating plus observed repeated clicks or abandonment |
| Progress trust | Correct understanding of what is measured versus indeterminate |
| Recovery success | Completion without losing authored work or choosing an unsafe action |
| Next-action time | Seconds from success to the correct next action |
| Motion comfort | Self-report and observed distraction with normal and reduced motion |
| Accessibility | Keyboard, screen-reader, focus, zoom, and reduced-motion completion |
| Delight recall | Whether the participant recalls the intended milestone without losing task understanding |

### Promotion rule

A behavior can be promoted only when it improves state comprehension, task completion, recovery, or
trust without reducing accessibility, perceived speed, or candidate control. Record the result as a
`PI-*` insight before engineering begins.

## 23. Decision Record

Complete after testing:

```text
Triggering PI insight:
Prototype version:
Baseline behavior:
Tested behavior:
Participant count:
State comprehension result:
Task result:
Recovery result:
Motion comfort result:
Accessibility result:
Decision: promote / iterate / archive / inconclusive
Approved production scope:
Round 2 validation plan:
```

## 24. Research References

- [W3C: Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [Apple Human Interface Guidelines: Motion](https://developer.apple.com/design/human-interface-guidelines/motion)
- [Apple Human Interface Guidelines: Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback)
- [Apple Human Interface Guidelines: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- [Motion accessibility guidance](https://motion.dev/docs/react-accessibility)

## 25. Lab Pause Decision

DL-4 completes the planned foundational exploration set:

- DL-1: Resume Report layout and hierarchy.
- DL-2: Builder composition and contextual AI.
- DL-3: Interaction language.
- DL-4: Interaction behavior and motion.

Do not begin DL-5, navigation redesign, route redesign, or production implementation until PV-1
evidence identifies the next design problem. Existing DL studies may advance to
`Ready for Validation` only when a versioned prototype and moderated test protocol are prepared.

