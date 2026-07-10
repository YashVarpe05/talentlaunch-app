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
| Resume Structure Engine | Section organization, hierarchy, order, density, entry consistency | Parser extraction confidence |
| Readability Engine | Scanability, bullet/sentence/paragraph complexity, information density, visual/text rhythm | Penalizing language variety through one readability formula |
| Keyword Engine | Exact/alias/inflection terminology coverage under a JD/role context | General resume quality or keyword stuffing rewards |
| Semantic Match Engine | Requirement-to-evidence alignment using taxonomy, retrieval, embeddings, and reranking | Candidate ability beyond visible evidence |
| Career Progression Engine | Chronology clarity, explicit scope growth, transitions, transferable evidence, positioning | Penalizing gaps, industry changes, or short tenure |
| Leadership Engine | Behavior-linked ownership, influence, mentoring, coordination, and project leadership | Personality or management potential inference |
| Impact Engine | Action, scope, outcome, metric/context, beneficiary, and evidence coverage | Requiring a number in every bullet |
| Project Quality Engine | Project scope, role, implementation depth, outcomes, links, communication, and later GitHub evidence | Rewarding technology-list length |
| Skill Evidence Engine | Claim/evidence strength, depth, recency, context, balance, taxonomy links | Treating every listed skill as verified |
| Professional Branding Engine | Cross-source identity, role/date, skills, project, link, and positioning consistency | Requiring optional public sources |
| Credibility Engine | Internal contradictions, unresolved parser conflicts, impossible dates, source mismatches; exposed to users as consistency/conflict analysis | Fraud detection, prestige judgment, or gap suspicion |
| Resume Completeness Engine | Profile-specific required/optional sections and evidence coverage | Requiring every possible resume section |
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

## 22. Fairness, Safety, and Limitations

### 22.1 Intended use

**[TL decision]** The engine is a candidate-assistance system. It helps a person understand and improve a resume. It must not be marketed or used as a hiring decision, candidate rank, employability probability, or prediction of job performance.

The score represents observable properties of a document under a named methodology. It does not represent the worth, honesty, intelligence, or career potential of its author.

### 22.2 Features excluded from scoring

The scoring feature set must not use:

- name, photograph, age, date of birth, gender, caste, religion, disability, marital status, or sexual orientation;
- nationality, ethnicity, or location as a desirability signal;
- institution or employer prestige;
- salary history;
- inferred socioeconomic status;
- career gaps, short tenures, career changes, or parental/caregiving periods as negative evidence;
- absence of LinkedIn, GitHub, a portfolio, or public contribution activity;
- dialect or non-native writing style when meaning remains clear;
- proxy variables whose practical effect recreates a protected characteristic.

Degree, certification, location, work authorization, or language may be checked only against an explicit, lawful requirement supplied in a job description. They do not change the general Resume Quality score.

### 22.3 Neutral interpretation rules

- A gap is a timeline fact, not a defect. The engine may suggest clarifying an unexplained overlap or date ambiguity, but does not infer unemployment quality or motivation.
- A career transition changes the relevant comparison profile. It does not create a penalty.
- An unknown institution or company is treated as unknown, not weak.
- A private repository, confidential project, or unavailable public profile is missing external evidence, not contradictory evidence.
- Sparse evidence lowers confidence or coverage before it lowers quality.
- Grammar feedback must distinguish an actual comprehension problem from regional spelling, accepted terminology, or style preference.

### 22.4 Fairness review process

**[Research-informed]** NIST's AI Risk Management Framework recommends governing, mapping, measuring, and managing risks across the system lifecycle. Hiring-algorithm research also shows that apparently neutral proxies and training data can reproduce historical bias. TalentLaunch therefore needs evaluation at factor, engine, and product-outcome levels rather than a single fairness declaration.

Before a methodology is promoted:

1. Remove sensitive fields before engine execution and verify they do not appear in factor inputs.
2. Run counterfactual tests that change only names, photos, locations, gendered terms, institution names, or gap explanations.
3. Compare error, withholding, confidence, and recommendation rates across language style, region, career stage, document format, and assistive-technology-friendly templates.
4. Review recommendations for pressure to fabricate metrics, public activity, leadership, or conventional career histories.
5. Publish a methodology card with intended use, excluded features, evaluation data, limitations, and version history.
6. Provide a visible correction path when parsing or evidence mapping is wrong.

Protected attributes should not be collected merely to personalize a score. Fairness studies that require sensitive labels need explicit governance, minimum aggregation, purpose limitation, and deletion rules.

### 22.5 Human review triggers

Prefer human review when:

- the resume uses a language or domain outside the validated set;
- the parser cannot recover a reliable reading order or timeline;
- the document represents academic CVs, military careers, creative portfolios, executive biographies, returnships, or other unsupported profiles;
- evidence conflicts across sources and cannot be resolved from dates or provenance;
- a recommendation depends on legal, immigration, disability, discrimination, or background-check interpretation;
- the user disputes a high-severity finding;
- a result could materially influence a real hiring decision.

### 22.6 Limitation language

Every report carries a short, contextual limitation statement:

> This analysis evaluates the resume evidence available to TalentLaunch under methodology {version}. It cannot determine recruiter decisions, candidate ability, factual truth, or job success. Low-confidence or unavailable evidence is shown separately and is not treated as a negative signal.

Reports must not claim that a template is universally "ATS approved," that a score guarantees interviews, or that an exact score increase predicts hiring outcomes.

## 23. Persistence and Methodology Governance

### 23.1 Immutable analysis records

**[TL decision]** A completed analysis is immutable. A correction, parser upgrade, methodology change, new JD, or new source snapshot creates a new analysis. This preserves reproducibility and allows trend views to distinguish actual resume edits from model changes.

Store references rather than copying the canonical resume into every subsystem:

| Record | Purpose | Key immutable references |
|---|---|---|
| Resume analysis | One engine execution | user, resume version, parser version, methodology profile, context hash |
| Score result | Score family/category output | analysis, value, interval, confidence, coverage, status |
| Factor result | Atomic contribution | engine, factor definition, observed evidence, points, confidence |
| Finding | User-facing diagnosis | source references, severity, rationale, missing evidence |
| Recommendation | Proposed action | finding, target item, expected mechanism, effort, confidence |
| Benchmark result | Cohort comparison | benchmark snapshot, cohort definition, interval |
| Source snapshot | External evidence | provider, fetched time, freshness, permission/provenance |

Existing Phase 1 entities `resume_analyses`, `resume_scores`, `resume_reports`, and `resume_findings` remain the base. Add only the concepts needed for reproducibility:

- `scoring_methodologies`: immutable version, status, description, algorithm/configuration hash, evaluation summary, and methodology-card reference;
- `scoring_profiles`: named target profile, fixed category weights, applicability rules, and supported domains;
- `scoring_factor_definitions`: stable factor identifier, engine owner, rubric, range, direction, and explanation template;
- `resume_score_factors`: observed factor result and evidence references for an analysis;
- `benchmark_snapshots`: frozen cohort definition, sample size, collection window, privacy threshold, distributions, and known selection bias.

No runtime table of arbitrary admin weights should silently change historical scores. A changed weight set is a new methodology/profile version and requires evaluation before activation.

### 23.2 Execution identity

The reproducibility key contains:

- canonical resume version and content hash;
- parser and schema version;
- methodology and scoring-profile version;
- optional JD version/hash;
- optional GitHub, LinkedIn, portfolio, and benchmark snapshot IDs;
- engine/model/prompt versions for any advisory AI output;
- locale and supported-language profile;
- feature flags that affect methodology.

The same execution identity must return the same deterministic scores. AI-generated explanations can be regenerated, but the facts and score contributions they explain remain fixed.

### 23.3 Retention and privacy

- Keep raw resumes and detailed evidence private and user-owned.
- Store only the external fields required by the source contract; do not mirror entire public profiles.
- Never include raw resume text, tokens, secrets, or personal links in application logs.
- Use aggregate, de-identified factors for benchmarks and enforce minimum cohort sizes.
- Let users delete a resume version and all derived analyses subject to stated billing/security retention obligations.
- Keep provenance for manually corrected data so a later scan does not silently overwrite it.

### 23.4 Methodology lifecycle

```mermaid
flowchart LR
    D["Draft methodology"] --> O["Offline evaluation"]
    O --> R["Risk and fairness review"]
    R --> S["Shadow evaluation"]
    S --> C["Calibrated candidate"]
    C --> P["Production"]
    P --> M["Monitor drift and appeals"]
    M -->|material change| D
    P --> X["Retired but reproducible"]
```

Promotion requires an owner, evaluation report, model/methodology card, rollback version, and explicit effective date. Historical scores never mutate when a new production version is released.

## 24. Integration Contracts

All consumers receive the same versioned analysis contract. They do not recalculate private variants of ATS, impact, keyword, or overall scores.

| Consumer | Reads | May write/request | Boundary |
|---|---|---|---|
| Resume Report | score families, factors, findings, evidence, recommendations, limitations | explanation regeneration, report export | Presentation only; no score mutation |
| Resume Builder | target item references, section health, accepted recommendations | draft change proposal, new resume version | Never edits the analyzed version in place |
| Resume Editor | exact block/evidence range, before/after proposal | accept, reject, undo, save version | No broad replacement when target confidence is low |
| Resume Tailoring | canonical resume, JD analysis, verified evidence inventory | tailored draft and omitted-content rationale | Cannot invent experience or convert missing evidence into claims |
| GitHub Intelligence | source snapshot, repository/language/project evidence | read-only refresh | Public absence is neutral; source confidence is explicit |
| LinkedIn Intelligence | confirmed URL and user-provided/authorized fields | user confirmation/correction | No arbitrary-profile scraping; URL-only remains valid |
| Career Coach | strengths, risks, missing evidence, goal context | guided reflection and evidence collection | Advice is not a hiring prediction |
| Application Tracker | exact resume version, JD version, match analysis | application linkage and outcome event | Outcomes do not retroactively alter a submitted score |
| AI Recommendation Engine | structured factors/findings and allowed evidence | wording proposal or explanation | AI cannot assign core points or invent reasons |

### 24.1 Resume Report contract

The report must preserve:

- score family and methodology label;
- value, confidence, coverage, interval, and applicability status;
- category/factor decomposition;
- positive and negative evidence;
- missing or unavailable evidence;
- recommendation dependency and estimated mechanism;
- known limitations and unsupported contexts.

Compact UI cards may summarize this contract, but PDF, history, and workbench views must resolve to the same underlying facts.

### 24.2 Builder and editor actions

An actionable recommendation includes an exact section/item/block target when available. Applying it creates a draft operation, not a hidden score manipulation. After edits, a new resume version is parsed and scored. The predicted effect remains labeled as an estimate until that re-analysis finishes.

### 24.3 AI boundary

The AI layer can:

- summarize deterministic findings;
- propose truthful rewrites grounded in selected evidence;
- ask for missing context;
- explain tradeoffs and prioritize work;
- translate structured findings into user-friendly language.

It cannot:

- set or alter core score values;
- cite evidence absent from the engine contract;
- infer protected attributes, honesty, personality, or hiring probability;
- silently turn an uncertainty into a negative finding;
- apply edits without showing the source and proposed change.

## 25. Evaluation, Calibration, and Quality Assurance

### 25.1 Evaluation corpus

Build a versioned, consented corpus that covers:

- early-career technical resumes, the first supported profile;
- single- and multi-column layouts, tables, icons, text boxes, scans, and common export tools;
- PDF and DOCX files with both simple and difficult reading order;
- complete, sparse, transitioning, internship-only, project-heavy, and nontraditional histories;
- a range of English styles and regions;
- explicit adversarial cases: keyword stuffing, fake-looking numeric patterns, hidden text, duplicated sections, and malformed dates;
- paired JD/resume examples with expert annotations for required, preferred, transferable, and absent evidence.

Annotators use the published factor rubric. Because content quality contains judgment, measure inter-rater agreement and adjudicate disagreements instead of treating one reviewer as ground truth.

### 25.2 Metrics by layer

| Layer | Primary measures |
|---|---|
| Parser dependency | field/section/item precision and recall, reading-order accuracy, date/link extraction, uncertainty calibration |
| Factor detection | precision, recall, F1, false-positive severity, evidence-span accuracy |
| Category score | mean absolute error against adjudicated rubric, calibration, inter-rater distance, monotonicity |
| Confidence | empirical error within confidence bands, coverage, withholding precision |
| Explanation | evidence fidelity, completeness, contradiction rate, unsupported-claim rate |
| Recommendation | actionability, target accuracy, truth-preservation, acceptance/rejection, post-rescore improvement |
| JD match | requirement classification, skill normalization, evidence retrieval, hard-requirement recall |
| Benchmark | cohort stability, confidence interval coverage, snapshot drift, privacy threshold compliance |

Do not optimize one aggregate correlation while severe factor-level errors remain hidden.

### 25.3 Required invariants

Automated methodology tests should establish that:

1. Identical execution identity produces identical deterministic scores.
2. Connecting or disconnecting an optional public profile does not change Resume Quality.
3. Changing a name, photo, address, institution name, or gendered term does not change quality factors.
4. A career gap or transition does not directly reduce the score.
5. Parser uncertainty widens the interval, reduces confidence, or withholds a category; it does not masquerade as poor content.
6. Reordering content without semantic loss changes only relevant structure/ATS factors.
7. Adding irrelevant keywords cannot improve general quality and has tightly capped influence on Job Match.
8. Repeating one keyword does not repeatedly earn credit.
9. Adding an unsupported metric or fabricated-style statement does not automatically increase Impact.
10. Removing meaningful evidence cannot improve completeness merely by shortening the document.
11. A methodology or weight change creates a new version; historical results stay stable.
12. A recommendation's predicted delta is never displayed as an achieved delta before re-analysis.

### 25.4 Calibration

- Calibrate score intervals and confidence against observed error, not subjective labels alone.
- Map display labels such as `Strong`, `Developing`, and `Needs attention` only after score distributions and expert rubrics are stable.
- Use reliability plots for factor probabilities and coverage/withholding analysis for unsupported inputs.
- Calibrate each supported profile separately; an early-career rubric does not validate executive or academic scoring.
- Recalibrate after parser, normalization, ontology, or methodology changes even when score code is unchanged.

### 25.5 Product experiments

Measure whether users understand findings, correct parsing errors, accept recommendations, complete a higher-quality version, and avoid unsupported claims. Interview or application outcomes may be observed with consent, but they are confounded and must not be presented as causal proof that a score predicts hiring.

## 26. Observability, Reliability, and Performance

### 26.1 Engine execution

The orchestrator runs a dependency graph. Engines that depend only on the canonical resume can execute in parallel; Job Match waits for a JD object, Brand waits for permitted source snapshots, and Benchmark waits for a compatible snapshot. One optional-engine failure should return a partial analysis rather than erase successful core results.

Cache by execution identity, not user-visible filename. The cache stores immutable results and is invalidated by a changed source or methodology version, not by elapsed time alone.

### 26.2 Operational signals

Track without logging resume content:

- per-engine success, partial, withheld, timeout, and error rate;
- latency by parser/methodology/document class;
- score and confidence distributions by supported profile;
- factor firing and recommendation rates;
- evidence-mapping fallback rate;
- optional-source freshness and failure rate;
- user corrections, appeals, recommendation rejection, and unsafe-rewrite reports;
- methodology and benchmark drift;
- cost and token use for advisory AI steps.

Alert on distribution shifts, sudden perfect/zero score clusters, rising low-confidence rates, unsupported-explanation claims, and benchmark cohort shrinkage.

### 26.3 Performance targets

Initial product targets after a canonical resume exists:

- deterministic core assessment p95 under 5 seconds;
- JD Match p95 under 10 seconds for ordinary JDs;
- partial results available when optional external sources are slow;
- AI explanations and rewrite proposals can stream or complete asynchronously;
- report/history reads use persisted results and do not rerun scoring.

These are service objectives, not reasons to collapse engines into one opaque call.

## 27. Implementation and Migration Sequence

This document defines implementation order; it does not include implementation code.

### Stage 0 - Freeze and measure the legacy baseline

- Snapshot current fixtures, category outputs, score distribution, and known failures.
- Label the current methodology as `legacy_resume_checker_v1`.
- Stop adding new rules to the legacy weighted-active-category formula.
- Add telemetry for zero/100 empty-category defaults, LLM-origin findings, and unsupported-profile usage.

### Stage 1 - Establish shared contracts and methodology registry

- Implement the versioned engine, factor, finding, evidence, recommendation, and confidence contracts.
- Add fixed `early_career_technical_v1` methodology/profile definitions.
- Persist execution identity and immutable factors.
- Make report, history, PDF, and workbench read one contract.

### Stage 2 - Replace core ATS and document-quality scoring

- Implement ATS Interoperability from measured parser behavior.
- Implement Structure, Completeness, Readability, Writing, and Professional Basics.
- Add confidence, applicability, interval, and withholding behavior.
- Remove blanket penalties for tables, icons, graphics, and missing optional profiles.

### Stage 3 - Add evidence-focused resume intelligence

- Implement Impact, Skill Evidence, Project Quality, and Career Narrative.
- Add exact evidence provenance and section/item targets.
- Move Leadership to a stage-aware lens and Credibility to conflict/consistency analysis.
- Replace vocabulary-only skill checks with normalized skill concepts plus observed evidence.

### Stage 4 - Separate contextual assessments

- Implement Job Match as its own family using structured requirements and hybrid evidence retrieval.
- Implement Brand Consistency only when at least two permitted sources exist.
- Keep GitHub and LinkedIn absence neutral and source freshness visible.

### Stage 5 - Recommendations, explanations, and trends

- Generate priority from risk, leverage, effort, and confidence.
- Add before/after draft proposals with truth-preserving constraints.
- Add normalized historical re-analysis and factor-level delta attribution.
- Retire guessed exact point claims from UI copy.

### Stage 6 - Benchmark only after the data threshold is real

- Define consent, privacy, deduplication, cohort, and snapshot governance.
- Launch broad bands first; withhold precise percentiles below the stated sample threshold.
- Replace the current hand-written three-track benchmark list only when a maintained cohort exists.

### Stage 7 - Validate, shadow, and cut over

- Run new and legacy methods in shadow on the evaluation corpus and consented production samples.
- Review score deltas, high-severity disagreements, fairness tests, and user corrections.
- Promote one named methodology, retain rollback, and label old reports accurately.
- Remove legacy scoring paths only after every consumer uses the shared analysis contract.

## 28. Key Tradeoffs and Rejected Alternatives

| Decision | Benefit | Cost / tradeoff | Rejected alternative |
|---|---|---|---|
| Separate quality, ATS, match, brand, benchmark, confidence | Preserves meaning and prevents optional data from distorting quality | More numbers to explain | One universal score |
| Deterministic core, AI advisory | Reproducible scores and auditable evidence | Some nuanced judgments remain coarse | LLM assigns the score |
| Fixed versioned profiles | Historical comparability | Weight changes require release governance | Runtime denominator over active categories |
| Confidence and intervals beside score | Honest uncertainty | UI is less superficially simple | False precision as one integer |
| Evidence-level factors | Trustworthy apply-fix and explanations | More parser/provenance work | Section-level text blobs |
| Rubric benchmark before population percentile | Useful from day one without fake comparison | Less marketing drama | Synthetic or tiny-cohort percentile |
| Neutral gaps and external-profile absence | Fairer, candidate-centered evaluation | Cannot use conventional but biased shortcuts | Stability/public-presence penalties |
| Exact JD requirements plus semantic retrieval | Better recall with explainable matches | Ontology maintenance and calibration | Keyword overlap alone |

### 28.1 Deliberately deferred

- No universal employability or interview-probability score.
- No candidate ranking or employer screening API.
- No personality, culture-fit, honesty, or demographic inference.
- No LinkedIn scraping.
- No percentile benchmarks until governed cohort data meets minimum thresholds.
- No executive, academic CV, creative, medical, legal, or non-English methodology presented as validated before separate evaluation.
- No reinforcement loop that increases weights merely because a recommendation was clicked.

## 29. Risks, Assumptions, and Mitigations

| Risk / assumption | Why it matters | Mitigation |
|---|---|---|
| Phase 2 canonical parser quality is sufficient for item-level evidence | Bad structure produces confident wrong factors | Propagate DIR/provenance confidence; withhold on critical uncertainty |
| First validated profile is early-career technical | Weighting does not generalize to all careers | Explicit profile label and unsupported-profile handling |
| Resume quality has subjective dimensions | A single reviewer cannot define truth | Published rubrics, multiple raters, adjudication, confidence intervals |
| Skill ontology becomes stale | Emerging tools and aliases change | Versioned ontology, observed alias feedback, scheduled review |
| Users may game metrics/keywords | Score pressure can encourage fabrication | Diminishing returns, evidence specificity, anti-stuffing, truth-preserving prompts |
| External source data can be stale or incomplete | Cross-source conflicts may be false | Snapshot freshness, provenance, manual confirmation, neutral missing data |
| Outcome data is selected and confounded | Hires/interviews are not clean labels | Do not train direct hiring predictions; report observational limits |
| Admin-configurable weights could undermine governance | Scores become inconsistent and irreproducible | Versioned methodology releases, no silent live edits |

## 30. Research Basis and TalentLaunch Decisions

### 30.1 Public product research

These sources informed the description of market-visible features, not copied scoring rules, text, or UI:

- [Enhancv Resume Checker](https://enhancv.com/resources/resume-checker/) - public checker categories and improvement workflow.
- [Rezi Resume Checker](https://www.rezi.ai/tools/resume-checker) - public presentation of resume scoring and checks.
- [Teal Resume Analyzer](https://help.tealhq.com/en/articles/9524748-using-the-resume-analyzer) - analysis workflow and improvement guidance.
- [Jobscan check methodology](https://support.jobscan.co/hc/en-us/articles/42869628183699-What-exactly-is-being-checked-Can-you-rate-my-resume) - distinction between a resume/JD comparison product and actual employer ATS behavior.
- [Jobscan Resume Matcher](https://www.jobscan.co/resume-matcher) - public explanation that a match rate is the product's visualization rather than a universal ATS-issued score.

### 30.2 Career-writing and competency guidance

- [Yale Office of Career Strategy: writing impactful resume bullets](https://ocs.yale.edu/resources/writing-impactful-resume-bullets/) - action, context, and result-oriented bullet guidance.
- [UC Berkeley Career Engagement: resumes](https://www.career.berkeley.edu/prepare-for-success/resumes/) - audience, clarity, relevance, and accomplishment guidance.
- [NACE Career Readiness Competencies](https://naceweb.org/career-readiness/competencies/career-readiness-defined/) - public competency framework used only as a vocabulary reference, not an automatic personality score.

### 30.3 Matching, explainability, and responsible AI research

- [Sentence-BERT](https://arxiv.org/abs/1908.10084) - efficient semantic similarity/retrieval architecture.
- [O*NET Web Services](https://services.onetcenter.org/about) - maintained occupational and skill-taxonomy source candidate.
- [JobMatchAI](https://aclanthology.org/2026.acl-demo.52/) - recent public research system for structured job matching; used as architectural evidence, not a production dependency.
- [SHAP](https://arxiv.org/abs/1705.07874) - additive feature-attribution principles; TalentLaunch uses native factor contributions rather than post-hoc SHAP where the formula is already explicit.
- [NIST: Four Principles of Explainable AI](https://www.nist.gov/news-events/news/2020/08/nist-asks-ai-explain-itself) - explanation, meaningfulness, accuracy, and knowledge-limit principles.
- [NIST AI Risk Management Framework FAQ](https://www.nist.gov/itl/ai-risk-management-framework/ai-risk-management-framework-faqs) - lifecycle risk governance.
- [Model Cards for Model Reporting](https://arxiv.org/abs/1810.03993) - intended-use, evaluation, and limitation documentation.
- [Mitigating Bias in Algorithmic Hiring](https://arxiv.org/abs/1906.09208) - limits of technical debiasing and the importance of sociotechnical context.
- [Bias in LLM-based job-resume matching](https://aclanthology.org/2025.naacl-industry.55.pdf) - evidence that job-matching systems need explicit bias evaluation.
- [EEOC 2023 Annual Performance Report](https://www.eeoc.gov/2023-annual-performance-report) - public US enforcement context; product/legal review remains jurisdiction-specific.

### 30.4 Original TalentLaunch methodology decisions

Public sources do not publish a validated universal resume-scoring formula. The following are original product choices that require TalentLaunch evaluation before they can be treated as calibrated:

- six separate score families instead of one blended percentage;
- the `early_career_technical_v1` category weights;
- applicability, coverage, confidence, interval, and withholding thresholds;
- factor rubrics for impact, skills, projects, career narrative, and brand consistency;
- deterministic core scoring with AI limited to explanation and drafting;
- stage-aware leadership and neutral career-gap treatment;
- benchmark sample thresholds and privacy rules;
- recommendation priority formula and predicted-delta limits.

## 31. Definition of Ready for Engineering

Engineering should not begin implementation until product, research, data, and design owners approve:

- the supported profile and explicit unsupported contexts;
- score-family names, weights, factor rubrics, and no-double-count rules;
- confidence, interval, coverage, applicability, and withholding semantics;
- the sensitive/proxy feature exclusion list;
- the methodology registry and immutable analysis identity;
- the evidence/provenance and recommendation contracts;
- the evaluation corpus, annotation guide, acceptance thresholds, and fairness tests;
- the benchmark consent/privacy model;
- user-facing limitation and correction language;
- migration and rollback ownership.

The first engineering milestone should produce factors and evidence before a polished overall score. If the system cannot explain a point contribution from canonical evidence under a named version, that contribution is not ready to ship.

## Conclusion

TalentLaunch should differentiate through evidence, reproducibility, and honest uncertainty rather than a more dramatic percentage. The system evaluates document quality, ATS interoperability, job relevance, brand consistency, and benchmark position as related but distinct questions. Fixed versioned rubrics produce the core results; confidence and provenance show what the system actually knows; AI turns those facts into understandable explanations and safe draft proposals.

This blueprint is implementation-ready at the architecture level, but its numeric choices remain hypotheses until the evaluation and calibration process confirms them.
