# TalentLaunch Resume Intelligence, ATS, and Scoring Engine

## Phase 3 Technical and Methodology Blueprint

| Field | Value |
|---|---|
| Status | Proposed scoring architecture and product methodology |
| Last updated | July 10, 2026 |
| Product source | `RESUME_OPERATING_SYSTEM_PRODUCT_DEFINITION.md` |
| Foundation source | `RESUME_FOUNDATION_CORE_ARCHITECTURE.md` |
| Parser source | `RESUME_PARSER_DOCUMENT_INTELLIGENCE_ENGINE.md` |
| Scope | Resume intelligence, ATS interoperability, quality scoring, job matching, explanations, recommendations, benchmarks, confidence, and version trends |
| Explicit non-goal | This document contains no implementation code and does not claim to predict hiring outcomes or reproduce a proprietary ATS |

The Resume Intelligence Engine consumes an exact ready Resume Version, parser provenance, semantic annotations, and optional job/source context. It produces evidence-linked assessments that help a user improve a document. It does not rank people, infer employability, guarantee interviews, or turn absence of public data into a credibility judgment.

The central design rule is:

> A score is a compact index over disclosed observable factors, not a fact about a person's value or a prediction of an employer's decision.

## Evidence Legend

- **Research observation** means a conclusion based on public product documentation, ATS documentation, career-service guidance, standards, or published research.
- **Current product observation** means a conclusion from the TalentLaunch codebase reviewed on July 10, 2026.
- **TalentLaunch decision** means an original methodology or architecture choice for this product.
- Vendor marketing claims are treated as claims, not independent evidence of hiring outcomes.

## 1. Executive Decisions

### 1.1 Use separate score families

**TalentLaunch decision:** The system reports these independently:

1. **Resume Quality Score:** general document quality under a named assessment profile.
2. **ATS Interoperability Score:** how reliably the file/content can be extracted and understood by representative parsers.
3. **Job Match Score:** visible evidence against one exact job description or role profile.
4. **Professional Brand Consistency Score:** alignment across user-connected Resume, LinkedIn, GitHub, portfolio, and website sources.
5. **Benchmark Position:** descriptive cohort comparison with uncertainty; not part of quality score.
6. **Analysis Confidence and Coverage:** how much evidence was safely evaluated and how reliable the result is.

The Job Match, brand, benchmark, GitHub, LinkedIn, and optional AI outputs never silently enter the general Resume Quality Score. This prevents a score from changing because a user connected an optional source or because an AI provider happened to be available.

### 1.2 Core scoring is reproducible

Core numeric scores come from versioned deterministic rules and calibrated statistical models operating on accepted structured evidence. LLMs may:

- explain structured findings in clearer language;
- propose bounded rewrite or recommendation text;
- arbitrate a low-confidence semantic annotation before user review.

LLMs do not directly assign a core numeric score. The same Resume Version, context hashes, methodology, engine versions, and accepted evidence produce the same score. Historical executions preserve their exact result even if a later methodology changes.

### 1.3 Explain factors before showing totals

Every category and factor exposes:

- what was evaluated;
- factor definition and maximum contribution;
- observed value/status;
- exact source evidence;
- missing or conflicting evidence;
- confidence and coverage;
- action that would change the factor;
- mechanical score delta range;
- limitation and non-causal warning where needed.

A score without this record is invalid and cannot be published to a report.

### 1.4 Confidence does not disguise uncertainty

The score and confidence are distinct. A high-quality resume parsed with uncertain reading order may have a plausible score but low confidence; the system shows a range or withholds the total. Confidence is calibrated from parser reliability, evidence coverage, engine evaluation, model calibration, conflict, and domain support. A deterministic rule is not automatically high confidence.

### 1.5 Missing evidence is not always poor quality

The engine distinguishes:

- **absent required evidence:** a profile/methodology expects it and it affects score;
- **not applicable:** factor is excluded by the named assessment profile;
- **insufficient evidence:** system cannot score it reliably;
- **not connected:** optional external source is unavailable and does not affect Resume Quality;
- **withheld:** a conflict, unsupported domain, or low confidence prevents responsible scoring.

No category defaults to 100 simply because it did not run.

### 1.6 Career gaps, transitions, and public presence are not defects

Employment gaps, industry changes, concurrent roles, non-linear careers, unknown organizations, lack of GitHub activity, and lack of LinkedIn access are never automatic score penalties. The system can describe timeline clarity, transferable evidence, or source consistency without judging the life circumstance.

### 1.7 Benchmarks never determine the score

The Resume Quality Score is rubric-based. A user's percentile among a cohort is a separate observation. This prevents a changing user population from moving the quality standard and avoids defining quality as conformity to historically observed resumes.

## 2. Current TalentLaunch Scoring Baseline

### 2.1 Existing strengths

**Current product observation:** The current system already contains valuable foundations:

- deterministic section, content, contact, ATS, timeline, seniority, link, skill, and job checks;
- category and check weights with an overall 0-100 output;
- exact evidence snippets, fixes, FAQs, statuses, and recommendation cards;
- a distinction between rule and LLM checks;
- job-description skill priority and evidence lookup;
- boundary-aware skill matching;
- advisory/fairness/limitations text;
- calculated mechanical score-improvement estimates;
- report persistence, PDF export, exact-line apply-fix behavior, history, and version integration.

This structure can evolve into the standardized Factor/Finding/Engine Result contracts in this document.

### 2.2 Methodology problems to correct

| Current behavior | Risk | Phase 3 correction |
|---|---|---|
| Overall score normalizes over only categories that ran | Connecting LinkedIn/GitHub/JD or receiving LLM output changes denominator and comparability | Fixed named Resume Quality profile; optional score families remain separate |
| Empty category can be 0 or 100 depending on AI availability | Missing analysis appears as quality | Explicit `not_applicable`, `insufficient_evidence`, or `withheld` states |
| Pass/warning/fail maps to 1/0.5/0 for every factor | Coarse thresholds hide magnitude and uncertainty | Factor-specific rubrics and continuous/banded measurements |
| Rule checks default to high confidence | Determinism is confused with correctness | Empirical calibration by field/format/language/career profile |
| `HR Red Flags` LLM output affects score | Non-reproducible judgments can penalize users | Internal consistency/credibility is evidence-linked risk, not a broad quality score |
| `Discrimination` is a scored category | Sensitive/life-context signals can become penalties | Privacy and bias-risk guidance is advisory and outside overall score |
| Peer track inferred from a small fixed skill list | Three tracks cannot support a real benchmark | Explicit target/profile plus versioned role taxonomy and cohort data |
| Seniority sums dated role months and title patterns | Overlaps, clubs, study, and career paths can be misread | Parser timeline intervals and career-stage-specific evidence, with review/withholding |
| JD semantic score blends skill overlap and lexical recall | Label overstates semantic understanding | Hybrid requirement, taxonomy, evidence, retrieval, and semantic model with factor breakdown |
| Estimated improvement implies score points equal user outcomes | Score gaming can be mistaken for interview impact | Separate mechanical score delta from expected user value; never promise hiring effect |
| External-source absence lowers active score | Optional public presence becomes compulsory | Brand/source coverage separate; unconnected source is neutral |
| Gap/overlap checks can become red flags | Life history is treated as credibility | Neutral timeline observations; only explicit contradictions affect confidence |

### 2.3 Migration principle

Freeze the current methodology as `legacy_2026_07` and preserve historical reports. Introduce the new engine beside it, compare in shadow mode, and migrate the UI/report one score family at a time. Never rewrite old scores under new rules without labeling them as a recalculation.

## 3. Research Synthesis

### 3.1 Market tools combine different concepts under ATS score

**Research observation:** Public product documentation shows a broad range of practices. One platform describes checks spanning ATS essentials, content, job tailoring, red flags, bias, and seniority ([Enhancv checker](https://enhancv.com/resources/resume-checker/)). Rezi describes formatting/content checkpoints and job-specific keyword ranking ([Rezi checker](https://www.rezi.ai/tools/resume-checker)). Teal explicitly separates Resume Score from Match Score ([Teal Resume Analyzer](https://help.tealhq.com/en/articles/9524748-using-the-resume-analyzer)). Jobscan states that its match rate prioritizes job-related hard skills, advanced education when required, title, soft skills, and other keywords, and separately notes that ATS itself does not necessarily assign that score ([Jobscan methodology](https://support.jobscan.co/hc/en-us/articles/42869628183699-What-exactly-is-being-checked-Can-you-rate-my-resume)).

**TalentLaunch decision:** Adopt the useful separation between general analysis and job match, but publish a more explicit factor contract and keep ATS interoperability distinct from content quality.

### 3.2 Accomplishment evidence is broader than number counting

**Research observation:** Yale recommends action, project/problem, and result, quantifying when possible rather than merely listing responsibilities ([Yale impactful bullets](https://ocs.yale.edu/resources/writing-impactful-resume-bullets/)). Berkeley similarly recommends relevant accomplishments, outcomes, transferable skills, concise action language, and job-specific tailoring ([Berkeley resumes](https://www.career.berkeley.edu/prepare-for-success/resumes/)).

**TalentLaunch decision:** Impact scoring rewards clear action, ownership/scope, outcome, and contextual evidence. Quantification strengthens an outcome when truthful, but a resume is not penalized for refusing to invent metrics. Qualitative outcomes, shipped artifacts, publications, reliability improvements, approvals, adoption, and demonstrated scope can be valid evidence.

### 3.3 Career competencies need behavioral evidence

**Research observation:** NACE describes career-readiness competencies such as communication, critical thinking, leadership, professionalism, teamwork, and technology through observable sample behaviors ([NACE career readiness](https://naceweb.org/career-readiness/competencies/career-readiness-defined/)).

**TalentLaunch decision:** Soft skills and leadership are evidence annotations, not personality predictions. A skill listed without behavior remains a claim. Early-career candidates are not penalized for lacking management evidence.

### 3.4 Explanations require evidence and knowledge limits

**Research observation:** NIST's explainability principles emphasize evidence/reasons, meaningful explanations, fidelity to the process, and operating only within knowledge limits ([NIST explainability](https://www.nist.gov/news-events/news/2020/08/nist-asks-ai-explain-itself)). The AI Risk Management Framework also treats validity, reliability, transparency, explainability, privacy, and harmful-bias management as related trustworthiness concerns ([NIST AI RMF](https://www.nist.gov/itl/ai-risk-management-framework/ai-risk-management-framework-faqs)).

**TalentLaunch decision:** A score is withheld outside its supported language, profile, parser confidence, or evidence coverage. Explanations are generated from the actual factor computation, not a plausible post-hoc story.

### 3.5 Feature attribution is not causal proof or fairness

**Research observation:** SHAP provides additive feature attributions for model outputs ([Lundberg and Lee](https://arxiv.org/abs/1705.07874)), but an attribution explains model behavior, not causal hiring impact or fairness. Algorithmic-hiring research has highlighted weak disclosure and difficult validation/bias tradeoffs in employment assessment products ([Raghavan et al.](https://arxiv.org/abs/1906.09208)).

**TalentLaunch decision:** Prefer transparent factor rubrics. If a statistical model is used, expose calibrated performance and feature attribution with a non-causal warning. TalentLaunch remains candidate decision support, not an employer selection procedure.

## 4. Resume Intelligence Architecture

```mermaid
flowchart LR
    Version["Ready Resume Version"] --> Context["Assessment Context Resolver"]
    Parser["Parser Provenance and DIR Diagnostics"] --> Context
    JD["Optional Job Description"] --> Context
    Sources["Optional Profile Source Snapshots"] --> Context
    Context --> Orchestrator["Intelligence Orchestrator"]
    Registry["Methodology and Engine Registry"] --> Orchestrator
    Orchestrator --> Engines["Independent Scoring and Advisory Engines"]
    Engines --> Findings["Factors, Findings, and Evidence"]
    Findings --> Confidence["Confidence and Coverage Engine"]
    Findings --> Aggregator["Score Family Aggregators"]
    Confidence --> Aggregator
    Aggregator --> Recommendations["Recommendation Prioritizer"]
    Aggregator --> Trends["Version and Benchmark Analysis"]
    Recommendations --> Report["Resume Report Contract"]
    Trends --> Report
```

### 4.1 Platform components

| Component | Responsibility |
|---|---|
| Assessment Context Resolver | Validates exact version, parser result, target profile/JD/source snapshots, locale, and freshness |
| Methodology Registry | Immutable score-family, profile, category, factor, threshold, applicability, and weighting definitions |
| Evidence Resolver | Resolves stable item/source references and prevents engines from scoring unverified text copies |
| Intelligence Orchestrator | Builds dependency graph, reuses compatible results, runs engines, and records partial failures |
| Engine Runtime | Executes deterministic/statistical engines under versioned contracts |
| Factor/Findings Store | Immutable observed factor results, issues, evidence, limitations, and action candidates |
| Confidence Engine | Combines parser/engine calibration, evidence coverage, context quality, conflicts, and benchmark uncertainty |
| Score Aggregator | Computes separate score families from fixed methodology profiles and applicability rules |
| Recommendation Prioritizer | Deduplicates actions, evaluates urgency/value/effort/confidence/dependencies, and creates plan |
| Benchmark Engine | Produces cohort distributions and uncertainty without changing rubric score |
| Trend Engine | Compares compatible version analyses and attributes deltas |
| Explanation Renderer | Converts reason codes/factors into user, expert, PDF, and admin views; LLM wording optional |
| Evaluation/Monitoring | Golden-corpus, calibration, fairness, drift, stability, and product outcome measurement |

### 4.2 Independent engine responsibilities

| Engine | Owns | Does not own |
|---|---|---|
| ATS Engine | Parseability, extraction fidelity, reading order, encoding, structure, contact/link visibility, actual layout risks | Content quality or hiring probability |
| Content Quality Engine | Specificity, relevance, clarity, tone, redundancy, consistency | Grammar mechanics or job match |
| Structure Engine | Section organization, hierarchy, order, density, entry consistency | Parser extraction confidence |
| Readability Engine | Scanability, bullet/sentence/paragraph complexity, information density, visual/text rhythm | Penalizing language variety through one readability formula |
| Keyword Engine | Exact/alias/inflection terminology coverage under a JD/role context | General resume quality or keyword stuffing rewards |
| Semantic Match Engine | Requirement-to-evidence alignment using taxonomy, retrieval, embeddings, and reranking | Candidate ability beyond visible evidence |
| Career Progression Engine | Chronology clarity, explicit scope growth, transitions, transferable evidence, positioning | Penalizing gaps, industry changes, or short tenure |
| Leadership Engine | Behavior-linked ownership, influence, mentoring, coordination, and project leadership | Personality or management potential inference |
| Impact Engine | Action, scope, outcome, metric/context, beneficiary, and evidence coverage | Requiring a number in every bullet |
| Project Quality Engine | Project scope, role, implementation depth, outcomes, links, communication, and later GitHub evidence | Rewarding technology-list length |
| Skill Evidence Engine | Claim/evidence strength, depth, recency, context, balance, taxonomy links | Treating every listed skill as verified |
| Professional Branding Engine | Cross-source identity, role/date, skills, project, link, and positioning consistency | Requiring optional public sources |
| Credibility/Consistency Engine | Internal contradictions, unresolved parser conflicts, impossible dates, source mismatches | Fraud detection, prestige judgment, or gap suspicion |
| Completeness Engine | Profile-specific required/optional sections and evidence coverage | Requiring every possible resume section |
| Writing Quality Engine | Grammar, spelling, punctuation, tense, parallelism, repeated phrasing, weak agency | Treating passive voice or non-US English as automatically wrong |
| Benchmark Engine | Cohort definition, distributions, percentiles/bands, sample/freshness/uncertainty | Quality score contribution |
| Confidence Engine | Reliability, coverage, uncertainty, support boundaries, withholding | Quality itself |

### 4.3 Dependency and double-counting rules

- Each numeric factor has one owning category.
- Another engine may reference the same evidence but cannot contribute the same factor again.
- Leadership evidence contributes through Impact or Career Narrative according to the methodology; it is also shown as an advisory view but not added twice.
- Grammar belongs to Writing Quality; clarity belongs to Content Quality.
- Parser confidence changes score confidence/withholding, not content score.
- Missing job keywords affect Job Match only.
- External source consistency affects Brand Consistency only, except a confirmed contradiction can lower confidence in a related analysis.
- Benchmark position never affects a rubric score.

## 5. Common Intelligence Contracts

### 5.1 Engine Result

Every engine returns an immutable result with:

- engine ID, version, methodology version, and execution ID;
- exact resume version/document/content hash;
- context type/ID/hash and assessment profile;
- applicability state and reason;
- factor results and findings;
- optional category score and earned/possible points;
- calibrated confidence and score interval;
- evidence coverage and unsupported regions;
- data/model/taxonomy/parser versions;
- limitations and knowledge-boundary flags;
- execution status, timing, and safe error code.

### 5.2 Factor Result

| Field | Purpose |
|---|---|
| `factorId`, `definitionVersion` | Stable published factor identity |
| `categoryId`, `ownerEngineId` | Prevents double counting |
| `applicability` | scored, not_applicable, insufficient_evidence, withheld |
| `rawObservation` | Count, ratio, band, category, or bounded structured value |
| `earnedPoints`, `maxPoints` | Transparent category contribution |
| `status` | strength, pass, watch, issue, critical, informational |
| `confidence`, `interval` | Calibrated reliability/score uncertainty |
| `evidenceRefs` | Exact canonical items/source spans |
| `missingEvidence` | What was needed but not visible |
| `reasonCodes` | Deterministic explanation source |
| `actionCandidateIds` | Potential improvements |
| `limitations` | Factor-specific caveats |

### 5.3 Finding

A Finding is user-facing evidence, not necessarily a score penalty. It includes title, plain-language observation, severity, scope, evidence, why it matters, missing/conflicting evidence, confidence, actionability, source engine/factor, and resolution status. Findings can be strengths, issues, risks, ambiguities, or contextual observations.

### 5.4 Methodology manifest

Every assessment records:

- score-family methodology and assessment profile IDs/versions;
- category and factor weights;
- applicability and redistribution rules;
- thresholds and calibration artifacts;
- parser/canonical schema/taxonomy/model versions;
- context/source hashes and freshness;
- benchmark snapshot, when used;
- engines completed/failed/reused;
- score-withholding/partial-result decisions.

## 6. Score Families and Applicability

| Score family | Required input | Output | Included in Resume Quality? |
|---|---|---|---|
| Resume Quality | Ready canonical version, parser diagnostics, assessment profile | 0-100 or withheld, category breakdown, interval | This is the core score |
| ATS Interoperability | Source file/DIR/parser diagnostics | 0-100 or withheld, formatting/parse findings | Category within core and standalone detail |
| Job Match | Resume version plus valid JD/role profile | 0-100 or withheld, requirement/evidence matrix | No |
| Brand Consistency | Resume plus at least two approved source snapshots | 0-100 or not available, conflicts/coverage | No |
| Benchmark | Compatible score plus eligible cohort snapshot | percentile/band with confidence interval | No |
| Analysis Confidence | Parser, engine, context, calibration, coverage | probability/band and interval/withholding | No; accompanies every score |

### 6.1 Applicability states

- `scored`: sufficient supported evidence exists.
- `not_applicable`: the named profile excludes the factor by design.
- `insufficient_evidence`: the resume lacks enough evidence to distinguish quality from absence/error.
- `not_connected`: optional source unavailable; neutral.
- `partial`: some factors scored, but category coverage is incomplete.
- `withheld`: presenting a number would be misleading.

The UI never converts these states to zero or 100.

## 7. Overall Resume Quality Score

### 7.1 Default assessment profile

Phase 0 identifies early-career technical candidates in India as the initial product wedge. The default profile is therefore explicit: `early_career_technical_v1`.

| Category | Weight | Rationale |
|---|---:|---|
| ATS Interoperability | 15 | The resume must remain extractable and navigable |
| Structure and Completeness | 10 | Evidence must be organized and findable |
| Content and Writing | 15 | Claims must be clear, concise, specific, and consistent |
| Impact and Evidence | 20 | Responsibilities should show contribution, outcome, or credible scope |
| Skill Evidence and Technical Depth | 15 | Listed capabilities should be supported and coherent |
| Project Quality | 15 | Projects are an important early-career evidence channel |
| Career Narrative and Progression Evidence | 5 | Learning, internships, responsibility, and direction should be legible without penalizing limited tenure |
| Professional Basics | 5 | Name/contact/role positioning and safe links must be usable |
| Total | 100 | Fixed for this methodology profile |

An experienced-general profile is a different named methodology: Project Quality becomes an optional standalone category, while its 15 points move by published rule to Impact (+7), Career Narrative (+5), and Skill Evidence (+3). Scores are comparable only within the same profile and methodology version.

### 7.2 Aggregation

Each category defines factor rubrics totaling 100 category points. The overall score is the weighted sum of category scores under the fixed profile. Factors expected by the profile but absent earn according to their published rubric. Factors that are structurally not applicable are removed only by selecting a different named profile, never by runtime denominator normalization.

No LLM availability, source connection, benchmark, or JD changes these weights.

### 7.3 Confidence and interval

The score is displayed with:

- score estimate;
- calibrated confidence band and numeric coverage;
- plausible score interval from unresolved factor/parse alternatives;
- methodology/profile label;
- generated time and data freshness;
- provisional/withheld state.

The score itself is not multiplied by confidence because that makes a good but uncertain document appear low quality. Uncertainty is shown separately.

### 7.4 Withholding rules

Withhold the overall score when any applies:

- Resume Version is not ready or canonical schema invalid;
- critical reading order/contact/section provenance is below the approved parser threshold;
- less than 70% of profile weight is evaluable;
- document language/layout/profile is outside validated methodology support;
- unresolved source contradictions materially affect multiple categories;
- required engine execution is incomplete after fallback;
- input is not meaningfully a resume or is too sparse to apply the profile.

Category findings may still be shown. A provisional score is permitted between 70% and 90% evidence coverage when no blocking conflict exists.

### 7.5 Limitations

The score measures observable resume presentation/evidence under one methodology. It does not measure intelligence, work ethic, future performance, cultural fit, personality, socioeconomic opportunity, truth beyond available evidence, or interview probability. It cannot reproduce every recruiter or ATS.

## 8. ATS Interoperability Score

### 8.1 Definition

The ATS Interoperability Score estimates whether the source document can be safely converted into accurate searchable structure by representative parsers. It is not a content score and not the score an employer's ATS assigns.

| Dimension | Weight | Evaluates |
|---|---:|---|
| Extraction fidelity | 30 | Text/token coverage, character health, missing/duplicate content, OCR reliability |
| Reading order | 20 | Correct section/entry/bullet ordering across columns, sidebars, pages, and tables |
| Structural recognition | 15 | Heading/section/entry/list/date relationships and source mapping |
| Contact accessibility | 10 | Name, email, phone, and important links extract as searchable text/targets |
| Text/font/encoding safety | 10 | Selectable text, embedded/extractable glyphs, sensible encoding, font-size legibility diagnostics |
| Layout interoperability | 10 | Actual parse effect of columns, tables, text boxes, graphics, icons, headers/footers |
| File/link integrity | 5 | Supported type, safe file, valid hyperlink targets, consistent dates/links |
| Total | 100 | |

### 8.2 Presence is not failure

A table, icon, graphic, two-column layout, header, or unusual font is not penalized merely for existing. It affects score only when measured extraction, reading order, accessibility, or cross-parser evaluation shows risk. This avoids repeating simplistic ATS myths and lets TalentLaunch templates improve without gaming a checklist.

### 8.3 Formatting versus content

ATS findings are labeled `format/extraction`. Missing qualifications, weak bullets, job keywords, and impact are content or match findings. A missing standard heading can have both aspects: Structure evaluates findability; ATS evaluates whether the parser actually recognized it. The same penalty is owned once.

### 8.4 Interoperability profiles

The engine reports:

- TalentLaunch parser fidelity;
- safe-export round-trip fidelity for TalentLaunch-generated PDF/DOCX;
- optional representative parser matrix from legally testable systems or documented adapters;
- confidence and known unsupported formats/languages.

It never says `all ATS will parse this`. Official ATS documentation itself shows format/capability variation; Greenhouse and Lever, for example, publish different supported inputs and parser constraints.

## 9. Structure, Completeness, Readability, and Writing

### 9.1 Structure and Completeness

Profile-specific factors include:

- usable identity/contact block;
- summary/objective when useful for the profile/transition;
- skills or evidence discoverability;
- experience, projects, education, and credentials expected by the profile;
- consistent entry hierarchy and dates;
- section ordering for scanability;
- appropriate information density;
- no unexplained orphan blocks/custom sections.

Completeness does not mean having every section. A senior engineer does not need an Interests section; a student may rely on Projects instead of paid Experience. Missing expected evidence scores lower; a truly non-applicable section is neutral through the named profile.

### 9.2 Content Quality rubric

| Dimension | Category share | Interpretation |
|---|---:|---|
| Clarity and directness | 20 | Reader can identify action, object, context, and meaning |
| Specificity and relevance | 20 | Claims name real work, systems, audiences, constraints, or domain context |
| Concision and density | 15 | Information is compact without becoming fragmentary or unreadable |
| Professional tone and agency | 10 | Factual, grounded, appropriately active language |
| Repetition and redundancy | 10 | Avoids duplicated bullets, phrases, and low-information filler |
| Internal consistency | 10 | Tense, terminology, titles, dates, and formatting are coherent |
| Writing mechanics | 15 | Grammar, spelling, punctuation, parallelism, and sentence completeness |
| Total | 100 | |

### 9.3 Readability principles

Readability combines sentence/bullet length, clause complexity, scanability, section density, repetition, and semantic completeness. A generic grade-level formula cannot understand technical terms, names, or concise resume fragments and therefore cannot determine the score alone.

Thresholds adapt to section and locale. A Summary paragraph and an Experience bullet have different useful forms. Long bullets are findings when they contain multiple actions/outcomes or impede scanning, not because they exceed one universal word count.

### 9.4 Grammar, passive voice, and language variety

- High-confidence spelling/grammar errors affect Writing Quality with exact evidence.
- Domain names, Indian English, international English, names, and technology terms require allowlists/context.
- Passive construction is not automatically weak; flag only when agency or result becomes unclear.
- First person may be appropriate in a LinkedIn About section but usually not in resume bullets; source context matters.
- Buzzwords affect score only when they replace specific evidence, not because a banned-word list found one term.
- AI suggestions must preserve meaning and cannot invent metrics.

## 10. Impact and Evidence Score

### 10.1 Purpose

The Impact Engine measures how clearly the resume shows contribution, scope, outcome, and supporting evidence. It differentiates responsibilities from accomplishments without assuming every role provides business metrics.

### 10.2 Achievement frame

The engine consumes the Phase 2 semantic frame:

`action -> object/problem -> method/skill -> ownership/scope -> outcome -> measure/context -> beneficiary`

Missing slots remain missing. A responsibility can be valuable but earns less impact evidence than a supported outcome. A number earns no credit merely for existing if it is a date, version, port, team label, or metric detached from the result.

### 10.3 Category rubric

| Dimension | Weight | Strong evidence |
|---|---:|---|
| Outcome evidence | 30 | Shipped result, improvement, adoption, learning result, reliability/quality change, publication, award, or solved problem |
| Ownership and scope | 20 | Candidate contribution, system/audience/team/process scale, constraints, or responsibility boundary |
| Measurement and context | 20 | Truthful metric, baseline, frequency, size, comparison, or credible qualitative context |
| Technical/business specificity | 15 | Concrete system, method, technology, domain, user, or organizational effect |
| Coverage | 15 | Strong evidence is distributed across the most relevant/recent experiences or projects |
| Total | 100 | |

### 10.4 Responsibility versus accomplishment

| Statement type | Treatment |
|---|---|
| Bare duty: `Responsible for dashboards` | Responsibility; limited action/scope/outcome evidence |
| Specific action: `Built a dashboard for support analysts` | Action/object/context evidence |
| Outcome: `Built a dashboard that reduced triage time` | Action plus result evidence |
| Quantified outcome: `...reduced median triage time by 35%` | Strong result plus measure when source is credible |
| Qualitative outcome: `...adopted as the team's weekly incident review` | Strong adoption/scope evidence without forced number |
| Placeholder: `[X%]` | Unresolved drafting prompt; never counted as achieved impact |

### 10.5 Aggregation and anti-gaming

- Score meaningful bullets/entries, not all lines equally.
- Report distribution: strong, partial, responsibility-only, and unscorable bullets.
- Cap repeated evidence so adding many weak metrics cannot overwhelm quality.
- Do not reward implausible precision or unsupported claims.
- Do not require confidential numbers; a safe scale/context alternative is valid.
- User-confirmed corrections affect a new draft/version, not the immutable analysis input.

## 11. Career Progression Evidence

### 11.1 What is scored

The category is deliberately **Career Narrative and Progression Evidence**, not career worth or stability.

| Dimension | Weight | Meaning |
|---|---:|---|
| Timeline clarity | 30 | Roles/education/projects and partial dates are understandable and correctly attached |
| Scope/learning progression | 25 | Explicit growth in responsibility, complexity, independence, or skill application |
| Target/current positioning | 20 | Headline/summary/recent evidence makes current direction legible |
| Transferable evidence | 15 | Transitions show how prior work supports the new direction |
| Narrative coherence | 10 | Section order and descriptions help a reader connect the trajectory |
| Total | 100 | |

### 11.2 Promotions and increasing responsibility

Explicit title progression, expanded scope, mentoring, project ownership, or increasing complexity can strengthen the category. The engine does not infer promotion solely from a more senior-sounding title. It cites the roles and dates that support the observation.

### 11.3 Industry consistency and career changes

Industry consistency is descriptive, not inherently positive. A transition may show valuable domain breadth or a deliberate career change. The engine can recommend making transferable skills and rationale visible; it does not penalize switching industries.

### 11.4 Stability and employment gaps

Tenure and gaps are timeline facts only. They do not contribute negative points. A gap can trigger an optional presentation suggestion only when chronology is confusing, never a demand for personal explanation. Concurrent employment, study, caregiving, volunteering, freelance work, and breaks are not credibility defects.

### 11.5 Career-stage applicability

For students/early-career users, progression can be demonstrated by coursework, projects, internships, open-source work, leadership activities, certifications, and increasing scope. For a resume with fewer than two timeline/evidence items, the category is `insufficient_evidence`, not zero. The overall may become provisional or use a published profile designed for first-time applicants.

## 12. Skill Intelligence and Technical Depth

### 12.1 Skill evidence states

| State | Meaning |
|---|---|
| Listed | Appears in Skills or another list; user claim |
| Contextualized | Appears in a role/project/education statement |
| Demonstrated | Linked to a concrete action, artifact, or outcome |
| Externally supported | Separate approved source such as GitHub supports part of the claim |
| User confirmed | User explicitly verified the concept/mapping |
| Stale/uncertain | Evidence is old, ambiguous, or lacks date/context |
| Contradicted | Approved sources contain a direct unresolved mismatch; requires review |

No state is labeled `verified expertise` without an appropriate verification source.

### 12.2 Category rubric

| Dimension | Weight | Evaluation |
|---|---:|---|
| Evidence coverage | 30 | Important listed skills have contextual/demonstrated evidence |
| Contextual depth | 25 | Skills connect to tasks, systems, constraints, and outcomes rather than name-only mentions |
| Role/profile relevance | 20 | Evidence aligns with the explicit assessment profile; job-specific requirements remain in Job Match |
| Coherence and balance | 15 | Skill set has understandable core/adjacent capabilities without incoherent keyword sprawl |
| Recency/freshness | 10 | Dated evidence is current where recency is meaningful; evergreen skills are treated appropriately |
| Total | 100 | |

### 12.3 Hard, soft, emerging, and domain skills

- Hard skills use the versioned taxonomy/alias/evidence model from Phase 2.
- Soft skills require behavioral evidence; a list-only mention is weak evidence, not a false claim.
- Emerging skills may be unresolved upstream taxonomy concepts but remain valid TalentLaunch overlay candidates.
- Tool diversity is descriptive. More tools do not automatically increase score; depth and coherent application matter more.
- Technical depth uses architecture, constraints, scale, testing, deployment, tradeoffs, or domain specificity. It does not equate seniority with a long tool list.

### 12.4 Unsupported claims

The user-facing term is `not yet supported by visible resume evidence`, not `fake` or `unverified`. A recommendation asks the user to add a truthful project/experience example, remove an irrelevant claim, or leave it as a concise skill when detailed proof cannot fit.

### 12.5 External evidence

GitHub can add support to project/technology evidence, but inactivity, private work, language percentages, forks, or missing public repositories cannot invalidate a skill. LinkedIn endorsements are not treated as proof. External evidence changes Brand/Skill evidence views only under an exact source snapshot and confidence policy.

## 13. Project Quality Evaluation

### 13.1 Resume-only rubric

| Dimension | Weight | Evaluation |
|---|---:|---|
| Problem and scope | 15 | What was built/solved, for whom, and within what boundary |
| Role and ownership | 15 | Candidate's contribution versus team/project context |
| Implementation depth | 20 | Architecture, methods, components, constraints, or meaningful technical decisions |
| Quality evidence | 15 | Testing, reliability, accessibility, security, performance, deployment, or maintenance evidence when relevant |
| Outcome and learning | 15 | Users, adoption, result, research finding, demo, or defensible learning outcome |
| Evidence links | 10 | Safe repository/demo/publication/documentation links when available |
| Communication | 10 | Clear project title, concise explanation, technology-to-purpose relation |
| Total | 100 | |

### 13.2 Applicability

The default early-career technical profile expects project evidence. The experienced-general profile evaluates projects separately unless the target role/profile expects a portfolio. Absence under the wrong profile is not dynamically excused; the user/profile selection determines applicability transparently.

### 13.3 GitHub-ready extension

Later GitHub Intelligence can supply separate factors:

- repository ownership/fork status caveat;
- README/documentation quality;
- code structure and test/deployment signals;
- technology/language evidence;
- release/maintenance/activity freshness;
- linked demo and issue/release metadata.

These factors use the exact repository snapshot and never overwrite resume-only score history. GitHub star/follower counts are not general project quality.

## 14. Leadership Engine

Leadership is an evidence view with stage-aware applicability. Signals include explicit project initiation, decision ownership, mentoring, coordination, stakeholder influence, resource/budget/process responsibility, and team outcomes. NACE's behavioral framing supports evaluating observable behavior rather than title alone.

Rules:

- no management evidence is expected from every early-career user;
- `lead`, `manager`, or club title alone is not sufficient;
- individual technical leadership can be valid without direct reports;
- leadership factor points are owned by Impact or Career Narrative, never double-counted;
- absence produces no global red flag unless a selected senior/leadership profile explicitly expects it.

## 15. Credibility and Consistency Engine

### 15.1 Purpose

This engine identifies evidence conflicts that make an assessment unreliable. It does not decide whether a person is honest.

It checks:

- internally impossible or reversed dates;
- same canonical item with conflicting values;
- parser-visible/hidden text conflicts;
- inconsistent titles/dates across user-approved source snapshots;
- metrics/placeholders that look unresolved;
- claims whose supporting line was removed in a later edit;
- source freshness and identity ambiguity.

### 15.2 Output

Outputs are findings, ambiguity state, and confidence effects. A direct unresolved contradiction can make one factor/category provisional or withhold a related score. It does not subtract generic `credibility points` from the person.

### 15.3 Forbidden inferences

No negative credibility inference comes from a gap, unknown company/college, private GitHub, no LinkedIn, career change, short tenure, lack of metrics, photo, name, location, or stylistic difference.

## 16. Professional Branding and Cross-Source Consistency

### 16.1 Separate score family

Brand Consistency is available only when at least two approved sources exist. `Source coverage: 2 of 4` is reported separately from score. A missing/unconnected source is neutral.

| Dimension | Weight | Examples |
|---|---:|---|
| Identity and positioning | 20 | Name/preferred identity, headline/target direction, safe contact/link alignment |
| Role and date consistency | 30 | Experience titles, organizations, dates, current status |
| Skill positioning | 20 | Core skills and role narrative align without demanding identical lists |
| Project/public proof consistency | 20 | Resume projects link to appropriate repository/portfolio/source evidence |
| Freshness and link health | 10 | Source snapshot dates, stale positioning, safe reachable links |
| Total | 100 | |

### 16.2 Source behavior

- Resume is compared with exact LinkedIn user export/manual data, read-only GitHub snapshot, portfolio, and website snapshot.
- LinkedIn scraping remains prohibited.
- A tailored resume may intentionally differ from a general LinkedIn profile; this is contextual, not always inconsistency.
- Different title wording can be equivalent; taxonomy/semantic matching plus exact values are shown.
- The system recommends alignment or explanation, not blind copying from one source.

## 17. Explainability Framework

### 17.1 Four explanation layers

1. **Global methodology:** score family, profile, categories, factor definitions, weights, thresholds, limitations.
2. **Assessment explanation:** exact inputs/context, engines completed, coverage/confidence, category contributions.
3. **Finding explanation:** observed evidence, rule/model output, missing/conflicting evidence, why it matters.
4. **Counterfactual/action explanation:** truthful change that would alter the factor and its mechanical score range.

### 17.2 Explanation card contract

Every scored factor answers:

- **Evaluated:** exact property and applicability rule.
- **Result:** observed value/status/points.
- **Because:** reason code and disclosed rubric.
- **Evidence:** exact canonical/source references.
- **Missing:** expected evidence not visible.
- **Confidence:** calibrated reliability and limitations.
- **Improve:** specific action, with no invented facts.
- **Score effect:** deterministic range if resolved as described.
- **User effect:** plausible benefit stated qualitatively, never promised interview change.

### 17.3 Explanation fidelity

Rule explanations are generated directly from factor inputs and branches. Statistical model explanations use validated feature attribution or examples, but attribution is not presented as causal. LLM wording receives the structured explanation and cannot introduce a new reason, evidence item, or score effect.

### 17.4 Knowledge limits

The report explicitly says when it cannot evaluate:

- unsupported language/layout/profile;
- low parser confidence;
- insufficient career/project evidence;
- vague or incomplete JD;
- unavailable/old source snapshot;
- model outside calibration distribution;
- benchmark cohort too small or biased.

## 18. Recommendation Prioritization

### 18.1 Recommendation object

| Field | Purpose |
|---|---|
| `recommendationId`, version | Stable action identity |
| finding/factor dependencies | Evidence and score lineage |
| severity | Critical, high, medium, low |
| action | Specific user step |
| evidence target | Exact section/item/source location |
| expected mechanical delta | Score range if factor is truthfully resolved |
| expected user value | Qualitative ATS/readability/relevance/evidence value |
| confidence | Applicability and impact confidence |
| effort/time | Under 5 min, 5-20 min, 20-60 min, multi-session |
| difficulty | Simple edit, evidence gathering, restructuring, new work/project |
| prerequisites | Actions that must happen first |
| truth/privacy constraints | Facts not to invent or disclose |
| resolution test | How rerun determines completion |

### 18.2 Severity definitions

- **Critical:** unreadable/unsafe file, missing/invalid primary contact, major reading-order loss, blocking schema/source conflict, or a truly required job qualification misrepresented.
- **High:** major evidence/clarity gap affecting several factors or an explicit required job dimension.
- **Medium:** meaningful improvement to clarity, impact, evidence, organization, or relevance.
- **Low:** polish, optional enhancement, or low-impact consistency.

Severity is not computed solely from score points.

### 18.3 Priority model

Priority considers:

- severity and affected user goal;
- expected user value;
- mechanical score opportunity;
- confidence/applicability;
- effort and time;
- dependency/unblocking value;
- number of factors improved;
- risk of fabrication/privacy harm.

The prioritizer groups overlapping findings into one action. For example, one bullet rewrite may address weak agency, missing scope, and absent outcome; it should not appear as three competing tasks or triple-count expected points.

### 18.4 Score delta versus outcome

`Estimated +3 to +5 Resume Quality points` is a mechanical counterfactual under the methodology. It is not `3 to 5% more likely to get an interview`. The latter requires causal product research and is not claimed.

### 18.5 Actionability rules

- Quote the exact target item.
- Prefer one concrete change over generic advice.
- Offer deterministic local fixes only when meaning is preserved.
- AI rewrites show before/after and source constraints.
- If evidence is missing, ask for the real fact or recommend removal; never fill a metric placeholder automatically.
- Re-run only affected engines after an edit, then publish a new version when the user chooses.

## 19. Benchmark Engine

### 19.1 Two kinds of comparison

| Type | Source | Use |
|---|---|---|
| Rubric benchmark | Published TalentLaunch methodology/profile | Stable quality standard and score |
| Population benchmark | Consented/de-identified compatible analyses in a versioned time window | Descriptive percentile/band and common evidence patterns |

The population benchmark never changes the Resume Quality Score.

### 19.2 Cohort definition

A cohort manifest includes:

- target role/occupation taxonomy version;
- career-stage definition based on user-confirmed/profile evidence;
- industry/domain where relevant;
- locale/language;
- assessment profile and methodology version;
- source/consent policy;
- data window and freshness;
- sample count, effective sample size, and missingness;
- inclusion/exclusion rules and known selection bias.

### 19.3 Minimum evidence and uncertainty

- At least 100 eligible independent resumes for a precise percentile.
- With 30-99, show a broad comparison band and low confidence, not precise rank.
- Below 30, withhold population comparison and use the rubric only.
- Show bootstrap or appropriate 95% uncertainty intervals for percentile/band.
- Suppress slices that risk re-identification.
- Never create demographic superiority rankings.

These are initial governance thresholds and may become stricter after privacy/statistical review.

### 19.4 Selection bias

TalentLaunch users are not the labor market. Uploaded resumes are not all applicants, and score-improving users are not a random cohort. The report names the population accurately, such as `TalentLaunch early-career web-development resumes analyzed with methodology X`, not `all candidates`.

### 19.5 Replacing the current peer benchmark

The current three-track reference list becomes a transparent role-profile advisory, not a peer percentile. Real benchmarking requires eligible cohort snapshots. O*NET/ESCO can inform role/task/skill definitions but do not provide resume-quality distributions.

## 20. Job Description Matching

### 20.1 Separate context-specific score

The Job Match Score measures visible evidence against one exact JD snapshot. It does not alter general Resume Quality, predict selection, or say the user possesses a missing skill.

### 20.2 JD intelligence pipeline

1. Extract role, responsibilities, required/preferred/optional qualifications, skills, education/credentials, location/work mode, and experience scope.
2. Normalize concepts through skill/occupation taxonomies while preserving exact wording.
3. Assign requirement priority/confidence from explicit language and document structure.
4. Retrieve candidate resume evidence by canonical entity/graph relation, lexical match, aliases, and embeddings.
5. Rerank evidence using section, action/context, recency, depth, and source confidence.
6. Identify missing, weak, transferable, and contradictory evidence.
7. Compute factor scores and requirement matrix.
8. Generate truthful tailoring actions linked to exact resume items.

Hybrid lexical, knowledge-graph, and semantic components are preferable to one cosine score. Recent research systems likewise explore factor-wise explanations with retrieval, knowledge graphs, and semantic components ([JobMatchAI](https://aclanthology.org/2026.acl-demo.52/)); TalentLaunch still requires its own benchmark and fairness review.

### 20.3 Job Match rubric

| Dimension | Weight | Evaluation |
|---|---:|---|
| Required skill evidence | 30 | Explicit required skills mapped to demonstrated/contextual/listed evidence with strength |
| Responsibility/task alignment | 25 | Resume actions/outcomes align with key role responsibilities |
| Experience scope alignment | 15 | Relevant scope, complexity, domain, and duration where meaningfully required |
| Domain/context alignment | 10 | Product/industry/problem context and transferable evidence |
| Terminology and keyword coverage | 10 | Accurate employer language, aliases, titles, and search terms without density gaming |
| Transferable skill evidence | 5 | Adjacent experience that plausibly covers a requirement |
| Education/credential evidence | 5 | Only when explicitly required; otherwise these points move to responsibilities by published rule |
| Total | 100 | |

### 20.4 Mandatory requirements

Explicit must-have requirements are shown separately as `supported`, `partially supported`, `not visible`, or `conflicting`. A high aggregate cannot hide a missing must-have. Conversely, `not visible` means the resume does not show it, not that the user lacks it.

### 20.5 Semantic similarity

Embeddings can retrieve semantically related evidence, but do not earn points until a factor-specific reranker/validator confirms the relation. Sentence-embedding research such as Sentence-BERT supports efficient semantic retrieval ([Sentence-BERT](https://arxiv.org/abs/1908.10084)), but generic semantic closeness is not equivalent to qualification match.

### 20.6 Experience and education

- Do not estimate experience from earliest-to-latest year span alone.
- Use parser intervals, overlap-aware relevant duration, and evidence type.
- Project/education evidence can strengthen alignment but is not mislabeled as paid employment.
- Education is evaluated only when explicitly relevant; no institution prestige score.
- Degree equivalence or legal eligibility requires human/user context and may be withheld.

### 20.7 Match withholding

Withhold total when the JD is too short/ambiguous, requirement extraction confidence is low, core resume evidence is unresolved, language/domain unsupported, or fewer than the published minimum weighted requirements are evaluable. Show extracted requirements for correction.

### 20.8 Tailoring bridge

Each gap creates a source-linked action:

- surface existing evidence from another section;
- clarify a truthful transferable example;
- align terminology where meaning is equivalent;
- add a real project/credential/skill only if the user has it;
- omit irrelevant content to create space;
- mark a genuine gap rather than fabricate.

The Tailoring Engine consumes proposals; the scoring engine never edits a ready version.

## 21. Trend and Version Analysis

### 21.1 Comparison modes

1. **As generated:** each historical report uses its original methodology and is not directly compared when incompatible.
2. **Normalized:** selected historical versions are re-analyzed with one current methodology/profile to create a comparable trend series.

The UI labels recalculated values and retains original history.

### 21.2 Delta attribution

Version comparison reports:

- overall and category delta;
- factor-level points gained/lost;
- new/removed/changed sections, entries, bullets, skills, projects, and links;
- evidence strengthened/weakened;
- parsing/source-confidence change versus content change;
- recommendation resolution/regression;
- application/JD context differences.

### 21.3 Comparability rules

- Same score family, methodology/profile, parser compatibility, and context required.
- Job Match scores for different JDs are not a progress line.
- Brand scores with different source coverage are not directly compared without adjustment.
- A lower score can be an intentional, beneficial tailoring tradeoff; the report explains the factor change rather than calling every decrease failure.
- Benchmark percentiles may change because the cohort changed; rubric progress remains separate.

### 21.4 Long-term progress

Show verified additions and evidence growth: new skills with context, stronger project outcomes, clearer timeline, recommendations resolved, applications linked, and source freshness. Avoid streaks or gamification that pressures users to inflate claims.

