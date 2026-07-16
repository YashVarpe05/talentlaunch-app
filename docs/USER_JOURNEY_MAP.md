# TalentLaunch User Journey Map

**Status:** Validation map
**Primary user:** Student, recent graduate, or early-career candidate
**Outcome:** Prepare and submit the strongest honest application supported by available evidence

This map describes one candidate journey, not separate products. Emotions and future stages are
hypotheses until observed in PV-1 or beta.

```text
Discover -> Sign up -> Establish Resume -> Understand -> Improve -> Target a job
         -> Compare evidence -> Review changes -> Become application-ready -> Apply
         -> Prepare for interview -> Track outcome
```

| Stage | User goal | Primary action | TalentLaunch response | Intended feeling | User question | Success signal | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Landing / waitlist | Decide whether this is relevant | Understand the promise | Explain evidence-backed career preparation without guarantees | Recognition | "Is this for someone like me?" | Starts signup or joins waitlist | Existing external surface |
| Signup | Enter safely | Authenticate | Create the product identity and explain privacy | Safety | "What data will you store?" | Reaches authenticated workspace | Implemented |
| Onboarding | Know where to begin | Choose or upload a Resume | Make Resume the first useful step; keep LinkedIn/GitHub optional | Direction | "What should I do first?" | Starts Resume upload | Implemented |
| Resume upload | Establish the main record | Upload PDF or DOCX | Validate, parse, version, and preserve the original privately | Confidence | "Will this replace or expose my file?" | Base Resume created | Implemented |
| Analysis | Wait without uncertainty | Observe progress | Show truthful parsing and scoring stages | Curiosity | "What is being checked?" | Processing completes without abandonment | Implemented |
| Resume report | Understand quality and risk | Review the top issue and evidence | Explain score, evidence, impact, and one next action | Clarity | "What matters most?" | Correctly explains the top issue | Implemented |
| Builder handoff | Improve the exact issue | Open the focused Resume section | Carry report context into the only editing workspace | Control | "Where should I change it?" | Reaches the correct section | Implemented |
| AI review | Decide whether a change is truthful | Preview, accept, edit, reject, or skip | Show before/after, why, evidence, confidence, and measured outcome | Trust | "Why did AI suggest this?" | Makes an informed decision | Implemented |
| Job intake | Prepare for a real role | Add and confirm the job description | Extract role and requirements for correction | Focus | "Did the system understand the job?" | Confirms the job interpretation | Implemented |
| Evidence match | Understand fit | Inspect strong, weak, hidden, and missing proof | Map each requirement to visible and connected evidence | Realism | "Can I prove this requirement?" | Explains one match and one gap | Implemented |
| Tailoring plan | Choose the best use of time | Review ranked recommendations | Separate current fit, potential fit, effort, and blockers | Optimism | "Which change helps most?" | Opens the highest-value safe change | Implemented |
| Application Resume | Create the job-specific artifact | Review changes in Builder | Preserve Base Resume and update only the linked application draft | Confidence | "Which Resume is changing?" | Correctly distinguishes both artifacts | Implemented through JT-4 |
| Application ready | Know whether submission is safe | Resolve the first failed readiness check | Compose current artifact, export integrity, job evidence, and required details | Readiness | "Can I submit this now?" | All required checks pass | Validation hypothesis |
| Apply and follow up | Execute and retain history | Record submission and next date | Preserve exact Resume artifact and application timeline | Momentum | "What happens next?" | Submission and follow-up recorded | Partially implemented |
| Interview preparation | Prepare for the next stage | Practice against the application evidence | Provide grounded preparation only after a promotion decision | Preparedness | "What will they ask me?" | Validated practice outcome | Hidden/admin-only hypothesis |
| Offer / outcome | Learn and decide | Record result | Close the application timeline without implying causation | Achievement or learning | "What did I learn from this process?" | Outcome recorded and next action clear | Partially implemented |

## Experience rules

- The candidate should always know which artifact is being viewed or changed.
- Waiting states explain real work rather than simulate progress.
- Scores support a decision; they are not the product outcome.
- Evidence and uncertainty remain visible before the candidate accepts a recommendation.
- Each stage exposes one primary next action.
- A later stage is not promoted because code exists; it must pass its product and launch gate.

## Validation use

For every PV-1 observation, record:

1. Journey stage.
2. Expected user action.
3. Observed action.
4. Intended versus observed emotion.
5. Question the participant asked or appeared to answer incorrectly.
6. Completion, time, trust, and next-action result.

Update this map only from accepted evidence or a locked product decision. Do not redesign a stage
solely because its intended emotion was not achieved in an internal review.
