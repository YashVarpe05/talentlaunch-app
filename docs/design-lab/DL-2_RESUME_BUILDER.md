# DL-2: Resume Builder Concept Study

**Status:** Exploring; not approved for production  
**Baseline:** TalentLaunch Alpha 1.0 Resume Builder  
**Audience:** Candidates editing a Base Resume or reviewing a job-specific change  
**Related assumptions:** `PA-001`, `PA-002`, and `PA-003` in `docs/PRODUCT_INSIGHTS.md`  
**Design Lab review:** Passed for continued prototyping; no production promotion

## 1. Objective

Explore how the existing Resume Builder can feel calmer, more legible, and more direct while keeping
the Resume document as the primary work surface. The study changes presentation and interaction
hierarchy only. It does not change the canonical Resume, scoring, AI, autosave, versioning, export,
or approval behavior.

No concept in this study is a production recommendation. The current Alpha remains the baseline for
PV-1.

## 2. Current Capability Inventory

The production Builder already provides:

- a command bar with navigation, save state, undo, redo, search, export, and version actions;
- an ordered and hideable Resume outline;
- an editable Tiptap document canvas with stable section and block identities;
- contextual document, content, review, design, AI, and version controls;
- inline AI proposals with before/after review and explicit acceptance;
- live Resume analysis, quality markers, job context, and improvement queues;
- autosave, offline state, conflict recovery, structural history, and version creation;
- separate mobile surfaces for outline, Resume, and inspector;
- shared semantic rendering for preview and export.

DL-2 does not propose rebuilding any of these systems. It studies how to reveal them at the right
time.

## 3. Baseline Design Hypotheses

The following observations come from the current code, design specification, and existing Builder
screenshot. They are not validated user findings:

- The three persistent columns make the document visually smaller than its importance.
- The outline exposes many row actions at once, increasing icon density.
- Five inspector modes compete with selection-specific content and require substantial scrolling.
- Editing, quality review, ATS guidance, design, AI, and versioning appear as peer concerns even when
  the candidate is trying to complete one immediate task.
- The current system is powerful, but first-time users may not know whether to edit the page,
  structured content, the outline, or the inspector.
- Mobile correctly separates surfaces, but a tab label alone may not preserve enough context when
  moving between the document and a recommendation.

PV-1 must confirm or reject these hypotheses before any production response.

## 4. Research Synthesis

| Reference | Interaction pattern studied | Useful lesson for DL-2 | Pattern not to copy |
| --- | --- | --- | --- |
| Enhancv | Resume canvas, sections, templates, ATS checks, writing support, and a top editor toolbox | Keep Resume-specific tools discoverable and connect checking directly to editing | Do not place every feature in one persistent toolbar or reproduce its layouts and language |
| Cursor | Selection-scoped inline edit with surrounding context and an explicit instruction | Put AI next to the selected Resume content and preserve the candidate's control | Do not turn the Builder into a chat client or allow broad silent edits |
| Notion | Hover block handles, contextual actions, slash commands, movable blocks, and a mobile keyboard toolbar | Reveal structural controls on intent and give mobile a purpose-built editing surface | Do not expose arbitrary block types that break Resume semantics or ATS-safe structure |
| Google Docs | Document outline, suggestion preview, accept/reject, export, and version history | Make proposals visibly different from authored content and keep review reversible | Do not reproduce a general word processor or overload screen readers with many simultaneous suggestions |
| Figma | Canvas as the center, structure on the left, properties based on selection on the right | Let selection determine the inspector and keep the object being edited visually dominant | Do not import design-tool complexity, infinite canvas behavior, or pixel-level Resume positioning |
| Linear | Contextual menus, predictable commands, and keyboard-first speed | Keep repeated commands quiet, direct, and consistent | Do not animate high-frequency commands or hide essential actions behind shortcut knowledge |

The synthesis suggests one shared direction: **document first, context second, global tools last**.

## 5. Design Invariants

Every concept must:

- preserve the Base Resume and variant boundaries;
- use the existing canonical Resume JSON and Builder editing engine;
- retain explicit preview, accept, reject, and manual-edit control for AI proposals;
- keep measured scores separate from projected gains;
- keep export and document preview semantically aligned;
- expose save, offline, conflict, and read-only states without relying on color alone;
- provide keyboard alternatives for drag and drop;
- keep the full feature set reachable without showing it all simultaneously;
- preserve TalentLaunch branding and the existing design-system tokens;
- avoid unsupported 90+ claims, peer ranking, and hiring guarantees.

## 6. Shared Interaction Priority

All concepts use this priority order:

1. **Document:** the Resume content and current selection.
2. **Current task:** the exact edit or recommendation being reviewed.
3. **Trust:** evidence, reason, confidence, and expected impact.
4. **State:** saved, saving, offline, conflict, or read-only.
5. **Structure:** section order, visibility, and completeness.
6. **Utilities:** design, versions, export, search, and secondary settings.

## 7. Core User Flows

### Direct editing

```text
Open Builder
  -> Resume receives visual focus
  -> Select a line or section
  -> Contextual actions appear
  -> Edit directly
  -> Save state confirms persistence
  -> Analysis refreshes without stealing focus
```

### Report or tailoring handoff

```text
Open Builder from recommendation
  -> Exact section and block receive focus
  -> Recommendation explains why and shows evidence
  -> Candidate previews before/after
  -> Accept, reject, or edit manually
  -> Measured analysis runs after the document changes
  -> Candidate sees the outcome and next supported action
```

### Structural editing

```text
Open outline
  -> Select or reorder section
  -> Canvas preserves location and selection
  -> Keyboard and button alternatives mirror drag behavior
  -> Undo restores the prior structure
```

### Recovery

```text
Save fails or conflict appears
  -> Current text remains intact
  -> Global editing pauses only when required
  -> Candidate compares local and server state
  -> Reload, preserve as variant, or retry explicitly
```

## 8. Concept A: Focused Studio

### Intent

Refine the current three-pane workspace without changing its mental model. The rails become quieter,
row actions become contextual, and the document receives more width.

```text
+-----------------------------------------------------------------------+
| Back  Resume title        Saved       Undo Redo       Export  Version |
+-------------+-----------------------------------------+---------------+
| Outline     |                                         | Inspector     |
|             |             Resume document             |               |
| Summary     |                                         | Selection     |
| Experience  |                                         | properties    |
| Projects    |                                         |               |
| Education   |                                         |               |
| Skills      |                                         |               |
+-------------+-----------------------------------------+---------------+
| Page 1 of 1            612 words               Resume quality 82      |
+-----------------------------------------------------------------------+
```

### Behavior

- Outline rows show title and status by default; move, duplicate, hide, and delete live in one
  contextual menu.
- The inspector defaults to selection content. Document, design, review, AI, and versions are
  accessible from a compact mode menu rather than five equally weighted tabs.
- The command bar contains only global document commands.
- The document remains editable and centered at a stable paper width.

### Evaluation

| Dimension | Assessment |
| --- | --- |
| Why | Tests whether the current architecture only needs quieter hierarchy and more canvas space. |
| Cognitive load | Medium; three regions remain visible but expose fewer controls. |
| Accessibility | Familiar landmarks and direct reading order; row menus and reorder controls require full keyboard equivalents. |
| Mobile | Resume is the default surface; Outline and Inspector open as full-height task drawers with a persistent return to Resume control. |
| Motion | Inspector content cross-fades in 150ms; rail open/close uses a 200ms interruptible transform; keyboard navigation is instant. |
| Trade-offs | Lowest learning cost and easiest comparison with the baseline. |
| Risks | Three persistent regions may still make the Builder feel dense and shrink the document on laptops. |

## 9. Concept B: Document First

### Intent

Make the Resume the only persistent work surface. Structure and properties appear on demand; common
editing and AI actions live beside the selected content.

```text
+-----------------------------------------------------------------------+
| Back  Resume title       Saved       Outline  Review  Design  Export  |
+-----------------------------------------------------------------------+
|                                                                       |
|                         Resume document                               |
|                                                                       |
|          [selected bullet]  [Improve] [Quantify] [More]               |
|                                                                       |
|                                     +-----------------------------+   |
|                                     | Context tray when requested |   |
|                                     +-----------------------------+   |
+-----------------------------------------------------------------------+
| Page 1 of 1       Fit       Quality map off        Resume quality 82  |
+-----------------------------------------------------------------------+
```

### Behavior

- The outline is a temporary left drawer, not a permanent rail.
- Selecting text or a semantic block reveals a short inline toolbar.
- A right context tray opens only for work that needs explanation, structured fields, design, or
  review. Closing it restores the canvas width.
- AI starts from an exact selection and always returns a reviewable diff.
- Global tools remain in the command bar; selection actions never duplicate there.

### Evaluation

| Dimension | Assessment |
| --- | --- |
| Why | Tests whether removing persistent tool chrome improves focus and makes editing feel direct. |
| Cognitive load | Low until a contextual task begins. |
| Accessibility | Inline actions must also be reachable from a block action menu and keyboard command; focus must return to the exact selection after closing the tray. |
| Mobile | Selection actions move to a toolbar above the keyboard; review opens as a bottom sheet that can expand to a full screen. |
| Motion | Inline toolbar appears with opacity only; drawers use a 200ms transform; save and keyboard commands do not animate. |
| Trade-offs | Largest document and calmest visual field. |
| Risks | Outline, versions, and design controls may become less discoverable; hover-dependent controls would fail on touch unless mirrored explicitly. |

## 10. Concept C: Guided Improvement

### Intent

Optimize the Builder for a candidate arriving from Resume Report or Job Tailoring. One supported
recommendation becomes the active task while the Resume remains visible and editable.

```text
+-----------------------------------------------------------------------+
| Google SWE Resume        Saved               2 of 5 improvements      |
+------------------------+----------------------------------------------+
| Current improvement    |                                              |
|                        |              Resume document                 |
| Add measurable impact  |                                              |
| Why                    |      [exact target highlighted]              |
| Evidence               |                                              |
| Confidence             |                                              |
| Expected effect        |                                              |
|                        |                                              |
| Before / After         |                                              |
| Accept Reject Edit     |                                              |
+------------------------+----------------------------------------------+
| Skip for now                     Measured result updates after change |
+-----------------------------------------------------------------------+
```

### Behavior

- The active task panel starts with `What`, `Why`, `Evidence`, `Confidence`, and projected impact.
- The exact target is highlighted in the document; the candidate can edit it manually at any time.
- Accepting or rejecting advances only after showing the measured outcome or explaining why no
  score changed.
- `Leave guided review` returns to normal document editing without losing progress.
- General Builder tools remain available through a quiet command menu.

### Evaluation

| Dimension | Assessment |
| --- | --- |
| Why | Tests whether a clear next action and evidence-led sequence improve completion and trust after handoff. |
| Cognitive load | Low per recommendation; the broader document structure is intentionally secondary. |
| Accessibility | The panel and document must not create a focus trap; target jumps announce the section and block; progress uses text rather than animation alone. |
| Mobile | Recommendation and Resume become two explicit steps with a persistent `Review` / `Resume` switch and remembered scroll position. |
| Motion | Target highlight settles in 180ms; accepted state changes in place; no automatic carousel or forced advancement. |
| Trade-offs | Strong continuity from report to edit and a clear completion moment. |
| Risks | Can feel controlling for experienced users, hide broader editing capabilities, or overemphasize AI-generated priorities. |

## 11. Concept D: Calm Modes

### Intent

Separate different cognitive jobs instead of placing all tools around one canvas. `Write`, `Review`,
`Design`, and `Versions` are peer modes that preserve the same document and selection.

```text
+-----------------------------------------------------------------------+
| Resume title          Saved         Write | Review | Design | Versions|
+-----------------------------------------------------------------------+
|                                                                       |
|                         Active mode surface                           |
|                                                                       |
| Write:    Resume document with direct editing                         |
| Review:   Findings and before/after linked to the document            |
| Design:   Paper preview plus restrained template settings             |
| Versions: Timeline, compare, restore                                  |
|                                                                       |
+-----------------------------------------------------------------------+
| Context retained: Experience -> Bullet 2                  Quality 82  |
+-----------------------------------------------------------------------+
```

### Behavior

- `Write` removes scores and secondary tools from the immediate editing field.
- `Review` pairs a recommendation queue with exact document targets.
- `Design` shows semantic preview and a small set of ATS-safe presentation controls.
- `Versions` gives the timeline enough space for comparison and recovery.
- Switching mode preserves selection, caret, scroll position, and unsaved work.

### Evaluation

| Dimension | Assessment |
| --- | --- |
| Why | Tests whether separating writing, evaluation, appearance, and history reduces mixed-mode confusion. |
| Cognitive load | Low inside each mode, with a higher navigation cost between modes. |
| Accessibility | Modes use a real tablist with arrow-key behavior; each panel has one heading and predictable focus entry. |
| Mobile | The same four modes become a compact top selector; each mode is independently usable at 320px without desktop sidebars. |
| Motion | Mode transitions use a short opacity change only; selection restoration is immediate and not animated. |
| Trade-offs | Gives complex tools room and produces the cleanest mobile composition. |
| Risks | Candidates may not understand where an action lives, mode switching may interrupt flow, and the document is not always visible. |

## 12. Concept Comparison

| Concept | Strongest hypothesis | Main risk | Primary metric |
| --- | --- | --- | --- |
| A: Focused Studio | Quieter three-pane hierarchy is sufficient | Density remains | Task completion with fewer wrong-panel interactions |
| B: Document First | Contextual tools improve focus and direct editing | Reduced discoverability | Time to first edit and document-focus rating |
| C: Guided Improvement | One evidence-backed task improves handoff completion | AI feels controlling | Time to first accepted or manually completed improvement |
| D: Calm Modes | Separating cognitive jobs reduces confusion | Mode-switch cost | Correct destination selection and completion by mode |

Design Lab review may prioritize concepts for prototype investment. It does not select a production
winner before testing.

## 13. Typography and Spacing Study

All concepts inherit the production design system rather than creating a separate visual brand.

### Application UI

- Resume title: 14-16px, medium weight.
- Panel heading: 13-14px, semibold.
- Control and status text: 12-13px.
- Evidence and explanation: 13-14px with a 1.45-1.55 line height.
- Avoid uppercase micro-labels except short stable status categories.
- Keep letter spacing at `0`.

### Resume document

- Use the selected template's export typography, not the application UI font.
- Editing and semantic preview must preserve the same print measurements.
- Do not scale document type with viewport width; scale the paper as a whole in fit mode.

### Spacing

- Use the existing 4px scale: `4, 8, 12, 16, 20, 24, 32, 40`.
- Command groups: 8px internal, 16-20px between groups.
- Panel padding: 16px compact, 20-24px for explanations and diffs.
- Canvas breathing room: at least 24px on laptop and 32-48px on wide desktop.
- Avoid nested cards in inspectors. Use headings, dividers, and unframed groups.

## 14. Motion Study

Motion communicates continuity; it does not decorate routine editing.

| Interaction | Proposed behavior |
| --- | --- |
| Block selection | 120ms border/background transition; no scale |
| Contextual toolbar | 120-150ms opacity; anchored to the selection |
| Inspector or drawer | 180-220ms interruptible transform and opacity |
| Section reorder | Direct manipulation with a stable drop indicator; 220ms settle |
| AI processing | Stable placeholder with named analysis stage; no looping decorative scene |
| Before/after | Static diff by default; optional preview switch without layout jump |
| Accept/reject | Immediate state update followed by measured analysis status |
| Save | Text/icon state change without celebratory animation |

Reduced motion removes transforms and preserves immediate focus placement. Keyboard-triggered
commands do not animate.

## 15. Accessibility Requirements

- The Resume document, outline, inspector, and status region have explicit landmarks and labels.
- Visual selection and programmatic selection remain synchronized.
- Every hover action has a keyboard and touch equivalent.
- Reorder supports move up/down and keyboard operation in addition to drag.
- Inline AI review announces proposal boundaries as inserted and removed content.
- Focus returns to the originating Resume block after closing a menu, drawer, or review.
- Save, offline, conflict, and analysis changes use scoped live regions.
- Scores, severity, and quality markers include text and never rely on color alone.
- Controls meet WCAG 2.2 target size requirements; mobile targets are at least 44px.
- The primary workflow reflows at 200% zoom and remains usable at 400% text zoom.
- A screen-reader user can preview with or without AI proposals to avoid excessive diff narration.

## 16. Responsive Behavior

### Wide desktop

- Maximum two persistent supporting regions; the document remains the largest surface.
- Paper stays centered and never stretches to fill the canvas.

### Laptop

- One supporting region may collapse automatically based on available canvas width.
- Fit mode must keep Resume text inspectable; if it becomes too small, the app should prefer a
  drawer over shrinking the document further.

### Tablet

- Canvas plus one independently usable drawer.
- Selection context persists when the drawer opens or closes.

### Mobile

- One task surface at a time.
- Resume is the default surface for direct editing.
- Editing controls move above the software keyboard.
- Review uses a bottom sheet or dedicated mode, never a narrow desktop inspector.
- Outline navigation returns to the same document position.
- No horizontal page overflow at 320px.

## 17. Prototype Rules

- Build prototypes outside production routes and production bundles.
- Use one anonymized canonical Resume fixture across all concepts.
- Use identical Builder capabilities, recommendation quality, and content in every variant.
- Prototype the direct-edit flow and the report-to-Builder handoff separately.
- Include saving, offline, conflict, AI pending, accepted, rejected, and no-score-change states.
- Do not make controls appear functional unless the prototype handles the expected result.
- Record the prototype version and viewport used in each session.
- Do not promote visual preference as usability evidence.

## 18. Validation Protocol

Run DL-2 comparison only after the current Alpha Builder baseline has been observed in PV-1.

### Tasks

1. Find and edit a specific experience bullet.
2. Move the Projects section above Education.
3. Review an AI proposal, explain its evidence, and accept or reject it.
4. Find a previous version without losing the current edit.
5. Recover from an offline or conflict state.
6. On mobile, move from a recommendation to its exact Resume target and back.

### Metrics

| Metric | Measurement |
| --- | --- |
| Time to first edit | Seconds from Builder arrival to a deliberate content edit |
| Target accuracy | Whether the participant edits the requested exact block |
| First-action accuracy | Whether the first action advances the stated task |
| Panel confusion | Wrong-surface openings and reversals |
| Recommendation comprehension | Correct explanation of what, why, and evidence |
| Review trust | Trust score plus evidence inspection behavior |
| Document focus | Participant rating of whether the Resume remained the clear primary surface |
| Recovery success | Completion without losing authored text |
| Mobile task completion | Completion without horizontal overflow or hidden context |
| Accessibility guardrail | Keyboard, screen reader, focus, zoom, and reduced-motion success |

### Comparison method

- Preserve the production Alpha Builder as the baseline.
- Compare no more than two lab concepts in one participant session.
- Counterbalance concept order.
- Ask task and comprehension questions before preference questions.
- Keep facilitator assistance and fixture data identical.
- Treat preference as supporting evidence, not the winning metric.

## 19. Decision Record

Complete after testing:

```text
Resulting PI insights:
Baseline metrics:
Concept metrics:
Observed regressions:
Accessibility findings:
Decision: promote / iterate / archive / inconclusive
Reason:
Product Council approval:
Engineering scope, if promoted:
Round 2 validation plan:
```

## 20. Research References

- [Enhancv Resume Builder](https://enhancv.com/)
- [Enhancv editor toolbox and section controls](https://help.enhancv.com/en/articles/14432262-how-to-add-a-new-section-to-your-resume-in-the-new-editor-toolbox-on-top)
- [Cursor Inline Edit](https://docs.cursor.com/en/inline-edit/overview)
- [Notion writing and editing basics](https://www.notion.com/help/writing-and-editing-basics)
- [Google Docs suggestion review](https://support.google.com/docs/answer/6239410)
- [Google Docs document outline](https://support.google.com/docs/answer/6367684)
- [Figma Properties Panel](https://help.figma.com/hc/en-us/articles/360039832014-Design-Prototype-and-view-Code-in-the-Properties-Panel)
- [Linear contextual menu design](https://linear.app/blog/invisible-details)

## 21. Design Lab Review Outcome

**Decision:** Continue as an L2 Design Lab exploration. Do not enter engineering.

### Prototype direction

- **Primary composition:** Concept B, Document First.
- **Primary AI interaction:** Concept C, Guided Improvement.
- **Supporting behavior:** Progressive disclosure from Concept D without requiring users to choose a
  mode before editing.
- **Reference only:** Concept A contributes quieter outline and inspector patterns but is not the
  primary composition.

This prioritization determines where disposable prototype effort goes. It is not evidence that the
direction solves a production problem.

### Three-question hierarchy

Every DL-2 prototype must let the candidate answer, above the fold:

1. What am I editing?
2. What should I improve next?
3. How do I review or apply it?

Global ATS detail, evidence graphs, versions, history, templates, and formatting remain reachable
through progressive disclosure rather than competing with these questions.

### Required prototype studies

- **Focus state:** a distraction-free state containing the Resume, caret or selection, and current
  proposal. A shortcut may be tested, but it cannot be the only way to enter or leave the state.
- **Command palette:** navigation and infrequent commands such as jump to section, open versions,
  export, and review suggestions. Common direct-edit actions remain visible in context.
- **Contextual toolbar:** selection-scoped rewrite, quantify, grammar, ATS, and evidence actions with
  keyboard and touch equivalents.
- **Semantic outline:** section readiness and evidence state supplement section names without using
  color as the only signal.
- **Transparent AI status:** actual stages such as reading the selected section, checking evidence,
  comparing job context, and preparing a proposal. Do not invent determinate progress when the
  runtime cannot provide it.

### Motion constraint

- Hover and focus feedback: approximately 120ms.
- Disclosure expansion: approximately 180ms.
- Drawer movement: approximately 220ms.
- Keyboard commands, save confirmation, and routine text editing: immediate.
