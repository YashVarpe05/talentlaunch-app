# TalentLaunch Resume Operating System

## Phase 0 Product Definition

| Field | Value |
|---|---|
| Status | Decision-ready product definition |
| Last updated | July 10, 2026 |
| Scope | Product strategy, user experience, domain vision, and research synthesis |
| Primary audience | Founders, product, design, research, AI, engineering, career experts, and future partners |
| Explicit non-goals | Database design, API design, implementation architecture, model selection, and implementation code |

This document is the product source of truth for the TalentLaunch Resume Operating System. Future feature specifications may add detail, but they should not contradict the principles, boundaries, terminology, or locked decisions here without an explicit product decision record.

## Evidence Legend

- **Research observation** means the statement is based on public product material, ATS documentation, career-center guidance, user feedback, or published research.
- **TalentLaunch proposal** means the statement is an original product recommendation derived from the research and current product context.
- **Current product observation** means the statement comes from reviewing the TalentLaunch product and codebase as it exists on July 10, 2026.
- Vendor claims about interview rates, ATS compatibility, or user outcomes are treated as marketing claims unless independently validated.
- User reviews are directional evidence, not statistically representative research.

## Executive Summary

TalentLaunch should not become another collection of resume tools. It should become a system that remembers a person's verified career facts, helps them turn those facts into credible evidence, and uses that evidence across every stage of a job search.

The central product loop is:

> **Capture -> Structure -> Verify -> Diagnose -> Improve -> Tailor -> Apply -> Learn**

The Base Resume starts this loop. It is the first trusted snapshot of the user's professional identity. The living Career Profile then becomes the durable, user-confirmed source for future resume versions, job-specific applications, LinkedIn recommendations, GitHub evidence, portfolio content, and interview preparation.

The product should compete on five capabilities:

1. **One source of professional truth.** Users should not repeatedly upload, retype, or regenerate the same history.
2. **Evidence before keywords.** A skill matters when TalentLaunch can point to where the user demonstrated it.
3. **Explainable improvement.** Every score and recommendation should expose the evidence, rule, uncertainty, and expected benefit.
4. **Truth-preserving AI.** AI may reorganize, summarize, and improve verified facts, but it must not invent facts, metrics, employers, dates, or credentials.
5. **A closed career loop.** Resume work should connect to applications, interviews, outcomes, and the next career update.

The market is strong at templates, document editing, keyword checks, and AI rewriting. It is weaker at longitudinal memory, provenance, cross-source evidence, version learning, and honest measurement of whether an improvement changed a user's outcomes. That is TalentLaunch's opportunity.

## 1. Locked Product Decisions

The following decisions are inherited from the brief and are not reopened in this document.

### 1.1 Base Resume

The first resume a user checks becomes the permanent Base Resume. It is not a disposable upload. It preserves the original file, structured interpretation, resume content, analyses, scores, upload date, version, and contextual metadata.

Every eligible feature should reuse the current Base Resume instead of asking for another upload.

### 1.2 Resume Versioning

Users do not create an unrelated "new resume" when they update their history. They update the Base Resume and create Version 2, Version 3, and later versions.

Users must ultimately be able to:

- compare versions;
- understand what changed;
- see score movement by dimension;
- restore a previous version;
- identify which version was used for an application;
- preserve the original source file for every version.

### 1.3 GitHub Intelligence

Within the Resume Operating System, GitHub is read-only. TalentLaunch may use public GitHub data to enrich evidence, identify projects and languages, and test consistency between claims and public work. It must not modify repositories.

The current TalentLaunch repository-push capability is therefore outside the Resume Operating System boundary. It should be treated as a separate optional product capability and must never be required for resume intelligence.

### 1.4 LinkedIn Intelligence

LinkedIn intelligence may use a manual URL, user-provided profile data, user-owned data exports, or official APIs where available. TalentLaunch must not depend on scraping, session cookies, browser automation, or unofficial profile APIs.

### 1.5 Product Boundaries

TalentLaunch is a candidate decision-support product. It helps users understand and present their own professional evidence. It does not make employment decisions, guarantee interviews, fabricate qualifications, or claim to reproduce every employer's ATS.

## 2. Current TalentLaunch Baseline

### 2.1 Existing Strengths

**Current product observation:** TalentLaunch already contains more of the operating-system foundation than its navigation suggests.

- A persistent Base Resume and version sequence exist.
- Uploaded resumes are parsed into structured resume information.
- Resume checks include deterministic ATS, content, timeline, credibility, seniority, and job-fit signals.
- Checker reports, editable drafts, templates, report export, and history exist.
- Application job descriptions can be reused by the Resume Checker.
- Public GitHub information can enrich resume analysis.
- LinkedIn URLs can be detected from the Base Resume, and user-owned LinkedIn exports can be analyzed without scraping.
- Applications, tailored application kits, cover letters, and interview preparation exist.
- AI provider routing is separated from deterministic scoring.
- Admin capabilities exist for product operations, pricing, users, projects, integrations, payments, and audits.

### 2.2 Current Product Fragmentation

**Current product observation:** Users encounter these capabilities as separate tools rather than one coherent professional record.

- "Resume" and "Resume Checker" overlap but communicate different mental models.
- Some flows still lead with a fresh upload even though the Base Resume exists.
- Resume history, checker history, tailored artifacts, and Base Resume versions are not presented as one lineage.
- GitHub and LinkedIn appear as destinations rather than evidence sources feeding the same Career Profile.
- The Application Tracker can hold a job description, kit, and interview prep, but its relationship to a specific resume version is not yet the primary product story.
- Users cannot yet see one career timeline explaining when facts, evidence, versions, applications, and outcomes changed.
- AI suggestions do not yet share a single visible provenance vocabulary across all features.

### 2.3 Product Opportunity

**TalentLaunch proposal:** Do not add another standalone resume feature until existing capabilities are reorganized around three user-visible objects:

1. **Career Profile:** the living collection of user-confirmed professional facts and evidence.
2. **Base Resume:** the current general-purpose resume snapshot derived from that profile.
3. **Opportunity:** a job or goal that produces a tailored version, application materials, and an outcome.

Everything else should be presented as a view, analysis, or artifact connected to one of those objects.

## 3. Research Method

Research was conducted using publicly available material reviewed in July 2026.

### 3.1 Sources Reviewed

- Official feature and help pages from Enhancv, Teal, Rezi, Resume.io, Kickresume, FlowCV, Reactive Resume, Novoresume, VisualCV, and Zety.
- Public ATS documentation from Greenhouse, Lever, Ashby, Workday, and related recruiting-system material.
- Career guidance from Harvard, MIT, and Stanford.
- Academic work on skill extraction, resume-job matching, semantic retrieval, and LLM-based resume evaluation.
- Public AI risk, privacy, and employment regulation material from NIST, the European Commission, New York City, and the Government of India.
- Directional user feedback from public reviews and forums.

### 3.2 Limitations

- No proprietary competitor code, prompts, scoring rules, or internal analytics were accessed.
- No authenticated competitor workflow was copied.
- "Reverse engineering" here means inferring product behavior and strategy from public evidence, not reproducing protected code, copy, or design.
- Competitor outcome claims were not independently verified and should not be used as TalentLaunch benchmarks.
- ATS vendors change their parsing and matching behavior; no static checker can guarantee identical behavior across all employers.
- Published resume-matching studies do not automatically represent production hiring systems or prove interview outcomes.

## 4. Market Research

### 4.1 Market Structure

The market clusters into four product archetypes.

| Archetype | Representative products | Core promise | Typical strength | Typical weakness |
|---|---|---|---|---|
| Guided document builder | Resume.io, FlowCV, Novoresume, Zety | Create a polished resume quickly | Templates, formatting, guided content | Resume remains a document rather than a living career record |
| ATS optimization specialist | Rezi, Jobscan-style tools | Improve compatibility and job match | Keyword targeting, checks, scoring | Scores can appear more universal or predictive than evidence supports |
| Career workflow suite | Teal and expanding builder platforms | Manage resume, jobs, and applications together | Job tracker integration and tailoring | Career data is often organized around jobs, not reusable evidence |
| Open and privacy-oriented builder | Reactive Resume | Own, edit, export, and share resumes | Transparency, customization, portability | Quality assurance and career intelligence remain primarily user-driven |

### 4.2 Competitor Analysis

The following table separates public product observations from TalentLaunch implications. It does not endorse vendor performance claims.

| Product | Publicly observed strength | Dominant UX pattern | AI emphasis | Weakness or unresolved opportunity | TalentLaunch implication |
|---|---|---|---|---|---|
| Enhancv | Broad checker-to-builder workflow, visual templates, job tailoring, and connected career tools | Upload or create, receive a score, fix issues, tailor, export | Rewriting, section suggestions, checker, tailoring | Broad scoring claims can obscure which signals are deterministic, inferred, or employer-specific | Match the workflow continuity, but expose score components and uncertainty |
| Teal | Strong connection between master resume content, saved jobs, job matching, and application tracking | Save a job, select relevant content, tailor, track | Keyword matching, content generation, content selection | Job-centric workflow is useful, but professional evidence can remain scattered across resume entries | Make opportunities consumers of a reusable evidence profile |
| Rezi | Focused ATS-first writing experience with keyword targeting and real-time score feedback | Write inside constrained ATS-safe structure, target a job, improve score | Bullet generation, keyword placement, score guidance | Directional reviews mention rigid editing and AI-credit friction; a score may be mistaken for an ATS prediction | Preserve constraints where they protect parsing, but keep editing flexible and explain score meaning |
| Resume.io | Broad consumer suite including builder, tracker, career path, and interview practice | Template-first guided form with adjacent career tools | Guided writing, summaries, interview practice | Breadth can create a collection of tools without a clear shared evidence model | Use one Career Profile to prevent suite fragmentation |
| Kickresume | Strong presentation, templates, AI writing, checker, cover letters, and personal-site output | Template selection followed by guided editing and AI help | Writing, checking, visual generation | Visual differentiation may compete with conservative ATS requirements; generated text still needs verification | Offer expressive outputs while naming the ATS-safe default clearly |
| FlowCV | Simple, accessible builder with strong layout control and unlimited first-resume downloads | Choose template, fill content, customize, export | AI writing assistance | Deep evidence validation and longitudinal intelligence are not the core promise | Win on intelligence and continuity, not template quantity alone |
| Reactive Resume | Open source, self-hosting, privacy choices, portability, public sharing, and extensive customization | User-controlled builder with local or self-hosted options | Optional user-configured AI | The user owns the workflow but also carries more responsibility for content quality and career strategy | Treat portability, data control, and transparent AI processing as trust features |
| Novoresume | Real-time guidance embedded in a polished builder | Guided section completion with live feedback | Section advice and content improvement | Builder guidance can remain generic and template-centered | Ground advice in the user's target, evidence, and history |
| VisualCV | Resume versions, public profiles, sharing, and view/download analytics | Build multiple versions, publish, measure engagement | Content assistance and presentation | View analytics show attention, not application quality or hiring causality | Connect artifact engagement to application context without implying causation |
| Zety | Highly guided creation, pre-written content, checker, and matching cover letters | Step-by-step forms with role-specific suggestions | Pre-written and generated content, score, checks | Generic phrases and download paywalls are recurring category concerns | Never surprise users at export; prefer evidence-based suggestions over generic stock text |

Primary product references include [Enhancv's checker](https://enhancv.com/resources/resume-checker/), [Teal's resume builder](https://www.tealhq.com/tools/resume-builder), [Rezi's keyword targeting documentation](https://www.rezi.ai/rezi-docs/ai-keyword-targeting-explained), [FlowCV](https://flowcv.com/), [Reactive Resume](https://v4.rxresu.me/), [Novoresume](https://novoresume.com/), [VisualCV](https://www.visualcv.com/), and [Zety's checker](https://zety.com/resume-check).

### 4.3 Common Feature Pattern

| Capability | Market maturity | Why users value it | Remaining opportunity |
|---|---|---|---|
| Resume import and parsing | Common | Avoids starting from zero | Let users verify uncertain fields and preserve the original source |
| Templates and visual controls | Very mature | Removes formatting work | Explain ATS tradeoffs instead of presenting every design as equivalent |
| Real-time resume score | Common | Gives direction and motivation | Replace opaque totals with evidence, confidence, and stable dimensions |
| Job-description keyword match | Common | Makes tailoring concrete | Distinguish required, preferred, inferred, and unsupported skills |
| AI bullet rewriting | Common | Reduces writing anxiety | Preserve voice and facts; show before, after, evidence, and invented-detail risk |
| Cover-letter generation | Common | Saves time per application | Ensure the letter adds context rather than repeating the resume |
| Resume versions | Common but shallow | Supports role-specific applications | Show lineage, score movement, usage, and outcome by version |
| Application tracking | Growing | Reduces job-search chaos | Connect every application to the exact evidence and document version used |
| Interview preparation | Growing | Extends value after application | Build questions and stories from verified resume claims and job risks |
| Public resume and analytics | Available in some tools | Easy sharing and engagement visibility | Add privacy controls and avoid presenting views as recruiter intent |
| GitHub/LinkedIn enrichment | Inconsistent | Adds evidence and reduces re-entry | Use compliant, user-controlled sources with provenance and freshness |
| Longitudinal career memory | Weak | Would prevent repeated setup and generic AI | Core TalentLaunch opportunity |
| Evidence provenance | Weak | Builds trust and prevents fabrication | Core TalentLaunch opportunity |

### 4.4 Recurring User Friction

**Research observation:** Public reviews are anecdotal, but several themes recur across the category.

1. AI-generated text can sound generic, inflated, or unlike the user.
2. Users cannot tell whether a score represents formatting rules, keyword overlap, recruiter preferences, or an actual ATS.
3. Some tools reveal export or AI-credit restrictions only after substantial work.
4. ATS-focused editors can feel rigid; design-focused editors can produce risky layouts.
5. Users repeatedly enter the same history across resumes, cover letters, applications, and interview tools.
6. A higher in-product score is often presented without evidence of causal improvement in interview outcomes.
7. Users worry about uploading personal and employer-confidential information to AI services.

Harvard's career guidance similarly advises users to verify that AI output remains accurate and authentic and to avoid sharing personal or proprietary information unnecessarily: [AI for Resumes and Cover Letters](https://careerservices.fas.harvard.edu/ai-resumes-and-cover-letters/).

### 4.5 Strategic Market Conclusion

**TalentLaunch proposal:** Do not compete by promising the most templates, the fastest one-click rewrite, or a magical ATS score. Compete by becoming the most trustworthy place to maintain career evidence and turn it into role-specific outcomes.

## 5. ATS and Hiring-System Reality

### 5.1 What Public ATS Documentation Shows

**Research observation:** ATS products generally transform readable resume content into structured candidate information and searchable text.

- Lever describes extracting readable resume information into candidate-profile fields and notes that image-only files are not parseable. Its simple user test is whether text can be selected: [Lever resume parsing](https://help.lever.co/hc/en-us/articles/20087345054749-Understanding-Resume-Parsing).
- Greenhouse documents failures caused by large files, images, tables, headers, footers, text boxes, complex columns, and unclear sections: [Greenhouse unsuccessful resume parse](https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse).
- Ashby has moved toward candidate-provided structured education data taking precedence over parsed data, reinforcing that parsing is an uncertain interpretation rather than perfect truth: [Ashby structured education history](https://www.ashbyhq.com/product-updates/collect-and-search-candidate-education-history).
- Recruiter search can include exact terms, variants, Boolean operators, full resume text, and structured fields; matching is not reducible to one keyword count.
- Greenhouse's public talent-matching explanation includes exact and semantic matches, matched and missing skills, and a written justification. It also describes excluding names and contact information from matching: [Greenhouse Talent Matching FAQ](https://support.greenhouse.io/hc/en-us/articles/41131616864283-Talent-Matching-Data-Processing-FAQ).

### 5.2 ATS Claims TalentLaunch May Make

TalentLaunch may accurately say that it:

- tests whether the document text can be extracted;
- detects common formatting and structure risks documented by ATS vendors;
- checks for clear sections, contact information, readable dates, and supported files;
- compares resume evidence with a supplied job description;
- identifies exact and semantically related skills with visible evidence;
- estimates relative readiness using a published TalentLaunch methodology.

TalentLaunch must not say that it:

- guarantees a resume will pass every ATS;
- knows an employer's private ranking configuration;
- predicts an interview from an ATS score alone;
- has reproduced an ATS unless that claim is supported by a maintained, auditable compatibility test;
- can turn an unqualified candidate into a match by adding keywords.

### 5.3 Product Definition of Resume Quality

**TalentLaunch proposal:** "Resume quality" is not one construct. The product should always separate these dimensions:

| Dimension | User question | What it is not |
|---|---|---|
| Parseability | Can common systems reliably read the document? | A job-fit score |
| Completeness | Are expected facts and sections present for this user and goal? | A requirement to use every section |
| Evidence quality | Do claims show action, scope, outcome, and context? | A count of action verbs |
| Role relevance | Does the resume surface verified evidence related to the target? | Keyword stuffing |
| Credibility | Are dates, titles, skills, and claims internally consistent and supportable? | Background verification |
| Readability | Can a human scan and understand the document quickly? | Visual decoration |
| Differentiation | Does the resume reveal specific strengths and trajectory? | Unusual templates or inflated language |

The overall score may summarize these dimensions for orientation, but the dimensions, evidence, and confidence are the product. The total is not the product.

## 6. Research Implications for AI

### 6.1 Skill Extraction Is a Domain Task

The SkillSpan research introduced 14,500 sentences and more than 12,500 expert-annotated skill spans and found that domain-adapted models outperformed generic counterparts. This supports treating skill extraction as a specialized, evaluated task rather than a casual LLM prompt: [SkillSpan, NAACL 2022](https://aclanthology.org/2022.naacl-main.366/).

ESCO provides a maintained multilingual vocabulary connecting occupations with relevant knowledge, skills, and competences. It is useful as a normalization reference, but it is not complete enough to replace user evidence or current market language: [ESCO occupations](https://esco.ec.europa.eu/en/classification/occupation_main).

### 6.2 Semantic Matching Helps but Does Not Establish Truth

ConFit and later work show that semantic and contrastive approaches can improve resume-job retrieval over lexical baselines in research datasets. They also highlight sparse labels, noisy interactions, and the need for careful evaluation: [ConFit](https://arxiv.org/abs/2401.16349) and [ConFit v2](https://aclanthology.org/2025.findings-acl.661/).

**TalentLaunch proposal:** Use lexical evidence and semantic interpretation as complementary signals. A semantic match should always point to the resume passage that supports it. It should never silently convert similarity into a claimed qualification.

### 6.3 LLM Scores Are Not Human Judgments

A 2025 observational study comparing GPT-4 and human ratings across 736 real resumes found only minor correlation and concluded that the ratings were not interchangeable. Prompting improved results, but did not make the model a substitute for people: [Human and LLM-Based Resume Matching, NAACL 2025](https://aclanthology.org/2025.findings-naacl.270/).

**TalentLaunch proposal:** LLMs should generate explanations, alternatives, and grounded rewrites. Stable product scores should come from a documented evaluation system with deterministic components and separately identified semantic components. TalentLaunch should never label an LLM opinion as a recruiter verdict.

### 6.4 Explainability Is a Product Requirement

NIST's AI Risk Management Framework treats trustworthiness as a lifecycle concern, and its guidance notes that explanations should be appropriate for the user's role and knowledge: [NIST AI RMF](https://www.nist.gov/itl/ai-risk-management-framework) and [NIST explainability guidance](https://airc.nist.gov/airmf-resources/airmf/3-sec-characteristics/).

For TalentLaunch, explainability means every consequential recommendation should answer:

- What did the system observe?
- Where did it observe it?
- Which rule, target requirement, or inference produced the recommendation?
- How confident is it?
- What will change if the user accepts it?
- What fact must the user verify?

## 7. Product Vision

### 7.1 Mission

Help people turn their real experience into clear, credible, role-relevant career evidence without losing their voice or repeatedly rebuilding their professional story.

### 7.2 Vision

TalentLaunch becomes the trusted personal operating system for a person's career: a living professional record that improves as they learn, build, work, apply, interview, and reflect.

### 7.3 Product Promise

> Tell TalentLaunch a career fact once, verify it once, and reuse it confidently everywhere it belongs.

### 7.4 Core Philosophy

1. **One truth, many artifacts.** Resumes, cover letters, LinkedIn content, portfolios, and interview stories are views of the same evidence.
2. **Evidence beats optimization theater.** A demonstrated skill is more valuable than an inserted keyword.
3. **The user is the authority.** TalentLaunch proposes; the user confirms.
4. **Scores diagnose; they do not judge.** Scores direct attention and measure change, not human potential.
5. **AI should reduce blank-page work, not replace reflection.** The best result remains recognizably the user's story.
6. **Career identity is temporal.** Facts, goals, and relevance change. The system must preserve history and freshness.
7. **Privacy is part of product quality.** Users should know what is stored, what is sent to AI, and what can be deleted or exported.

### 7.5 Long-Term Direction

The Resume Operating System evolves in three product eras:

| Era | User value | Product behavior |
|---|---|---|
| Document intelligence | Understand and improve the current resume | Parse, diagnose, edit, export, and version |
| Career evidence system | Reuse verified facts across opportunities and channels | Connect resume, projects, skills, GitHub, LinkedIn, portfolio, and applications |
| Career decision system | Help users decide what to improve and pursue next | Learn from goals, market requirements, applications, interviews, and outcomes |

TalentLaunch should not enter the third era until it can explain the evidence behind its recommendations and measure errors safely.

### 7.6 Target Market Priority

**TalentLaunch proposal:** The primary product wedge is students and early-career technical candidates in India who are pursuing internships, placements, and first full-time roles. Their professional evidence is distributed across coursework, projects, hackathons, internships, GitHub, certifications, and campus activities, making them poorly served by employment-history-first builders.

Secondary audiences are career switchers and experienced technical professionals who benefit from evidence reuse, version control, and role-specific positioning. Freelancers, researchers, designers, and product managers remain supported personas, but their specialized artifact needs should not define the first integrated release.

This priority affects examples, onboarding prompts, templates, guidance, and research cohorts. It must not make the underlying Career Profile model student-only or India-only.

### 7.7 Current Product Stage

TalentLaunch has moved beyond a prototype feature set but has not yet achieved an integrated operating-system experience. The current stage is best described as **capability-complete MVP, coherence-incomplete product**.

The next product milestone is not adding more independent features. It is proving that one Base Resume and Career Profile can carry a user through diagnosis, improvement, tailoring, application, and interview preparation with visible lineage and trust.

## 8. Resume Operating System Model

### 8.1 Why the Resume Is the Foundation

The resume is usually the densest user-owned summary of professional identity available at onboarding. It contains enough information to create immediate value while revealing what the system still needs to clarify.

It is not, however, a complete or permanently authoritative representation of the person. Resumes omit context, compress projects, become stale, and change by target role. TalentLaunch should use the first resume as the foundation from which a richer Career Profile is built.

### 8.2 Conceptual Product Objects

This is a product concept map, not a database schema.

| Product object | Meaning to the user | Product responsibility |
|---|---|---|
| Career Profile | My living professional truth | Preserve confirmed facts, evidence, preferences, freshness, and provenance |
| Base Resume | My current general-purpose resume | Provide the default professional snapshot and entry point for improvement |
| Resume Version | A historical state of my Base Resume | Preserve lineage, comparison, restoration, and score movement |
| Tailored Resume | A role-specific selection and expression of verified evidence | Connect every change to a target opportunity without inventing facts |
| Report | A diagnosis of one version in one context at one time | Explain dimensions, evidence, confidence, and recommended actions |
| Opportunity | A job, internship, research role, client engagement, or career target | Hold the target requirements, chosen artifacts, stage, and outcome |
| Evidence Item | Proof that supports a skill or claim | Connect claims to work, projects, education, certifications, or public artifacts |
| Career Event | A change in the user's professional history | Maintain a chronological narrative of work, learning, projects, and outcomes |
| AI Career Memory | User-approved context the system may reuse | Reduce repeated explanation while preserving control and deletion |

### 8.3 Relationship Model

```mermaid
flowchart TD
  CP["Career Profile: living facts and evidence"]
  BR["Base Resume: current general version"]
  RV["Resume Versions: historical snapshots"]
  OP["Opportunity: role and job description"]
  TR["Tailored Resume"]
  AR["Application Materials"]
  IN["Interview Preparation"]
  OUT["Outcome and Learning"]
  GH["GitHub Evidence"]
  LI["LinkedIn User Data"]
  PF["Portfolio and Projects"]

  GH --> CP
  LI --> CP
  PF --> CP
  CP --> BR
  BR --> RV
  CP --> TR
  OP --> TR
  TR --> AR
  OP --> AR
  AR --> IN
  OP --> IN
  IN --> OUT
  OUT --> CP
```

### 8.4 Core Career Loop

| Step | User intent | TalentLaunch responsibility | Completion signal |
|---|---|---|---|
| Capture | Bring in what I already have | Import the Base Resume and optional user-owned sources | Source is readable and preserved |
| Structure | Make my history usable | Present interpreted facts and sections | User can review uncertain items |
| Verify | Make sure it is true | Ask for confirmation where extraction or inference is uncertain | Key facts are user-confirmed |
| Diagnose | Show what needs attention | Separate parseability, evidence, relevance, credibility, and readability | User understands the top priorities |
| Improve | Help me fix the right things | Offer local, reversible, evidence-grounded changes | User accepts, edits, or dismisses suggestions |
| Tailor | Fit a real opportunity | Select and reframe relevant verified evidence | Tailored version has traceable changes |
| Apply | Keep the application coherent | Reuse the same target and evidence across materials | Artifact and version are linked to the opportunity |
| Learn | Help me improve next time | Capture outcomes, stale facts, and new evidence | Profile and guidance become more current |

## 9. User Personas

Personas are behavioral models, not demographic stereotypes. A user may move between them over time.

### 9.1 First-Year Student: The Evidence Beginner

**Context:** Limited formal work experience; coursework, clubs, hackathons, volunteering, and small projects are the primary evidence.

**Goals**

- Create a credible first resume without pretending to be experienced.
- Understand which activities count as evidence.
- Find projects and skills that make the next application stronger.

**Frustrations**

- Empty templates imply that employment is the only valuable experience.
- Generic AI fills gaps with inflated language.
- Scores punish missing experience without offering an achievable path.

**Typical workflow**

1. Upload a simple resume or start from guided questions.
2. Confirm education, coursework, activities, and projects.
3. Turn project work into clear evidence statements.
4. Use a conservative student template.
5. Track the next experience to add.

**Success criteria**

- A truthful one-page resume with no unresolved critical issues.
- At least three evidence-backed skills.
- A clear next action for improving the profile over the semester.

### 9.2 Final-Year Student: The Placement Candidate

**Context:** Applying to internships and entry-level roles at volume, often across several related tracks.

**Goals**

- Maintain one strong Base Resume.
- Tailor quickly without losing track of versions.
- Use projects, internships, GitHub, and achievements effectively.
- Prepare for questions about every claim.

**Frustrations**

- Re-uploading resumes and job descriptions wastes time.
- Keyword advice does not explain whether the skill is actually evidenced.
- Multiple versions become impossible to distinguish.

**Typical workflow**

1. Update the Base Resume after each meaningful project or internship.
2. Save a job description from an application.
3. Generate a tailored version from verified content.
4. Export and attach that version to the application.
5. Practice questions based on the exact claims used.

**Success criteria**

- Faster application preparation without generic mass applying.
- Every application has an identifiable resume version.
- Interview preparation covers unsupported or weak claims before the interview.

### 9.3 Experienced Engineer: The High-Signal Specialist

**Context:** Several roles and projects, confidential work, broad technical depth, and limited resume space.

**Goals**

- Decide what to omit as carefully as what to include.
- Express impact without exposing confidential information.
- Tailor leadership, architecture, and technical depth by role.

**Frustrations**

- Generic tools overvalue keyword counts and undervalue scope.
- AI may invent metrics or disclose sensitive project context.
- One-page rules may not fit senior experience.

**Typical workflow**

1. Maintain a rich Career Profile beyond the resume.
2. Mark sensitive facts and safe abstractions.
3. Select evidence for specialist, lead, or management targets.
4. Compare role-specific versions and preserve omitted evidence.

**Success criteria**

- Stronger prioritization and clearer scope without fabricated numbers.
- Confidential facts remain controlled.
- Tailored versions preserve a consistent career narrative.

### 9.4 Career Switcher: The Transferable-Skills Translator

**Context:** Existing experience is real but described in the vocabulary of another industry or function.

**Goals**

- Identify credible transferable skills.
- Explain the transition without erasing prior experience.
- Distinguish demonstrated skill from learning intention.

**Frustrations**

- Keyword tools treat different terminology as no match.
- AI rewrites can falsely imply direct experience in the target field.
- Career gaps or retraining periods are presented as defects.

**Typical workflow**

1. Confirm prior achievements and current learning evidence.
2. Map requirements to transferable examples.
3. Label direct, adjacent, and developing skills separately.
4. Build a target narrative and interview story bank.

**Success criteria**

- The resume communicates relevance without misrepresentation.
- Missing experience is paired with an honest development plan.
- The user can explain every bridge claim in an interview.

### 9.5 Freelancer: The Fragmented-Work Professional

**Context:** Many clients, short engagements, portfolio artifacts, and outcomes that do not fit a standard employer timeline.

**Goals**

- Consolidate related client work without losing evidence.
- Protect client confidentiality.
- Connect portfolio proof to resume claims.

**Frustrations**

- Chronological templates create clutter.
- Client work is duplicated across portfolio, resume, and proposals.
- Public links become stale or disappear.

**Typical workflow**

1. Capture engagements as evidence items and career events.
2. Group work by capability or impact where appropriate.
3. Select safe portfolio proof for a target opportunity.
4. Reuse verified case-study facts across artifacts.

**Success criteria**

- A coherent professional narrative across fragmented work.
- No confidential client details are exposed.
- Portfolio and resume claims remain synchronized.

### 9.6 Researcher: The CV-to-Industry Translator

**Context:** Publications, grants, teaching, methods, collaborations, and a long academic CV may need to become a concise industry resume.

**Goals**

- Preserve research credibility while emphasizing relevant outcomes.
- Translate methods and collaboration into industry language.
- Keep CV and resume use cases distinct.

**Frustrations**

- Consumer builders treat publications as ordinary work bullets.
- Impact is often qualitative or domain-specific.
- Shortening can erase intellectual contribution.

**Typical workflow**

1. Import the CV as a rich evidence source.
2. Separate publications, methods, teaching, leadership, and outcomes.
3. Select evidence based on academic or industry target.
4. Create a resume without destroying the underlying CV record.

**Success criteria**

- The right artifact for the audience: CV when depth is expected, resume when relevance is expected.
- Transferable skills remain grounded in specific research work.
- Publications and credentials stay accurate.

### 9.7 Designer: The Dual-Audience Candidate

**Context:** Needs both ATS-readable application material and a visual portfolio that demonstrates craft.

**Goals**

- Use a readable resume without suppressing design identity.
- Connect every selected project to a deeper case study.
- Control what is public.

**Frustrations**

- Highly visual resumes can parse poorly.
- Conservative templates can feel generic.
- Resume and portfolio content drift apart.

**Typical workflow**

1. Maintain ATS-safe resume content.
2. Use restrained visual customization appropriate to the target.
3. Link project evidence to case studies.
4. Preview parse order and human presentation separately.

**Success criteria**

- A resume that parses cleanly and directs humans to strong work.
- Portfolio and resume project details are consistent.
- Public sharing settings are explicit.

### 9.8 Product Manager: The Cross-Functional Storyteller

**Context:** Impact spans discovery, prioritization, delivery, analytics, leadership, and business outcomes.

**Goals**

- Show ownership and decision quality, not just meetings and artifacts.
- Tailor emphasis across growth, platform, technical, or strategy roles.
- Maintain a reusable bank of product stories.

**Frustrations**

- Generic rewrites overuse vague words such as "led" and "drove."
- Metrics without context can be misleading.
- Cross-functional contributions are difficult to attribute honestly.

**Typical workflow**

1. Capture problem, decision, contribution, collaborators, and outcome.
2. Mark personal contribution separately from team outcome.
3. Select stories for the target product context.
4. Reuse those stories for resume bullets and interviews.

**Success criteria**

- Specific ownership, tradeoffs, and outcomes are visible.
- Team achievements are not misrepresented as individual work.
- Resume and interview stories reinforce each other.

## 10. Jobs To Be Done

### 10.1 Core Functional Job

When I pursue an opportunity, help me choose and communicate the strongest truthful evidence from my career so that I can present a relevant application without rebuilding my story from scratch.

### 10.2 Supporting Jobs

- When my experience changes, help me update it once and understand every affected artifact.
- When I see a score, help me understand exactly what it measures and what action is worth taking.
- When AI suggests a change, help me verify that it is true, relevant, and still sounds like me.
- When I tailor for a job, help me preserve a clear link to the Base Resume and original evidence.
- When I prepare for an interview, help me defend every important resume claim with a real story.
- When I am rejected or progress, help me learn without pretending that one outcome proves why it happened.

### 10.3 Emotional Jobs

- Reduce anxiety caused by not knowing whether the resume is "good enough."
- Replace blank-page uncertainty with a clear next action.
- Preserve confidence without creating false certainty.
- Help users feel ownership rather than dependence on AI.

### 10.4 Social Jobs

- Present a coherent professional identity to recruiters, peers, clients, and mentors.
- Avoid looking generic, inflated, careless, or machine-written.
- Make it easy to ask for useful human feedback on a specific version.

## 11. End-to-End User Journey

| Stage | User question | Primary experience | Moment of truth | Failure recovery |
|---|---|---|---|---|
| Trust and onboarding | What will happen to my data? | Plain-language privacy, scope, and AI-processing explanation | User understands the product before upload | Allow exploration with sample data; do not force social connections |
| Base Resume import | Can you understand what I already have? | Resume upload with supported-format guidance | Original file is preserved and readable | Explain parse failure, support correction, never discard the source |
| Interpretation review | Did you understand me correctly? | Structured review with uncertainty markers | User confirms high-impact facts | Let users edit, reject, or leave uncertain values unresolved |
| First diagnosis | What should I fix first? | Prioritized report with separate quality dimensions | Top actions feel specific and defensible | Show methodology and evidence, not just a score |
| Profile enrichment | What proof am I missing? | Optional GitHub, LinkedIn data, portfolio, project, and certification enrichment | New evidence reduces repeated entry | Keep sources optional and show freshness/provenance |
| Improvement workbench | Can I improve this safely? | Report and editable resume together | One fix changes only the intended content | Preview, undo, compare, and manual-edit fallback |
| Target selection | What does this opportunity require? | Reuse an application JD or add a target | Requirements are separated into required, preferred, and contextual | Let users correct poor JD interpretation |
| Tailoring | Which of my facts matter here? | Select, reorder, and rephrase verified evidence | User can explain why every change was suggested | Never create unsupported experience; label gaps honestly |
| Application package | Are my materials consistent? | Resume, cover letter, and answers share target context | Exact artifact version is attached to the opportunity | Warn about stale or contradictory materials |
| Interview preparation | Can I defend what I submitted? | Questions and story prompts grounded in submitted claims | User practices weak or high-risk claims | Offer evidence review instead of scripted fabrication |
| Outcome capture | What happened and what can I learn? | Low-friction stage and outcome update | User sees patterns across multiple applications | Avoid causal claims from a single outcome |
| Continuous maintenance | What changed since last time? | Freshness reminders and career timeline | Updating one fact shows affected artifacts | Let users defer, archive, or mark facts private |

### 11.1 Time to First Value

**TalentLaunch proposal:** The first session should produce useful value before asking the user to build a complete Career Profile.

The minimum successful first session is:

1. Upload or confirm the Base Resume.
2. Review essential parsed facts.
3. Receive a transparent first report.
4. Apply or manually address one high-confidence improvement.
5. Understand the next best action.

GitHub, LinkedIn, portfolio, applications, and deeper memory should be progressive enrichment, not onboarding requirements.

## 12. Information Architecture

### 12.1 Current Navigation Problem

The current navigation reflects features: Resume, Resume Checker, LinkedIn, GitHub, Applications, and other tools. Users must infer how the pieces relate.

### 12.2 Proposed Product Navigation

**TalentLaunch proposal:** Organize navigation around durable user goals and objects.

| Primary area | Purpose | Key views |
|---|---|---|
| Home | Show current readiness, active opportunities, and next actions | Today, progress, alerts, recent activity |
| Career Profile | Maintain professional facts and evidence | Overview, experience, education, skills, projects, achievements, profiles, timeline |
| Resume | Create and improve resume artifacts | Base Resume, versions, reports, builder, templates, compare |
| Opportunities | Tailor and manage the job-search pipeline | Saved targets, applications, job descriptions, tailored materials, outcomes |
| Practice | Prepare for conversations and interviews | Interview sessions, story bank, pitches, questions |
| Presence | Manage evidence presented outside the resume | GitHub intelligence, LinkedIn intelligence, portfolio, public profile |
| Insights | Understand gaps and progress over time | Skill evidence, career growth, application patterns, goals |
| Settings | Control account, privacy, AI, exports, and billing | Data controls, integrations, plan, accessibility |

On mobile, Home, Career Profile, Resume, Opportunities, and More should be the default information hierarchy.

### 12.3 Contextual Navigation

Primary navigation alone is insufficient. The strongest workflows should be contextual:

- A Report opens the exact Resume Version it analyzed.
- A Resume Version shows the Opportunities that used it.
- An Opportunity shows its job description, tailored resume, application materials, interview preparation, and outcome.
- A Skill shows supporting Evidence Items and where it appears.
- A Career Event shows affected resume versions and artifacts.
- A GitHub project or portfolio item can be promoted into verified resume evidence.

### 12.4 Product Vocabulary

| Preferred term | Meaning | Avoid |
|---|---|---|
| Base Resume | Current general-purpose resume and lineage anchor | Master file, original forever, one-off upload |
| Resume Version | Historical state of the Base Resume | Duplicate resume |
| Tailored Resume | Opportunity-specific artifact | New resume |
| Career Profile | Living professional facts and evidence | AI profile, hidden profile |
| Report | Explainable diagnosis tied to a version and context | ATS verdict, recruiter verdict |
| Readiness | Action-oriented state across explicit dimensions | Hireability |
| Evidence | Source that supports a claim or skill | Proof of employment unless actually verified |
| Opportunity | Job, internship, research role, contract, or target | Job only |
| Suggestion | Reversible proposed change | Automatic correction |

## 13. Product Capability Definition

### 13.1 Career Profile

The Career Profile is the living user-owned representation of professional identity. It includes facts, evidence, goals, presentation preferences, and user-confirmed interpretations.

The Career Profile must:

- distinguish user-entered, parsed, imported, inferred, and generated information;
- preserve source and freshness;
- support private facts that may inform coaching but never appear in artifacts without permission;
- support conflicting or uncertain information without silently choosing one;
- let users correct, archive, export, and delete information;
- show where a fact is currently used.

### 13.2 Base Resume and Versions

The Base Resume is the current general-purpose resume. Updating it creates a new immutable historical version and a new current version.

The user experience should make versioning useful, not administrative:

- show a human-readable change summary;
- compare content and score dimensions;
- identify new, removed, and modified evidence;
- restore by creating a new current version based on the old one, preserving history;
- label versions by meaningful events or goals;
- show which applications and exports used each version.

### 13.3 Resume Report

A report is a diagnosis of one exact resume version under one context. Context may be general readiness, a target role, or a specific job description.

A report must include:

- score dimensions and methodology;
- critical issues separated from optional improvement;
- exact evidence or location for each finding;
- confidence and source;
- before/after preview where a fix exists;
- dismissal or not-applicable controls;
- a change log showing which findings were resolved;
- explicit limitations.

### 13.4 Builder and Editor

The Builder structures content; the Editor changes it. They should feel like one workspace.

The workspace should support:

- structured sections and direct rich-text editing;
- safe reordering and visibility controls;
- a stable page preview;
- ATS-safe defaults with clear design tradeoffs;
- accessible typography and keyboard operation;
- deterministic local fixes and AI-assisted rewrites;
- reversible actions, comparison, and autosave;
- PDF and DOCX export where formatting fidelity is validated;
- user-controlled templates without forcing template selection before content is understood.

### 13.5 Resume Tailoring

Tailoring means selecting, prioritizing, and expressing relevant verified evidence for a target. It does not mean copying the job description or creating missing experience.

The tailoring experience should:

- identify required, preferred, and contextual requirements;
- show exact, semantic, adjacent, and missing evidence separately;
- recommend which existing experiences to emphasize or de-emphasize;
- suggest truthful wording aligned with employer language;
- mark a skill as developing when evidence is incomplete;
- create a Tailored Resume linked to the Base Resume version and Opportunity;
- preserve a visible change rationale.

### 13.6 Job Descriptions and Opportunities

A job description should be captured once and reused across matching, tailoring, cover letters, application answers, and interview preparation.

An Opportunity should answer:

- What does this role appear to require?
- Which verified evidence is strongest?
- What is missing, ambiguous, or risky?
- Which exact resume version and materials were used?
- What is the current stage?
- What outcome did the user report?

### 13.7 GitHub Intelligence

GitHub intelligence is an optional evidence source, not a popularity score.

It may help users:

- identify resume-worthy public projects;
- compare claimed technologies with visible repository languages and descriptions;
- notice stale, incomplete, or poorly presented projects;
- generate truthful summaries from public evidence;
- understand which projects support a target role.

It must not:

- write to repositories from the Resume Operating System;
- treat contribution count as a universal measure of engineering quality;
- penalize private, proprietary, or non-GitHub work;
- infer ownership of team outcomes without user confirmation;
- expose or retain unnecessary repository content.

### 13.8 LinkedIn Intelligence

LinkedIn intelligence is based on user-controlled information. It may use a URL for identity and consistency, a user-owned export, a profile PDF, manually confirmed details, or official APIs where permitted.

It may help users:

- align headline, About, skills, experience, and projects with verified career facts;
- detect contradictions between the current Base Resume and provided LinkedIn data;
- tailor positioning to one or more target roles;
- create an update checklist and copy-ready suggestions.

It must never depend on scraping or claim to inspect private recruiter behavior.

### 13.9 Portfolio

The portfolio is a presentation layer over selected evidence. It should not become a second, inconsistent career database.

Portfolio capabilities should:

- reuse Career Profile projects and achievements;
- support role-specific collections;
- preserve case-study context, contribution, artifacts, and outcomes;
- offer explicit public/private controls;
- identify broken or stale links;
- synchronize shared facts while allowing different narrative depth.

### 13.10 Skills and Evidence

TalentLaunch should present a skill through an evidence ladder:

| Level | Meaning | Example |
|---|---|---|
| Claimed | User says they have the skill | Skill listed without supporting example |
| Observed | The skill appears in a user-owned source | Mentioned in resume or GitHub project description |
| Demonstrated | A specific experience describes use of the skill | Built a service using the skill |
| Outcome-backed | Use is connected to a result, scale, or deliverable | Improved latency, shipped feature, completed research |
| Externally credentialed | A credible external source supports it | Certification, publication, award, verified course |

This ladder is not a ranking of human worth. It communicates the strength of available evidence for an application.

### 13.11 Career Timeline

The Career Timeline should connect work, education, projects, certifications, achievements, learning, applications, and resume updates chronologically.

Its value is to:

- detect stale facts and unexplained contradictions;
- help users remember accomplishments before they disappear;
- show progress rather than only gaps;
- support version comparison and story preparation;
- reveal periods that need explanation without automatically treating them as negative.

### 13.12 AI Career Memory

AI Career Memory is a user-visible, editable set of reusable context. It is not hidden chat history.

Memory may include:

- confirmed career facts and evidence;
- preferred terminology and writing voice;
- career goals and target roles;
- user-dismissed recommendations and reasons;
- privacy and confidentiality constraints;
- verified interview stories;
- user-reported application outcomes.

Memory must be inspectable, correctable, exportable, deletable, and scoped. A user should be able to exclude a fact from generation without deleting the underlying Career Profile record.

## 14. Product Principles

### 14.1 Transparency Before Persuasion

Explain what a score measures, where a finding came from, and what the system cannot know. Never use fear about "bots" to force an upgrade.

### 14.2 User Control Is the Default

No generated change becomes career truth without user confirmation. Suggestions must be reversible. Connections and enrichment sources remain optional.

### 14.3 Accuracy Before Fluency

A plain, accurate statement is better than a polished false one. Unknown metrics remain unknown or become explicit user prompts, never invented numbers.

### 14.4 Evidence Before Keywords

Keywords help retrieval, but unsupported keywords create interview and credibility risk. Recommend placement only when relevant evidence exists.

### 14.5 Separate Facts, Interpretations, and Presentation

- A fact is what the user did or achieved.
- An interpretation is what that fact may demonstrate.
- Presentation is how the fact is expressed for an audience.

The product must never silently turn an interpretation into a fact.

### 14.6 Continuous Improvement Without Score Addiction

Celebrate resolved issues and stronger evidence, not endless numerical optimization. A resume can be ready even when optional suggestions remain.

### 14.7 Privacy by Comprehension

Privacy controls must explain consequences in ordinary language. Users should know what is public, what is private, what reaches an AI provider, and what deletion affects.

### 14.8 Accessible by Default

The product should support keyboard use, screen readers, zoom, reduced motion, sufficient contrast, readable report structure, and non-color-only status indicators. Exported artifacts should preserve reading order where the format supports it.

### 14.9 Global Rules, Local Guidance

Resume conventions vary by country, industry, seniority, and opportunity. TalentLaunch should identify the active context rather than present one cultural norm as universal.

### 14.10 Honest Outcome Language

Use "may improve clarity" or "reduces this parse risk," not "will get you hired." An interview outcome has many causes outside the resume.

## 15. Resume Intelligence and Score Semantics

### 15.1 Score Architecture as a User Experience

This section defines what users should understand, not an implementation formula.

The Resume Report should present:

1. **Overall readiness:** a stable summary for orientation.
2. **Dimension scores:** parseability, completeness, evidence, relevance, credibility, readability, and differentiation.
3. **Confidence:** how reliable the underlying observations are.
4. **Critical blockers:** issues likely to prevent reading or create major contradiction.
5. **Priority improvements:** high-value actions grounded in visible evidence.
6. **Optional polish:** improvements that should not block use.

### 15.2 Score Rules

- A general report and a job-specific report must not be presented as the same score.
- Scores must identify the resume version, target, date, and methodology version.
- Re-running an unchanged resume under the same methodology should produce a stable deterministic core score.
- AI-generated commentary may change without changing the deterministic score.
- Missing data should lower confidence before it automatically lowers quality.
- A user should be able to see why points changed between versions.
- A score threshold must not be described as an employer threshold.

### 15.3 Finding Anatomy

Every finding should contain:

| Element | User-facing purpose |
|---|---|
| Observation | State what the system found |
| Location | Show the exact section, line, or source |
| Meaning | Explain why it may matter |
| Confidence | Distinguish a certain rule from an uncertain inference |
| Suggested action | Offer the smallest useful next step |
| Preview | Show the proposed change before application |
| Verification | Ask for any fact AI cannot know |
| Control | Apply, edit, copy, dismiss, or mark not applicable |

### 15.4 Benchmarking

Peer benchmarking may be used only when the cohort, sample size, date range, and measured property are visible. TalentLaunch should not imply that one user's hidden competitors have a known score.

Acceptable examples:

- "Most resumes in this validated entry-level software cohort include at least one project with outcome evidence."
- "Your current version contains fewer quantified outcomes than your previous version."

Unacceptable examples:

- "You are in the top 5% of candidates" without a defensible comparison set.
- "Recruiters will reject this" based only on a heuristic.

## 16. AI Product Contract

### 16.1 AI Roles

| AI role | Appropriate use | Required safeguard |
|---|---|---|
| Extractor | Interpret resume, JD, or user-owned source into candidate facts | Show uncertainty and allow correction |
| Matcher | Relate verified evidence to target requirements | Cite supporting passages and distinguish missing evidence |
| Rewriter | Improve clarity, concision, and relevance | Preserve facts; preview and verify changes |
| Coach | Ask questions and recommend next actions | Explain rationale; avoid pretending to be a recruiter |
| Summarizer | Create concise views of confirmed information | Preserve provenance and sensitive-data controls |
| Generator | Draft cover letters, answers, portfolio text, or interview prompts | Use only approved facts and mark placeholders |

### 16.2 Suggestion Provenance Labels

Every generated suggestion should have one of these visible states:

- **Directly supported:** every material claim is found in confirmed user evidence.
- **Reframed:** wording changed but factual content is unchanged.
- **Inferred:** a reasonable interpretation exists, but the user must confirm it.
- **Needs detail:** the suggestion contains a placeholder or asks the user for missing context.
- **Unsupported:** the system cannot find evidence and must not add the claim.

### 16.3 User Voice

TalentLaunch should learn user-approved style preferences, not imitate generic executive language.

Users should be able to choose or refine:

- concise versus explanatory;
- direct versus warm;
- technical depth;
- first-language support;
- vocabulary to avoid;
- preferred spelling locale;
- confidentiality constraints.

Voice preferences may shape presentation but never factual content.

### 16.4 AI Memory Contract

Before reusing remembered context, TalentLaunch should be able to answer:

- Who provided or confirmed it?
- When was it last confirmed?
- Which source supports it?
- Is it private, public, or artifact-specific?
- Is it still current?
- Has the user excluded it from any context?

### 16.5 Human Review

Career-center guidance emphasizes tailoring, factual language, readability, and human review. Harvard advises that resumes be specific, active, fact-based, concise, and tailored: [Harvard resume guide](https://careerservices.fas.harvard.edu/resources/create-a-strong-resume/). MIT similarly recommends straightforward ATS-compatible formatting and relevant content while acknowledging that ATS implementations vary: [MIT ATS guidance](https://capd.mit.edu/resources/make-your-resume-ats-friendly/).

**TalentLaunch proposal:** The product should encourage a final self-review and, where available, mentor or career-advisor review. AI completion is not the same as application readiness.

## 17. Competitive Positioning

### 17.1 Category Position

TalentLaunch is not positioned as an AI resume builder. It is positioned as a **career evidence and application operating system**.

### 17.2 Differentiation Pillars

#### Pillar 1: Career Evidence Memory

Competitors commonly remember resume content. TalentLaunch should remember the verified facts, evidence, source, freshness, privacy, and user decisions behind that content.

#### Pillar 2: One Base, Traceable Variants

Every tailored artifact should preserve lineage to the Base Resume and Career Profile. Users should always know what changed, why it changed, and where it was used.

#### Pillar 3: Cross-Source Credibility

GitHub, LinkedIn user data, portfolio work, certifications, and application history should strengthen or challenge resume claims without becoming hidden surveillance.

#### Pillar 4: Explainable, Multi-Dimensional Readiness

TalentLaunch should publish what its dimensions mean and separate parse risk, evidence quality, role relevance, and AI inference.

#### Pillar 5: Improvement Beyond the Document

When evidence is missing, the product should recommend an achievable learning, project, portfolio, or reflection action rather than inserting a keyword.

#### Pillar 6: India-First Early-Career Depth, Globally Adaptable

**TalentLaunch proposal:** The initial product advantage should come from serving students and early-career technical candidates deeply, including projects, internships, coursework, hackathons, placements, and mixed formal/informal experience. Country and industry guidance must remain configurable rather than universal.

### 17.3 What TalentLaunch Should Not Copy

- Template-count competition.
- Hidden or surprising export paywalls.
- Opaque "ATS pass" claims.
- Full-resume one-click rewrites that erase user voice.
- Fabricated metrics or achievements.
- Automated job application at scale.
- LinkedIn scraping or unofficial profile extraction.
- GitHub contribution-count judgments.
- Fear-based messages suggesting one formatting issue guarantees rejection.

### 17.4 Positioning Statement

For people building and changing their careers, TalentLaunch is the career evidence operating system that keeps one trusted professional record and turns it into clear, role-specific resumes, applications, and interview stories. Unlike document-only builders and opaque ATS scorers, TalentLaunch shows the evidence, source, uncertainty, and history behind every recommendation.

## 18. Success Metrics

### 18.1 North Star Metric

**Qualified Application Packets Created (QAPC)**

A Qualified Application Packet is counted when a user:

- has a current verified Base Resume;
- connects a real target role or job description;
- creates a Tailored Resume from verified evidence;
- resolves or explicitly dismisses critical parse and credibility issues;
- attaches or records the exact version for an Opportunity.

This metric measures completed, context-specific value. It does not claim that the application will produce an interview.

### 18.2 Activation Metrics

| Metric | Definition | Why it matters |
|---|---|---|
| Time to first useful report | Time from first product entry to a readable diagnosis | Measures first-session friction |
| Parse-review completion | Share of users who confirm or correct essential extracted facts | Measures trust foundation |
| First improvement completion | Share applying or manually completing one recommendation | Measures actionability |
| Base Resume activation | Share with a current Base Resume after onboarding | Measures foundation adoption |

Initial targets should be set only after a trustworthy baseline is collected. Directionally, the team should optimize the median first useful report toward minutes, not a long profile-completion session.

### 18.3 Resume Quality Metrics

- Reduction in unresolved critical parse issues.
- Increase in evidence-backed claims.
- Increase in target requirements supported by visible evidence.
- Reduction in contradiction and unsupported-claim findings.
- Improvement by dimension between consecutive versions.
- Share of exported resumes that pass TalentLaunch's text-order and extraction validation.
- User-reported accuracy of parsed facts and recommendations.

### 18.4 Engagement and Continuity Metrics

- Base Resume update frequency.
- Resume Version comparison and restore usage.
- Share of applications linked to an exact resume version.
- Reuse rate of an existing JD instead of re-entry.
- GitHub, LinkedIn, or portfolio evidence confirmation rate.
- Career Profile freshness-review completion.
- Thirty-day and ninety-day return rate during an active job search.

### 18.5 AI Quality Metrics

| Metric | Interpretation |
|---|---|
| Suggestion acceptance rate | Whether suggestions are useful enough to consider |
| Edit-after-accept rate | Whether accepted wording still requires user correction |
| Undo rate | Whether changes cause regret or hidden damage |
| Unsupported-claim report rate | Primary truth-preservation guardrail |
| Placeholder completion rate | Whether prompts successfully gather missing evidence |
| Dismissal reason distribution | Whether rules are irrelevant, wrong, unclear, or already resolved |
| Provenance coverage | Share of generated claims with visible supporting evidence |

Acceptance rate alone must not be optimized; highly persuasive but inaccurate suggestions could increase it.

### 18.6 Application and Outcome Metrics

- Tailored Resume creation per saved Opportunity.
- Application packet completion rate.
- Time from saved JD to completed packet.
- Interview preparation started per interviewing Opportunity.
- User-reported application-to-interview conversion rate, with a clear denominator.
- User-reported interview-to-offer conversion rate.
- Outcome capture coverage and confidence.

Outcome comparisons require sufficiently large cohorts and must control for role, experience, market, application source, and time period before product claims are made.

### 18.7 Guardrail Metrics

- Confirmed fabricated-detail incidents.
- Score instability for unchanged inputs.
- Parse accuracy by file type and resume structure.
- Recommendation disparity across demographic proxies where lawful and ethically reviewed.
- Sensitive-information exposure incidents.
- Data export and deletion completion time.
- AI provider failure and degraded-mode rate.
- User complaints about paywall surprise or unavailable export.
- Accessibility defects in core upload, review, edit, and export flows.

## 19. Risks and Assumptions

### 19.1 Risk Register

| Risk | Why it matters | Product response |
|---|---|---|
| False ATS certainty | Users may overfit to an invented universal standard | Publish methodology, dimensions, confidence, and limitations |
| AI fabrication | False achievements create ethical and interview risk | Evidence-constrained generation, placeholders, preview, user confirmation |
| Generic voice | Users become indistinguishable and lose ownership | Learn approved style, offer alternatives, preserve manual editing |
| Keyword stuffing | Higher overlap can reduce readability and credibility | Require context and evidence; cap repetition guidance |
| Parsing errors | Wrong dates or sections can contaminate every artifact | Mandatory review of essential uncertain facts and source retention |
| Stale Career Profile | Old facts create inconsistent applications | Freshness indicators, periodic review, affected-artifact visibility |
| Sensitive data leakage | Resumes may contain personal or confidential information | Minimize collection, explain provider use, redact where possible, support deletion |
| Bias and proxy discrimination | Hiring-related guidance may reproduce unequal patterns | Exclude protected traits from scoring, test rules, audit outcomes, keep humans in control |
| Misleading causal claims | Interview outcomes depend on many factors | Use observational language and adequately powered analysis |
| Source-platform dependency | GitHub, LinkedIn, and job sites change access rules | Keep enrichment optional and user-controlled; degrade gracefully |
| User dependence on scores | Users may chase points rather than stronger evidence | Readiness states, clear completion, optional polish separation |
| International mismatch | Resume norms vary across markets | Ask context, localize guidance, avoid universal photo/length rules |
| Accessibility exclusion | Career tools can block users at a high-stakes moment | Treat core accessibility as a release criterion |
| Cost and model volatility | AI provider changes can alter quality and availability | Keep deterministic core value and disclose degraded generation |
| Recruiter-product expansion | Candidate ranking changes legal and ethical posture | Treat recruiter portal as a separate governed product boundary |

### 19.2 Key Assumptions to Validate

1. Users will accept the Base Resume as the default if updating and versioning are easier than re-uploading.
2. Users value evidence traceability enough to review parsed facts.
3. Separating score dimensions improves trust without overwhelming users.
4. Early-career users can provide meaningful evidence from projects and coursework when prompted well.
5. Opportunity-linked versions reduce application confusion.
6. Users will report outcomes when the update is fast and provides visible learning value.
7. A deterministic scoring core plus AI explanation feels more reliable than an AI-only score.
8. Career Profile enrichment increases reuse across resume, applications, and interviews.

### 19.3 Regulatory Considerations

TalentLaunch currently advises individuals about their own materials rather than selecting candidates for employers. That distinction should remain explicit.

Future recruiter-facing ranking or screening would require a separate legal and risk review. The European Commission classifies AI used in recruitment as high-risk and calls for risk mitigation, data quality, user information, and human oversight: [EU AI Act overview](https://commission.europa.eu/news-and-media/news/ai-act-enters-force-2024-08-01_en). New York City's Local Law 144 imposes bias-audit and notice requirements on covered automated employment decision tools: [NYC AEDT guidance](https://www.nyc.gov/site/dca/about/automated-employment-decision-tools.page).

For personal data, TalentLaunch must track applicable consent, notice, access, correction, deletion, security, and cross-border requirements. India notified the Digital Personal Data Protection Rules in November 2025: [Government of India announcement](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190655&lang=2&reg=3). Legal interpretation belongs to qualified counsel, not this product document.

## 20. Product Sequencing

This is capability sequencing, not an engineering plan.

### Horizon 1: Unify the Foundation

**Objective:** Make the Base Resume and Career Profile the default context everywhere.

- One clear Resume home.
- Base Resume onboarding and update flow.
- User-visible versions, comparison, and restore.
- Unified report lineage.
- Application JD reuse.
- Visible source, confidence, and suggestion provenance.
- Clear ATS methodology and claims.

**Exit condition:** A user can move from Base Resume to report, improvement, tailored version, application, and history without re-uploading or losing lineage.

### Horizon 2: Build the Evidence System

**Objective:** Turn career facts into reusable, source-aware evidence.

- Career Profile review.
- Evidence ladder for skills and claims.
- Read-only GitHub enrichment.
- User-controlled LinkedIn enrichment.
- Portfolio and project evidence.
- Career Timeline and freshness.
- Application-to-version mapping.

**Exit condition:** The user can identify where every important claim came from and where it is used.

### Horizon 3: Close the Career Loop

**Objective:** Learn from real targets and user-reported outcomes.

- Tailoring based on verified evidence.
- Application packet consistency.
- Interview story bank tied to claims.
- Low-friction outcome capture.
- Longitudinal improvement insights.
- Goal and skill-development recommendations.

**Exit condition:** The product helps the user improve both presentation and underlying evidence over multiple opportunities.

### Horizon 4: Expand Carefully

**Objective:** Extend the verified Career Profile into adjacent career products.

- AI Career Coach.
- AI Interview Coach with practice history.
- Portfolio Builder.
- Skill Graph and learning pathways.
- Career Timeline visualization.
- Coach, university, or team collaboration.
- An independently governed recruiter experience, only if strategically justified.

## 21. Future Expansion

### 21.1 AI Career Coach

The coach should use goals, evidence, opportunity patterns, and user-approved memory to recommend the next best action. It should distinguish:

- presentation gaps that can be fixed now;
- evidence gaps requiring a project, course, or experience;
- market gaps that may require a different target;
- confidence gaps that benefit from practice or human feedback.

### 21.2 AI Interview Coach

Interview preparation should grow from static questions into repeated practice grounded in the exact application packet.

Future value includes:

- claim-specific questions;
- behavioral story retrieval;
- answer evidence checks;
- role-specific follow-ups;
- progress across sessions;
- user-controlled voice or video practice;
- clear separation between communication coaching and hiring prediction.

### 21.3 AI Portfolio Builder

The Portfolio Builder should turn selected evidence into public case studies without creating a second source of truth.

It should support:

- project context, role, contribution, process, artifacts, and outcome;
- confidentiality-safe versions;
- role-specific collections;
- public/private and password controls;
- resume-to-portfolio consistency checks.

### 21.4 Skill Graph

The Skill Graph should represent relationships among skills, evidence, roles, and learning goals. It should show why a connection exists and avoid implying proficiency solely from co-occurrence.

Potential value:

- normalize synonyms without erasing user language;
- show direct, adjacent, and developing skills;
- connect skills to evidence and target roles;
- suggest realistic next evidence;
- make skill decay and freshness visible where relevant.

### 21.5 Career Timeline

The Career Timeline can become a reflective product that helps users capture achievements when they happen, understand transitions, and prepare coherent stories. It should celebrate learning and progress, not treat every gap as a defect.

### 21.6 Recruiter Portal

A recruiter portal is not a simple extension of the candidate product. It creates a new customer, power relationship, regulatory posture, and risk profile.

If pursued, it should require:

- explicit candidate consent and visibility;
- separate governance and legal review;
- no hidden reuse of candidate coaching data;
- transparent criteria and human oversight;
- bias and accessibility audits;
- candidate correction and opt-out paths;
- strict separation between advice given to a candidate and ranking shown to an employer.

### 21.7 Team and Institution Features

Universities, career centers, bootcamps, coaches, and workforce programs may benefit from:

- consent-based review workflows;
- comments on specific versions;
- cohort-level curriculum insights without exposing private resume content;
- organization-specific rubrics with visible methodology;
- advisor handoff and follow-up;
- aggregate outcomes with minimum cohort sizes and privacy protection.

## 22. Decisions, Open Questions, and Phase 0 Exit

### 22.1 Decisions Established Here

1. TalentLaunch is a career evidence and application operating system, not a resume-builder clone.
2. The Base Resume is the onboarding foundation and version lineage anchor.
3. The Career Profile becomes the living source of confirmed professional truth.
4. Opportunities consume evidence; they do not create separate biographies.
5. Resume quality is multi-dimensional and cannot be reduced to a universal ATS score.
6. Stable scoring and generative advice are distinct product responsibilities.
7. AI changes require evidence, provenance, preview, verification, and user control.
8. GitHub intelligence is read-only within Resume OS.
9. LinkedIn intelligence is user-controlled and never scraping-dependent.
10. Application and interview artifacts remain linked to the exact resume version used.
11. Outcome data is observational and must not be presented as causal without sufficient evidence.
12. Recruiter-facing decision support is a separate future product boundary.

### 22.2 Open Product Questions for Later Validation

These questions do not block Phase 0. They should be resolved through user research and prototype testing before the affected capability is finalized.

1. Which Career Profile review pattern produces trust without turning onboarding into data entry?
2. How many score dimensions can early-career users understand at a glance?
3. Should a Base Resume update automatically identify potentially stale tailored resumes, or only show an advisory?
4. Which version-comparison views are most useful: content diff, score diff, evidence diff, or application outcome?
5. How should users mark confidential evidence that may inform private coaching but never appear in generated artifacts?
6. What is the clearest language for exact, semantic, adjacent, and unsupported skill matches?
7. Which outcome prompts generate useful data without burdening or discouraging rejected users?
8. How should country-specific resume conventions be selected and explained?
9. What collaboration permissions do students, mentors, and career advisors actually need?
10. Which product capabilities belong in the free trust-building layer versus paid acceleration?

### 22.3 Required Research Before Phase 1

- Interview at least five users from the primary early-career segment and three from secondary personas.
- Observe users interpreting the current checker report without explanation.
- Test whether users understand Base Resume versus Tailored Resume.
- Test the proposed score dimensions and confidence language.
- Inventory all current product surfaces that request a resume or job description.
- Validate privacy expectations for AI processing, GitHub, LinkedIn, and public portfolios.
- Define the initial country and role contexts TalentLaunch will support explicitly.

### 22.4 Phase 0 Exit Criteria

Phase 0 is complete when founders and product leadership approve:

- the mission, vision, positioning, and product boundaries;
- the Career Profile, Base Resume, Resume Version, Report, Evidence, and Opportunity concepts;
- the core journey and proposed information architecture;
- the score and AI product contracts;
- the success metrics and guardrails;
- the Horizon 1 product objective;
- the open questions that require user research rather than assumption.

After approval, Phase 1 may define the Resume Foundation and Data Architecture. Phase 1 must preserve the concepts and boundaries in this document while specifying technical representations, lifecycle rules, permissions, migrations, and interfaces separately.

## Appendix A: Research Source Index

### Product Sources

- [Enhancv resume builder](https://enhancv.com/)
- [Enhancv resume checker](https://enhancv.com/resources/resume-checker/)
- [Teal resume builder](https://www.tealhq.com/tools/resume-builder)
- [Teal job matching and content selection](https://help.tealhq.com/en/articles/9923251-using-job-matching-resume-curation)
- [Rezi resume builder](https://www.rezi.ai/)
- [Rezi keyword targeting](https://www.rezi.ai/rezi-docs/ai-keyword-targeting-explained)
- [Resume.io getting started](https://help.resume.io/en/articles/3785920)
- [Kickresume ATS checker overview](https://www.kickresume.com/en/help-center/best-ats-resume-checkers/)
- [FlowCV](https://flowcv.com/)
- [Reactive Resume](https://v4.rxresu.me/)
- [Reactive Resume public sharing](https://docs.rxresu.me/guides/sharing-your-resume-publicly)
- [Novoresume](https://novoresume.com/)
- [VisualCV](https://www.visualcv.com/)
- [Zety resume checker](https://zety.com/resume-check)

### ATS and Hiring-System Sources

- [Greenhouse unsuccessful resume parsing](https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse)
- [Greenhouse Talent Matching data and explainability](https://support.greenhouse.io/hc/en-us/articles/41131616864283-Talent-Matching-Data-Processing-FAQ)
- [Lever resume parsing](https://help.lever.co/hc/en-us/articles/20087345054749-Understanding-Resume-Parsing)
- [Lever candidate search](https://help.lever.co/hc/en-us/articles/20087317030685-Searching-the-database-for-candidates)
- [Ashby candidate search](https://docs.ashbyhq.com/candidate-search)
- [Ashby structured education history](https://www.ashbyhq.com/product-updates/collect-and-search-candidate-education-history)
- [Workday ATS overview](https://www.workday.com/en-us/topics/hr/applicant-tracking-system.html)

### Career Guidance Sources

- [Harvard guide to creating a strong resume](https://careerservices.fas.harvard.edu/resources/create-a-strong-resume/)
- [Harvard guidance for using AI in resumes](https://careerservices.fas.harvard.edu/ai-resumes-and-cover-letters/)
- [MIT guide for first-year resumes](https://capd.mit.edu/blog/2023/09/01/enhance-your-resume-a-guide-for-first-year-undergraduates/)
- [MIT ATS guidance](https://capd.mit.edu/resources/make-your-resume-ats-friendly/)
- [Stanford brief resume guide](https://careered.stanford.edu/sites/g/files/sbiybj22801/files/media/file/developing_your_resume_handout.pdf)

### Research and Standards Sources

- [SkillSpan: Hard and Soft Skill Extraction from English Job Postings](https://aclanthology.org/2022.naacl-main.366/)
- [ConFit: Improving Resume-Job Matching](https://arxiv.org/abs/2401.16349)
- [ConFit v2](https://aclanthology.org/2025.findings-acl.661/)
- [Human and LLM-Based Resume Matching](https://aclanthology.org/2025.findings-naacl.270/)
- [ESCO occupation and skill classification](https://esco.ec.europa.eu/en/classification/occupation_main)
- [NIST AI Risk Management Framework](https://www.nist.gov/itl/ai-risk-management-framework)
- [European Commission AI Act overview](https://commission.europa.eu/news-and-media/news/ai-act-enters-force-2024-08-01_en)
- [NYC Automated Employment Decision Tools guidance](https://www.nyc.gov/site/dca/about/automated-employment-decision-tools.page)
- [Government of India DPDP Rules announcement](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190655&lang=2&reg=3)

## Appendix B: Product Review Checklist

Every future Resume OS feature proposal should answer yes to these questions before implementation begins.

1. Does it reuse the Career Profile or Base Resume instead of asking for duplicate input?
2. Does it preserve version and source lineage?
3. Does it distinguish facts, interpretations, and presentation?
4. Can the user inspect and correct what the system believes?
5. Does every generated claim have evidence or a visible verification prompt?
6. Is the recommendation explainable in ordinary language?
7. Is the action reversible?
8. Does it avoid scraping, hidden surveillance, and unnecessary data collection?
9. Does it work without claiming universal ATS behavior or hiring prediction?
10. Does it support the user's next real career action rather than merely increasing engagement?
11. Are accessibility and privacy part of the core flow?
12. Is success measurable without misleading causal claims?

If a proposal fails these questions, it is not ready to become part of the Resume Operating System.
