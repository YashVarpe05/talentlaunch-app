# TalentLaunch Design Lab Charter

**Status:** Frozen after DL-4; no new studies before PV-1 evidence  
**Applies to:** Disposable product-design hypotheses and prototypes  
**Production authority:** None

## 1. Mission

The Design Lab answers focused `What if?` questions without changing the Alpha baseline.
It exists to make ideas concrete enough to test, compare, reject, or refine before engineering work
is authorized.

> Prototypes may influence thinking. Only validated evidence may influence production.

This is the Design Lab promotion law. It complements, but does not modify, the canonical Product
Principles in `docs/PRODUCT_PRINCIPLES.md`.

The foundational study set is research-complete. Its concepts remain unvalidated until moderated
evidence advances them through the lifecycle below. During the freeze, Research Lab and PV-1 may
collect evidence, but Design Lab does not create new studies, variants, or production proposals.

## 2. Boundaries

Design Lab work must not:

- modify candidate-facing routes, production components, APIs, schemas, scoring, prompts, or data;
- create a roadmap commitment or imply that a concept has been approved;
- be merged into production under a design-only decision;
- change the Alpha 1.0 baseline during PV-1;
- introduce unsupported benchmarks, guaranteed outcomes, or fabricated evidence;
- copy another product's branding, copy, layout, or protected assets.

Design Lab work may:

- create wireframes, static concepts, isolated prototypes, motion studies, and content studies;
- compare alternative information hierarchies while holding facts and capabilities constant;
- study competitor interaction patterns in original TalentLaunch language;
- define measurable hypotheses and moderated test tasks;
- be discarded without migration or backward-compatibility work.

No Design Lab artifact may be imported by production code or included in a production build.
The activities above describe the lab's operating boundary when Product Council reopens it; they do
not authorize work while the current freeze is active.

## 3. Inputs

Accepted inputs include:

- accepted `PI-*` insights from `docs/PRODUCT_INSIGHTS.md`;
- unresolved `PA-*` assumptions that need a concrete test stimulus;
- raw observations that are explicitly labelled as unvalidated;
- accessibility and usability standards;
- the TalentLaunch design system and official brand direction;
- product research and competitor patterns used as references, not authority.

An internal preference can start an exploration. It cannot approve an implementation.

## 4. Outputs

A complete Design Lab study can include:

- low- or high-fidelity wireframes;
- interactive prototypes isolated from production;
- typography, density, hierarchy, or navigation studies;
- motion and micro-interaction studies;
- desktop, tablet, and mobile behavior;
- loading, empty, error, and reduced-motion states;
- accessibility risks and keyboard-flow notes;
- an experiment protocol and measurable success criteria;
- a clear `promote`, `iterate`, `archive`, or `inconclusive` decision after testing.

Polished appearance alone is not an outcome. Every study must identify what user behavior it is
intended to improve.

## 5. Lifecycle

```text
Research or assumption
        -> DL hypothesis
        -> Disposable concepts
        -> Prototype
        -> Moderated user test
        -> PI insight
        -> Product Council decision
        -> Scoped engineering change
        -> Validation
        -> Release
```

The lifecycle may stop at any stage. Most concepts should be expected to change or be archived.

### Study statuses

| Status | Meaning |
| --- | --- |
| `Exploring` | Early research, hypotheses, wireframes, or behavior studies; not ready for user comparison |
| `Ready for Validation` | A versioned prototype and test protocol are prepared for moderated testing |
| `Validated` | Recorded user evidence supports the hypothesis and its guardrails |
| `Archived` | Rejected, superseded, inconclusive without further value, or intentionally stopped |
| `Promoted` | Product Council approved a bounded engineering scope after validated evidence |

Status describes evidence maturity, not visual polish. A high-fidelity concept can still be
`Exploring`, and a concept cannot become `Validated` through internal review alone.

## 6. Required Experiment Record

Every study uses this header:

```text
Design Lab ID:
Status:
Owner:
Related PA/PI evidence:
Baseline:
Audience:
Hypothesis:
What remains constant:
Variants:
Primary metric:
Guardrail metrics:
Accessibility risks:
Known confounds:
Test result:
Decision:
```

If no supporting `PI-*` evidence exists, the status must remain `Exploring`. It must not say
`Validated` or `Promoted`.

## 7. Promotion Gate

A concept can enter the production roadmap only when all of the following are true:

1. A validated product problem is recorded as a `PI-*` insight.
2. The root cause is supported by observation rather than visual preference alone.
3. The concept improves a named product KPI in a moderated comparison.
4. Trust, comprehension, accessibility, and task completion do not regress.
5. The affected Product Principle is identified.
6. Product Council records an explicit promotion decision.
7. Engineering receives a small, testable scope with normal review and release gates.

Security, privacy, reliability, legal, and production-incident work remains outside this promotion
path and follows the existing engineering exception policy.

## 8. Storage and Naming

- Store studies under `docs/design-lab/`.
- Use stable IDs such as `DL-1`, `DL-2`, `DL-3`, and `DL-4`.
- Keep production assets and Design Lab assets separate.
- Record the tested prototype version; never overwrite the artifact used in a completed session.
- Link resulting evidence to `docs/PRODUCT_INSIGHTS.md` rather than turning this charter into a
  second insight log.

## 9. Study Register

- `DL-1` - research complete, evidence status `Exploring`: Resume Report concept comparison in
  `docs/design-lab/DL-1_RESUME_REPORT.md`.
- `DL-2` - research complete, evidence status `Exploring`: Resume Builder concept comparison in
  `docs/design-lab/DL-2_RESUME_BUILDER.md`.
- `DL-3` - research complete, evidence status `Exploring`: Interaction language study in
  `docs/design-lab/DL-3_INTERACTION_LANGUAGE.md`.
- `DL-4` - research complete, evidence status `Exploring`: Interaction behavior and motion study in
  `docs/design-lab/DL-4_INTERACTION_BEHAVIOR_MOTION.md`.

**Freeze rule:** New-study intake, concept iteration, and prototype expansion are frozen after DL-4.
The lab reopens only when accepted PV-1 evidence identifies a design question and Product Council
records the affected principle, KPI, bounded hypothesis, and validation plan. Security, privacy,
reliability, legal, and production-incident exceptions continue through normal engineering policy,
not through Design Lab.
