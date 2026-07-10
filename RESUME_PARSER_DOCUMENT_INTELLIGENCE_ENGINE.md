# TalentLaunch Resume Parser and Document Intelligence Engine

## Phase 2 Technical Blueprint

| Field | Value |
|---|---|
| Status | Proposed architecture and quality specification |
| Last updated | July 10, 2026 |
| Product source | `RESUME_OPERATING_SYSTEM_PRODUCT_DEFINITION.md` |
| Foundation source | `RESUME_FOUNDATION_CORE_ARCHITECTURE.md` |
| Scope | Secure document ingestion, layout/OCR, resume understanding, normalization, confidence, provenance, evaluation, and downstream contracts |
| Explicit non-goal | This document contains no implementation code and does not select a production model before a TalentLaunch benchmark |

The Resume Parser is the interpretation boundary between an untrusted file and TalentLaunch's canonical professional record. Its job is not to produce a convincing block of text. Its job is to recover structure and meaning without inventing facts, preserve where every extracted value came from, expose uncertainty, and produce a candidate Resume JSON document that a user or deterministic policy can safely accept into version history.

This document inherits all locked Phase 0 and Phase 1 decisions. The first accepted resume creates Base Resume Version 1. Ready versions are immutable. GitHub intelligence is read-only. LinkedIn data comes only from a URL, user-provided data/export, or an official API. AI is an enrichment layer and cannot silently become the source of truth.

## Evidence Legend

- **Research observation** means a conclusion supported by public papers, standards, vendor documentation, or official ATS documentation.
- **Current product observation** means a conclusion from the TalentLaunch codebase reviewed on July 10, 2026.
- **TalentLaunch decision** means an original architecture choice for this product.
- Vendor accuracy claims are not accepted as TalentLaunch evidence until reproduced on the TalentLaunch benchmark.

## 1. Executive Decisions

### 1.1 Parsing is a layered evidence pipeline

**TalentLaunch decision:** The production engine is hybrid and multi-stage:

1. deterministic file and content validation;
2. native format extraction when structure is available;
3. selective OCR only where a usable text layer is absent or unreliable;
4. layout and reading-order reconstruction;
5. section, entity, relation, and timeline extraction;
6. taxonomy-backed normalization;
7. bounded model/LLM arbitration for unresolved ambiguity;
8. canonical Resume JSON generation, validation, and calibrated confidence;
9. user review when uncertainty affects important facts.

No single LLM, OCR engine, regex set, or cloud API is the parser. Each stage produces inspectable evidence and can be evaluated or replaced independently.

### 1.2 Preserve a lossless document representation before semantic normalization

Flattening a two-column PDF to text destroys relationships that cannot be recovered reliably later. The engine therefore creates a **Document Intelligence Representation (DIR)** containing pages, regions, lines, tokens, coordinates, styles, links, list/table relationships, reading-order edges, source method, and per-element confidence.

The DIR is parser-facing and loss-preserving. Canonical Resume JSON is product-facing and semantic. Keeping them separate prevents PDF coordinates from polluting the Resume domain while allowing every canonical field to link back to exact source spans.

### 1.3 Native structure wins when trustworthy

DOCX paragraphs, lists, tables, styles, and hyperlink relationships are more reliable than rasterizing the document and applying OCR. A text-based PDF's glyph positions are normally more accurate than OCR. Structured JSON/CSV/XML imports are more reliable than visual parsing. OCR is a fallback per page or region, not the universal first step.

### 1.4 Confidence is calibrated and decomposable

A confidence value must estimate observed correctness on a held-out corpus. Raw neural softmax or LLM self-confidence does not satisfy that requirement. Research has shown that modern neural networks can be poorly calibrated; post-hoc approaches such as temperature scaling can improve calibration ([Guo et al., 2017](https://arxiv.org/abs/1706.04599)).

Each field retains component confidences for source extraction, layout assignment, entity classification, relation attachment, and normalization. The displayed field confidence is a calibrated estimate based on the relevant components and conflict signals. Important ambiguities are surfaced instead of averaged away.

### 1.5 AI proposes; deterministic evidence and users decide

LLM/VLM output is useful for difficult section labels, organization/title separation, custom sections, and semantic annotations. It is not permitted to create a date, metric, employer, credential, technology, team size, or outcome absent from source evidence. AI-proposed values include source references and remain candidates until thresholds or user confirmation allow acceptance.

### 1.6 The knowledge graph is a derived projection

The canonical resume version remains the source of truth. The Resume Knowledge Graph is a rebuildable projection of people, roles, organizations, projects, skills, achievements, credentials, and time intervals. Start with relational node/edge tables in PostgreSQL. Adopt a dedicated graph database only when measured multi-hop workloads cannot meet their SLOs.

### 1.7 Quality is benchmark-gated

No provider or model is selected from demos or generic benchmark claims. TalentLaunch will maintain a privacy-safe, versioned corpus representing its users, formats, languages, templates, and failure modes. Parser releases are gated by end-to-end field accuracy, reading order, calibration, correction time, security, latency, and regression performance.

## 2. Current TalentLaunch Parser Baseline

### 2.1 What exists

**Current product observation:** TalentLaunch currently has a deterministic and useful MVP parser:

- `src/lib/extract.ts` accepts files up to 5 MB, verifies a PDF/ZIP signature, extracts PDF text through `unpdf`, and extracts DOCX raw text through `mammoth`.
- `src/lib/resume-parse.ts` uses text heuristics for contact information, common headings, bullets, action verbs, metrics, dates, and word count.
- `src/lib/resume-structured.ts` derives experience entries, a small date-range model, skill strings, graduation year, and timeline findings.
- `src/lib/resume-links.ts` normalizes LinkedIn and GitHub URLs with useful reserved-path and username validation.
- `src/lib/skill-match.ts` provides boundary-aware matching that avoids errors such as `R` inside ordinary words or `Java` inside `JavaScript`.
- `src/lib/linkedin-export.ts` parses bounded, user-owned LinkedIn CSV archives and avoids scraping.
- The checker, GitHub scan, application intelligence, interview flow, admin tools, and Base Resume persistence all consume these outputs.
- Tests cover common sections, links, date ranges, skill-boundary edge cases, basic timeline behavior, and checker integration.

These components should remain as a deterministic compatibility layer during migration. They are not thrown away before the new parser proves parity.

### 2.2 What is missing

| Gap | Consequence | Phase 2 response |
|---|---|---|
| Extracted text has no page geometry | Multi-column and sidebar content can be interleaved | Loss-preserving DIR and layout graph |
| No OCR/page-quality routing | Scanned or image-heavy resumes become blank or incomplete | Per-page diagnostics and selective OCR |
| Section parser depends on short known headings | Custom, multilingual, visual, or collapsed headings are missed | Hybrid visual, lexical, sequence, and arbitration model |
| Contact/entity extraction is mostly regex | Organizations, roles, institutions, credentials, and relations are unstructured | Section-aware NER plus relation extraction |
| Skills are strings, not taxonomy-linked entities | Alias, version, category, and emerging-skill behavior is inconsistent | Versioned skill intelligence layer |
| Date ranges are detached from robust entry identity | Promotions, education, projects, and multi-role organizations are unreliable | Relation-aware interval and career timeline model |
| No calibrated confidence or source bounding boxes | Users cannot inspect or correct uncertain facts | Field-level provenance, confidence, and parse-review contract |
| Base Resume row embeds parse/report/scan state | Parser retries and version lineage are coupled | Phase 1 analysis/version/file separation |
| LLM receives flattened text | It cannot reliably reason about source layout and may overreach | Bounded structured context from DIR/canonical candidates |
| Tests use a small hand-authored text set | Regressions on visual, multilingual, and template diversity are invisible | Golden corpus and stage-level evaluation suite |

### 2.3 Current behaviors that must change carefully

- Employment overlap is an observation, not automatically an error. Concurrent study, contract work, volunteering, internships, and leadership roles are common.
- A career gap is not a credibility failure. The parser may identify an interval but must not penalize or speculate about its cause.
- A number in a bullet is not automatically business impact; it may be a version, date, port, model name, or count without an outcome relation.
- A listed soft skill is a claim, while behavior in an achievement may be supporting evidence. The parser must represent that distinction.
- URL reachability is not profile ownership or factual verification.

## 3. Research Synthesis

### 3.1 Document understanding is multimodal

**Research observation:** Modern document intelligence systems retain text, geometry, and visual signals. LayoutLMv3 jointly learns text and image representations and reports strong results across document understanding and layout tasks ([LayoutLMv3](https://arxiv.org/abs/2204.08387)). Microsoft Document Intelligence returns paragraph roles, bounding polygons, words, tables, and confidence rather than plain text only ([Microsoft layout model](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/prebuilt/layout?view=doc-intel-4.0.0)). Google similarly describes layout parsing as preserving heading, list, table, figure, and hierarchical relationships ([Google Document AI layout parser](https://docs.cloud.google.com/document-ai/docs/layout-parse-chunk)).

**TalentLaunch decision:** Preserve native and visual signals in DIR and defer semantic collapse until reading order and region relationships are resolved.

### 3.2 General layout datasets do not replace a resume corpus

**Research observation:** DocLayNet contains 80,863 human-annotated pages across varied document sources and reports that models trained on more homogeneous scientific-document datasets generalize less robustly. It also shows meaningful human disagreement on complex layouts ([DocLayNet](https://arxiv.org/abs/2206.01062)).

**TalentLaunch decision:** General document models are a starting point, not proof of resume accuracy. Fine-tuning and evaluation require resume-specific headings, sidebars, timelines, icon contacts, dense one-page layouts, Indian education patterns, early-career projects, and multilingual names.

### 3.3 Resume parsing remains an empirical problem

**Research observation:** ResumeBench evaluates models across 2,500 synthetic resumes, 50 templates, 30 career fields, and 5 languages, and reports large variation plus cross-lingual structural challenges even among strong LLMs ([ResumeBench](https://aclanthology.org/2025.emnlp-main.1626/)). Earlier resume NER and BERT work also treats parsing as domain information extraction rather than generic summarization.

**TalentLaunch decision:** Use LLMs only behind a benchmarked adapter, schema validation, evidence requirements, and a non-LLM fallback. JSON-shaped output alone does not establish semantic correctness.

### 3.4 Skills require extraction and linking

**Research observation:** SkillSpan separates hard- and soft-skill span extraction and reports that domain-adapted models outperform generic baselines on its annotated job-market corpus ([SkillSpan](https://arxiv.org/abs/2204.12811)). ESCO supplies a multilingual classification of occupations and skills; O*NET supplies occupational, task, knowledge, and technology data with versioned releases.

**TalentLaunch decision:** First identify the exact source span, then link it to zero or more canonical skill candidates. Do not force every term into a taxonomy. Use ESCO and O*NET as attributed external foundations plus a versioned TalentLaunch technology overlay for fast-moving tools and India-specific education/career vocabulary.

### 3.5 ATS products are not one universal parser

**Research observation:** Official ATS documentation exposes different capabilities and input constraints. Greenhouse accepts DOC, DOCX, PDF, RTF, and TXT for candidate uploads ([Greenhouse formats](https://support.greenhouse.io/hc/en-us/articles/360052218132-Supported-formats-for-resumes-cover-letters-and-other-candidate-uploads)). Lever documents parsing for Word, PDF, RTF, HTML, WordPerfect, and ODF, while warning that image-only files are not parseable in its flow ([Lever parsing](https://help.lever.co/hc/en-us/articles/20087345054749-Understanding-Resume-Parsing)).

**TalentLaunch decision:** Do not claim to reproduce a proprietary ATS or promise one universal ATS score. Provide transparent parseability diagnostics, an ATS interoperability profile, and tested export/read-order checks across representative parsers where lawful and feasible.

## 4. System Context

```mermaid
flowchart LR
    Upload["Quarantined Resume File"] --> Router["Document Router"]
    Router --> Native["Native Format Extractors"]
    Router --> OCR["Selective OCR and Image Preprocessing"]
    Native --> DIR["Document Intelligence Representation"]
    OCR --> DIR
    DIR --> Layout["Layout and Reading Order"]
    Layout --> Sections["Section Segmentation"]
    Sections --> Entities["Entity and Relation Extraction"]
    Entities --> Skills["Skill and Taxonomy Linking"]
    Entities --> Timeline["Timeline Reconstruction"]
    Entities --> Semantics["Achievement and Evidence Signals"]
    Skills --> Canonical["Candidate Canonical Resume JSON"]
    Timeline --> Canonical
    Semantics --> Canonical
    Canonical --> Validate["Validation and Confidence Calibration"]
    Validate -->|High confidence| Version["Version Service"]
    Validate -->|Ambiguous| Review["User Parse Review"]
    Review --> Version
    Canonical --> Graph["Derived Resume Knowledge Graph"]
```

The Parser Service owns parsing executions, DIR, parser-stage results, provenance, and parse validation. It does not own ready Resume Version mutation, report scores, user entitlements, external GitHub truth, or application state.

## 5. Complete Resume Parsing Pipeline

### 5.1 Stage catalog

| Stage | Purpose | Primary output | Failure behavior |
|---|---|---|---|
| 1. Intake | Bind authenticated upload/file, operation, and parser policy | Parse job with file/version intent | Reject unauthorized or missing file |
| 2. Security validation | Verify clean file status, signature, size, encryption, archive limits, and allowed type | Accepted parser input | Block parsing; retain safe rejection reason |
| 3. Format identification | Detect actual container/type independently of filename | Format adapter and confidence | Quarantine mismatch or route safe converter |
| 4. Native extraction | Read text, styles, lists, tables, links, and coordinates available from source | Native document observations | Continue with partial result or alternate adapter |
| 5. Page diagnostics | Measure text coverage, glyph quality, image coverage, rotation, noise, and language | Per-page route decision | Mark page unreadable if no safe path |
| 6. Image preprocessing | Deskew, orient, denoise, normalize contrast, and render bounded pages | Clean page images and transforms | Preserve original; retry alternate bounded settings |
| 7. Selective OCR | Recognize words only on pages/regions requiring OCR | Tokens, polygons, OCR confidence | Keep native/partial text and page issue |
| 8. Layout detection | Identify headers, footers, text blocks, columns, sidebars, tables, lists, figures, separators | Region graph | Fall back to conservative line order with low confidence |
| 9. Reading order | Determine block/line order within and across regions/pages | Directed reading-order graph | Preserve alternatives and ambiguity |
| 10. Document IR assembly | Merge native and OCR evidence without duplicates | Versioned DIR | Do not proceed if source mapping is impossible |
| 11. Language/script detection | Determine document and regional language/script | Language profile | Use multilingual/fallback model or request review |
| 12. Section detection | Segment and classify canonical/custom sections | Ordered section candidates | Preserve custom/unknown section rather than drop |
| 13. Entry segmentation | Group lines into experience, education, project, and other entries | Stable entry candidates | Preserve ungrouped source blocks with issue |
| 14. Entity extraction | Detect contact, names, organizations, roles, institutions, credentials, skills, dates, metrics, URLs | Entity candidates with spans/confidence | Use deterministic subset and flag unresolved |
| 15. Relation extraction | Attach dates, organizations, roles, bullets, links, metrics, and skills to correct entries | Typed relation candidates | Retain entities but mark unattached/ambiguous |
| 16. Normalization | Normalize phones, URLs, dates, locations, titles, degrees, organizations, and controlled values | Canonical value candidates | Preserve raw text; normalization may be null |
| 17. Skill intelligence | Link skill spans to taxonomy/aliases and versions | Skill mentions and canonical links | Keep unresolved raw skill candidate |
| 18. Timeline reconstruction | Build intervals, overlaps, promotions, and progression observations | Career timeline candidates | No invented endpoints; uncertain intervals remain partial |
| 19. Project intelligence | Group project role, technology, links, metrics, and outcomes | Project objects and relations | Preserve project text and unresolved links |
| 20. Semantic annotation | Identify actions, ownership, leadership evidence, impact, collaboration, and technical depth | Evidence-linked annotations | Annotation absence does not change source facts |
| 21. Knowledge graph projection | Build typed nodes/edges from accepted candidates | Rebuildable version graph | Skip low-confidence inferred edges |
| 22. Canonical generation | Map accepted candidates to Phase 1 Resume JSON | Candidate canonical document | Schema errors block readiness, not source retention |
| 23. Validation | Run schema, referential, semantic, conflict, and quality checks | Issues and readiness recommendation | Produce partial result and review plan |
| 24. Confidence calibration | Convert stage/model signals into measured field correctness estimates | Calibrated confidence and ambiguity set | Unknown model/domain yields conservative confidence |
| 25. Persistence | Store parse execution, DIR reference, candidate JSON, issues, provenance, hashes, and model manifest | Immutable parse result | Reconcile idempotently after transient DB/storage failure |
| 26. Version handoff | Ask Version Service to create `ready` or `needs_review` candidate | Version transition/event | Parser never advances current pointer independently |

### 5.2 Routing, not one expensive path

The router selects the lowest-cost path that can meet quality:

- **Structured path:** JSON Resume, Europass JSON/XML, or LinkedIn user export maps directly through schema adapters and validation.
- **Native path:** DOCX, HTML, Markdown, ODT, RTF, and text-based PDFs retain native hierarchy/styles/links.
- **Layout path:** Visually complex text PDFs add layout detection and reading-order reconstruction.
- **OCR path:** Scanned pages and image-only regions add image preprocessing and OCR.
- **Arbitration path:** Only ambiguous sections/entities/relations receive a bounded domain model or LLM comparison.

The path can differ per page. A PDF with one scanned certificate image and one native-text resume page should not OCR both pages.

### 5.3 Stage manifest

Every parse result records:

- parser pipeline version and policy version;
- adapter, OCR, layout, NLP, taxonomy, calibration, and arbitration versions;
- model licenses/checksums and runtime configuration identity;
- page/region routing decisions and latency;
- source file/document hashes;
- language profile;
- warnings, retries, and partial-stage outcomes;
- deterministic versus model-assisted fields;
- cost units without storing sensitive provider prompts in logs.

This manifest makes regression analysis and reparsing decisions possible.

## 6. Supported Input Formats

### 6.1 Support tiers

| Tier | Formats | Product commitment |
|---|---|---|
| Tier A | PDF, DOCX | Full layout/provenance quality, benchmark release gate, primary user flow |
| Tier B | TXT, Markdown, HTML, ODT, JSON Resume, Europass structured export, LinkedIn user archive | Supported through native/structured adapters with format-specific fidelity |
| Tier C | DOC, RTF, Europass PDF, other legacy office variants | Safe conversion/extraction, lower layout guarantee, explicit review when needed |
| Future adapter | Additional images, Pages, LaTeX, HR Open Standards, regional career formats | Added through versioned adapter contract and corpus before general availability |

Design support does not mean every format launches simultaneously. Tier A should reach quality gates first; Tier B and C adapters can ship independently without changing canonical output.

### 6.2 Format handling matrix

| Format | Preferred extraction | Special handling | Important limitations |
|---|---|---|---|
| Native-text PDF | Text/glyphs, coordinates, annotations, fonts, page objects | Detect columns, repeated headers/footers, vector separators, actual hyperlink targets | PDF object order may not equal human reading order; text may be outlines or fragmented glyphs |
| Scanned PDF | Render page, orient/deskew, OCR, layout detection | Per-page language and quality routing; compare any hidden text layer with OCR | OCR errors and low-resolution scans require review |
| Hybrid PDF | Native regions plus OCR for image-only regions | Deduplicate overlapping native/OCR tokens by geometry and text similarity | Conflicting text layers need provenance-based selection |
| DOCX | OOXML paragraphs, styles, lists, tables, sections, headers, footers, hyperlinks, drawings | Preserve list levels and table cells; inspect embedded text boxes/images safely | Visual placement can differ across renderers; macros are not supported |
| DOC | Isolated legacy parser or conversion to DOCX/PDF | Disable macros/network; record converter version and fidelity warning | Legacy binary structure and conversion can lose layout; Tier C |
| RTF | Safe RTF parser retaining paragraphs and basic formatting | Bound controls, nesting, objects, and decoded text size | Rich layout/text boxes may degrade |
| TXT | Encoding detection and line structure | Preserve lines, bullets, whitespace groups | No visual hierarchy beyond text cues |
| Markdown | Parse headings, lists, links, emphasis, and text | Disable raw executable HTML; preserve source positions | Custom extensions require explicit policy |
| HTML | Sanitized offline DOM and CSS-independent block semantics | Remove script/style execution, remote fetches, forms, and hidden content; inspect links | Pixel-perfect browser layout is not canonical structure |
| ODT | ODF XML, styles, lists, tables, and links | ZIP path/decompression limits; safe XML parsing | Less consistent producer behavior; Tier B |
| JSON Resume | Validate declared schema, then map fields and preserve source version | Import extension namespace safely | Community schema differs from TalentLaunch provenance/version requirements |
| Europass | Prefer supported JSON/XML/portable structured data; PDF fallback | Map education, language proficiency, credentials, and personal fields with privacy policy | Versions vary; do not assume all PDFs embed structured data |
| LinkedIn export | Parse only user-owned official archive categories | Map profile, positions, education, skills, projects, certifications with source snapshot | No scraping; missing categories mean unknown, not empty professional history |

Apache Tika demonstrates broad support across PDF, Office, ODF, RTF, text, and HTML through format-specific parsers ([Apache Tika formats](https://tika.apache.org/2.9.2/formats.html)). It is a candidate for isolated legacy-format breadth, not a reason to route every resume through a JVM service.

### 6.3 Images, icons, and embedded media

- Small icons near text are classified as decorative/contact cues; the text or hyperlink target remains the extracted value.
- PDF and DOCX hyperlink annotations are inspected even when visible text is only an icon.
- Embedded profile photos are stored as asset candidates only when user policy allows; they are not required in ATS-safe canonical content.
- Images containing essential resume text trigger bounded region OCR.
- Decorative backgrounds, logos, and separators influence layout but do not become semantic resume content.
- QR codes are decoded only in a sandbox, represented as untrusted URL candidates, and never opened automatically.

### 6.4 Tables and text boxes

Tables are represented structurally before deciding their semantic role. Education tables, skill grids, and timeline tables map to entries only after row/column relationships are understood. A table is not flattened row-major if that would attach one date to another role.

Text boxes and sidebars become independent regions in DIR. Their reading order is inferred from headings, alignment, and region purpose rather than raw object order.

## 7. Document Intelligence Representation

### 7.1 Purpose

DIR is an immutable parser artifact between file extraction and Resume JSON. It preserves enough information to:

- reproduce what the parser saw;
- debug reading-order and attachment errors;
- show the user the source of a field;
- re-run later semantic models without re-extracting the file;
- compare extractors or OCR engines;
- generate a parse-quality/ATS-readability preview;
- create training annotations without exposing unrelated account data.

### 7.2 DIR hierarchy

| Object | Required information |
|---|---|
| Document | DIR schema version, source file/hash, adapter manifest, page count, language profile, global warnings |
| Page | Number, width/height, rotation, render transform, native/OCR coverage, quality diagnostics |
| Region | Stable ID, type candidate, polygon, column/zone, parent region, confidence, detector |
| Block | Stable ID, region, semantic/layout role candidates, polygon, style summary, source order |
| Line | Stable ID, block, polygon/baseline, text, style, confidence, source method |
| Token | Stable ID, line, text, normalized text, polygon, offsets, language/script, OCR/native confidence |
| Link | Visible span/region, actual target, normalized candidate, relationship source |
| List | List ID, item blocks, marker type, nesting depth, continuation flags |
| Table | Rows, columns, cells, spans, polygons, header candidates, cell reading order |
| Figure/Image | Polygon, type, OCR-needed flag, asset reference, alt/description candidate |
| Reading edge | From block, to block, relation, score, algorithm, conflict group |
| Source span | File/page/region/line/token IDs, offsets, polygon union, extraction method |

### 7.3 Coordinate rules

Coordinates are normalized to a consistent page coordinate system while retaining the transform back to source coordinates. Polygons are preferred to only rectangles because rotated or skewed text may not be axis-aligned. All semantic source references can resolve to a page and visible highlight.

### 7.4 Native/OCR evidence fusion

When native and OCR tokens overlap:

1. align tokens by polygon intersection, normalized text similarity, and order;
2. prefer a healthy native text layer for exact characters;
3. prefer OCR when native extraction produces missing glyphs, repeated garbage, or invisible/incorrect text;
4. retain both observations when they conflict;
5. choose the primary token with a recorded reason and confidence;
6. never concatenate both and create duplicate resume text.

### 7.5 DIR persistence

DIR can be compressed JSON in private object storage with a relational manifest containing parse ID, user, file, schema version, hashes, status, and retention. Frequently queried section/source projections may live in PostgreSQL. Raw page images and intermediate tensors are transient unless required for an unresolved review or benchmark with explicit consent.

DIR is not sent wholesale to an AI provider. A bounded region plus necessary context is selected and PII-minimized.

## 8. Layout Intelligence

### 8.1 Layout classification

The engine classifies each page and the document as a whole:

- single-column flow;
- two-column equal or main-plus-sidebar;
- multi-column/grid;
- table-dominant;
- timeline-dominant;
- freeform/text-box-heavy;
- scanned/photographed;
- structured import with no physical layout.

Classification is multi-label. A page can have a full-width header, two-column body, and full-width footer. The label chooses routing and diagnostics; it is not itself a quality score.

### 8.2 Region detection

Candidate regions come from multiple signals:

1. native PDF/DOCX objects, paragraphs, tables, drawings, and style runs;
2. visual layout detection over page renderings;
3. whitespace gutters and recursive XY-cut-like segmentation;
4. typography clusters for headings/body/captions;
5. alignment, indentation, separator lines, and background blocks;
6. repeated position/content across pages for headers and footers.

Research datasets such as DocLayNet are useful pretraining/evaluation resources, and tools such as Docling expose page layout, reading order, table structure, and OCR in a unified document representation ([Docling](https://github.com/docling-project/docling)). PaddleOCR PP-StructureV3 is another benchmark candidate with layout, OCR, table recognition, and multi-column reading-order recovery ([PP-StructureV3](https://www.paddleocr.ai/latest/en/version3.x/pipeline_usage/PP-StructureV3.html)). Neither is accepted without resume-corpus evaluation and model-license review.

### 8.3 Region graph

Every block becomes a node in a spatial graph. Typed edges include:

- above/below and left/right;
- aligned-left/aligned-right/aligned-center;
- same-column/same-row;
- contains/contained-by;
- overlaps;
- continues-on-next-page;
- label-for/value-of;
- heading-for;
- list-item-of;
- table-cell-neighbor;
- likely-next-in-reading-order.

Features include normalized distance, overlap, gutter separation, font/style similarity, indentation, section-heading probability, punctuation continuation, and language direction.

### 8.4 Reading-order resolution

Reading order is a constrained graph-ranking problem, not a global left-to-right sort:

1. identify full-width zones such as name/contact header and page-spanning headings;
2. infer columns within each vertical zone;
3. identify sidebars that contain self-contained sections rather than interleaving them line by line;
4. order blocks within a column using vertical position and continuation cues;
5. connect headings to their region content;
6. use list/table structure for internal order;
7. suppress repeated headers, footers, and page numbers from semantic flow while preserving them in DIR;
8. reconcile cross-page continuation;
9. score alternative orderings when geometry and semantics conflict.

The selected order stores its edge scores and runner-up ambiguity. Low-confidence ordering triggers parse review and an ATS-readability finding rather than silently producing scrambled experience.

### 8.5 Headers, footers, and repeated content

A block is a header/footer candidate when it appears in a similar normalized page zone across multiple pages with high text/style similarity. The first-page contact header is protected from this rule: it is semantically important and usually not repeated. Page numbers are preserved as layout metadata but excluded from Resume JSON.

### 8.6 Sidebars

Sidebars commonly contain contacts, skills, languages, or certifications. The parser:

- treats the sidebar as one or more section regions;
- does not mix its lines into main-column experience;
- uses heading/style signals to segment it;
- records whether the ATS-readable order differs materially from visual order;
- maps sidebar sections to canonical section order without forcing their page position into semantic order.

### 8.7 Tables

Table detection produces cell geometry and logical row/column relationships. Semantic adapters then evaluate likely table type:

- education history;
- skill categories;
- contact matrix;
- experience/project timeline;
- decorative alignment table.

Borderless two-column alignment can be a table or ordinary layout. The engine compares cell consistency, repeated columns, and row semantics. A decorative alignment table may be converted to ordinary blocks while keeping source relationships.

### 8.8 Lists and indentation

List reconstruction uses explicit DOCX/ODT list metadata when available, then visual markers, hanging indents, aligned baselines, and continuation lines. Bullets are stored as individual stable items with nested depth. A line-wrapped bullet remains one bullet; adjacent bullets are never merged only because the marker glyph was lost.

### 8.9 Icons and separators

Icons help classify nearby content but are not read as words. An envelope beside text supports email classification; a chain/globe icon supports a URL candidate; a location pin supports location. Icon evidence cannot override an invalid value. Horizontal rules and whitespace support section boundaries but do not create empty sections.

### 8.10 Layout confidence

Layout confidence is measured at region, reading-edge, and page levels. It combines detector calibration, native/visual agreement, graph margin between the best and next ordering, and rule consistency. One overall `layoutConfidence` is a summary only; downstream field confidence uses the specific regions and edges involved.

## 9. Section Detection and Entry Segmentation

### 9.1 Canonical section taxonomy

The parser recognizes these canonical types while preserving the original title:

- contact information/header;
- professional summary/profile;
- objective;
- experience/employment/internships;
- education/academic history;
- skills/technical skills/core competencies;
- projects/personal projects/academic projects;
- certifications/licenses/courses;
- awards/honors/achievements;
- publications;
- patents;
- volunteer/community work;
- leadership/positions of responsibility;
- open source/contributions;
- research;
- languages;
- interests;
- references;
- custom/unknown.

Summary and objective remain distinct source intents even if the product later presents them together. Achievements can be a section or item-level annotations; the parser preserves both.

### 9.2 Section synonym registry

The registry is versioned by locale and career context. Each entry contains normalized phrase, language, canonical type candidates, prior probability, negative contexts, and taxonomy version. Examples include `Work History`, `Professional Experience`, `Internships`, `Positions of Responsibility`, `Technical Toolbox`, `Selected Work`, `Research Experience`, and regional education labels.

Custom wording is not forced into a known type when confidence is low. `What I Have Built` may map to Projects when its entries support that classification; otherwise it remains custom with the original heading.

### 9.3 Hybrid section classifier

Features include:

- heading text and synonym/fuzzy match;
- font size, weight, capitalization, color, and surrounding whitespace;
- separator lines/background regions;
- position and neighboring section types;
- content distributions such as dates, companies, degrees, technologies, or bullets;
- repeated entry structure;
- document language and template profile;
- sequence model probability across adjacent blocks.

Deterministic high-precision rules classify common headings first. A layout/text sequence model handles contextual labels. A bounded LLM may arbitrate only unresolved blocks using original heading, nearby blocks, candidate labels, and a strict output schema. The LLM cannot rewrite source content.

### 9.4 Hierarchy and continuation

The section tree retains document-level section, optional subgroup, entry, and item/bullet levels. A heading at the bottom of one page can govern blocks on the next page. Repeated section headings such as `Experience (continued)` merge semantically while retaining source page boundaries.

### 9.5 Entry segmentation

Within typed sections, entries are segmented with section-specific grammars:

- **Experience:** role, organization, location, date range, summary, bullets.
- **Education:** credential, field, institution, location, dates, grade, coursework, activities.
- **Projects:** name, role/context, dates, links, technology line, description, bullets.
- **Certifications:** credential, issuer, issue/expiry, credential ID, verification URL.
- **Publications/patents:** title, venue/authority, authors/inventors, date, identifier, URL.

Entry boundaries use alignment, date anchors, font/style changes, vertical gaps, bullet groups, and semantic compatibility. A date on the right side of a row is attached through same-row geometry before text proximity.

### 9.6 Unknown sections

Unknown sections and unclassified blocks are never discarded. They are stored as custom sections with source order, original title, blocks, and confidence. Users can rename/map them in parse review; that correction produces a new candidate version or draft rather than mutating the source file.

## 10. Entity Extraction

### 10.1 Entity catalog

| Category | Entity types |
|---|---|
| Identity/contact | Person name, preferred name, email, phone, location, postal region, URL, social profile |
| Employment | Organization, job title, employment type, team/product, location, dates, duration |
| Education | Institution, degree/credential, field of study, grade and scale, coursework, graduation date |
| Skills/technology | Programming language, framework, library, database, cloud, tool, platform, methodology, domain skill, soft-skill claim |
| Project/research | Project name, role, repository, demo, technology, team size, funding/mentor when explicit |
| Credentials | Certification, issuer, credential ID, issue/expiry date, verification URL |
| Achievement | Award, issuer, rank, metric, quantity, currency, percentage, business outcome |
| Publication/patent | Title, authors, venue, DOI, patent number, status, date |
| Time | Exact/partial date, range, duration, present/current marker |

### 10.2 Candidate generation

The engine uses complementary generators:

- strict regex plus validators for email, phone, URL, date, percentage, currency, identifiers, and some credentials;
- native hyperlink relationships for hidden/short display links;
- dictionaries/tries for taxonomy aliases and credential issuers;
- section-aware statistical NER for person, organization, role, institution, location, degree, project, and certification spans;
- domain rules for layout patterns such as title-left/date-right;
- bounded structured extraction model/LLM for unresolved contextual spans.

Rule-based and statistical NER are complementary. For example, spaCy's EntityRuler explicitly supports exact/token patterns combined with a statistical recognizer ([spaCy EntityRuler](https://spacy.io/api/entityruler/)). TalentLaunch should benchmark candidate frameworks rather than bind the domain contract to spaCy.

### 10.3 Entity record

Every entity candidate has:

- stable candidate ID and parse ID;
- raw text exactly as observed;
- normalized candidate value, if any;
- type and optional subtype;
- source span IDs/polygons;
- section and entry context;
- generator/model/version;
- component and calibrated confidence;
- validation state;
- accepted/rejected/ambiguous state;
- competing candidate IDs and conflict reason;
- user confirmation/correction state.

### 10.4 Contact extraction

- Email is normalized conservatively; syntax validation does not prove deliverability.
- Phone parsing is locale-aware and preserves the raw display value. A default country is inferred only from explicit locale/location/user setting and remains recorded as an assumption.
- URLs use actual hyperlink targets when available, normalize HTTPS/host/path, reject unsafe schemes, and retain display text.
- LinkedIn and GitHub normalization reuses the current reserved-path and username safeguards.
- Location can be a display string with partial structured components; geocoding is a separate optional enrichment, not parser truth.

### 10.5 Person name

Name candidates combine first-page header position, typography prominence, proximity to contact lines, language-aware name patterns, and negative evidence from organizations/roles. The parser must not derive a legal name solely from an email handle. If two high-scoring candidates remain, the field is ambiguous and requires review.

### 10.6 Organizations, roles, institutions, and degrees

Context determines type. `Amazon` in Experience is likely an organization; `AWS` in Skills is a technology; `University of Delhi` in Education is an institution. NER predictions are reranked by section, row geometry, known but versioned registries, title patterns, and relation compatibility.

Registries improve normalization but never gate valid unknown organizations, startups, colleges, or new titles. Raw text is always preserved.

### 10.7 Metrics and outcomes

A metric candidate includes raw value, normalized numeric value where safe, unit, comparator/range, source span, and surrounding statement. Relation extraction determines whether it is an outcome, input scale, technology version, date, rank, team size, model metric, or unrelated number. `[X%]` remains an explicit placeholder and is never treated as achieved impact.

### 10.8 Dates and durations

Dates preserve precision:

- exact day, month, or year only when present;
- approximate markers such as `Summer 2024` or `2023/24` retain their original expression and bounded interpretation;
- `Present`, `Current`, and `Ongoing` create open intervals;
- a written duration can validate a date range but does not invent endpoints;
- ambiguous numeric dates use document locale and remain uncertain when locale cannot resolve them.

## 11. Relationship Extraction

Entities become useful only when attached correctly. Relations include:

- person `held_role` role;
- role `at_organization` organization;
- role/education/project `during` interval;
- bullet `describes` experience/project;
- achievement `resulted_in` metric/outcome;
- skill `used_in` experience/project/bullet;
- project `has_repository` or `has_demo` URL;
- credential `issued_by` organization;
- degree `awarded_by` institution;
- promotion role `succeeds_role` prior role;
- source span `supports` canonical item.

### 11.1 Relation method

1. Generate candidates from same row/region/entry and section grammar.
2. Score geometry, syntax/dependency, semantic compatibility, typography, date alignment, and entry boundary.
3. Enforce hard constraints such as one date range not attaching across unrelated columns.
4. Compare competing global assignments within the section.
5. Retain unresolved alternatives rather than greedily attaching the nearest text.

### 11.2 Cross-page and cross-column relations

Continuation edges allow bullets on page 2 to remain attached to the experience entry begun on page 1. A sidebar skill list does not attach to the nearest experience by geometry; it remains a resume-level claim unless a specific source statement provides contextual evidence.

## 12. Skill Intelligence

### 12.1 Separate mention, concept, and evidence

| Layer | Example | Meaning |
|---|---|---|
| Mention | `JS`, `React 18`, `team leadership` | Exact source span |
| Canonical concept | JavaScript, React, Leadership | Taxonomy-linked identity |
| Qualifier | version 18, advanced, 3 years | Explicit qualifier, never invented |
| Context evidence | Used React in Project A | Relation to an entry/bullet |
| Claim state | listed, demonstrated, externally supported, contradicted | Strength/type of evidence |

A skill listed in a Skills section is a user claim. A technology named in a project bullet is contextual evidence. A GitHub language signal is external supporting evidence with its own limitations. These are not collapsed into one boolean.

### 12.2 Taxonomy layers

1. **ESCO snapshot:** multilingual occupation/skill concepts and relations. ESCO currently describes thousands of occupations and skills across many languages and supports machine use ([ESCO overview](https://esco.ec.europa.eu/en/about-esco/what-esco)). Required attribution and reuse terms are recorded with each snapshot.
2. **O*NET snapshot:** occupations, technology skills, tasks, knowledge, and work activities. O*NET publishes versioned downloadable data under CC BY 4.0 with attribution requirements ([O*NET database](https://www.onetcenter.org/database.html)).
3. **TalentLaunch technology overlay:** emerging libraries, cloud products, AI tools, Indian education/career terms, aliases, versions, and deprecations not yet represented well upstream.
4. **Tenant/user aliases:** explicit private aliases, never promoted globally without governance.

Taxonomy snapshots are local and versioned for reproducibility. Runtime parsing does not depend on a live external taxonomy API.

### 12.3 Skill extraction and linking pipeline

1. Detect exact/alias mentions with boundary-aware matching.
2. Generate span candidates using a domain-adapted hard/soft skill model.
3. Normalize punctuation/casing without losing raw text.
4. Retrieve taxonomy candidates by exact alias, lexical similarity, and embedding similarity.
5. Rerank using surrounding sentence, section, occupation, related skills, and version clues.
6. Apply a NIL threshold. Unresolved or emerging skills remain first-class raw candidates.
7. Record taxonomy version, mapping confidence, and alternatives.

### 12.4 Aliases and versioned technologies

- `JS` may map to JavaScript in a software context but remains ambiguous in other domains.
- `Node`, `Node.js`, and `NodeJS` share a canonical concept; source spelling is preserved.
- `C`, `C++`, `C#`, `R`, and `Go` require strict token boundaries.
- `React 18` maps to React plus explicit version `18`; taxonomy identity is not a separate skill for every patch release.
- `AWS`, `Amazon Web Services`, and service names can map to platform and product concepts with hierarchical relations.
- Deprecated/rebranded tools retain historical aliases and a `superseded_by` relation instead of rewriting old resumes.

### 12.5 Hard, soft, domain, and methodology skills

The taxonomy distinguishes:

- technical/hard skill;
- tool/technology/product;
- methodology/practice;
- domain knowledge;
- language skill;
- transferable/soft skill;
- task/activity.

The parser does not infer personality. `Led a team of 5` is leadership evidence; `leadership` in a list is a claim; `collaborated with design` is collaboration evidence. The Recommendation Engine may reason over these distinctions later.

### 12.6 Taxonomy governance

- New overlay concepts require definition, aliases, category, provenance, and reviewer.
- Updates are released as immutable snapshots.
- Mappings store the snapshot version.
- Deprecation never deletes historical concepts.
- Automated suggestions are sampled for human taxonomy review.
- Bias review checks whether the taxonomy overrepresents particular industries, geographies, or English terminology.

## 13. Timeline Reconstruction

### 13.1 Timeline objects

Each timeline item contains entry ID, type, organization/institution/project, role/credential, start/end partial dates, open-ended flag, precision, source references, relation confidence, and accepted/ambiguous state.

### 13.2 Reconstruction steps

1. Extract date and duration candidates.
2. Attach dates to entries using row, region, and section relationships.
3. Normalize dates while preserving precision and raw text.
4. Validate start/end ordering.
5. Sort intervals using lower/upper bounds rather than invented mid-year dates.
6. Group roles by normalized organization candidate.
7. detect contiguous or overlapping roles that may represent promotion, concurrent responsibility, or extraction error;
8. emit observations and alternatives with confidence.

### 13.3 Missing and uncertain dates

- No date means unknown, not zero duration.
- Year-only intervals retain year precision.
- `2022 - 2024` is not silently converted to January 2022 through December 2024 in canonical truth; range bounds may be used internally for ordering.
- If only duration is stated, store duration and unresolved dates.
- Conflicting visible and hidden text dates remain a conflict.
- Current date is applied only for runtime duration display, not stored as the end of an ongoing role.

### 13.4 Overlaps and gaps

Overlaps are classified, not condemned:

- likely promotion/internal role change;
- concurrent employment/contract;
- employment plus education;
- volunteering/leadership concurrent with employment;
- possible extraction or source inconsistency;
- unknown.

Gaps are neutral intervals. The parser can show them in a user-owned timeline but cannot infer unemployment, caregiving, illness, travel, or credibility. Any checker guidance must be opt-in, contextual, and non-penalizing by default.

### 13.5 Promotions and progression

Promotion is an inferred relation requiring strong organization identity plus compatible chronology and role sequence. The source roles remain separate. Career-progression annotations may identify increasing scope, leadership, or domain movement only from explicit evidence; they are not facts inserted into Resume JSON.

## 14. Project Intelligence

### 14.1 Project object

Project extraction captures:

- name and role/context;
- description and individual bullets;
- technologies as mention/concept/evidence links;
- date range or duration with precision;
- outcomes and metrics with typed relations;
- repository, live demo, publication, and other links;
- team size only when stated;
- organization/course/hackathon/client context when stated;
- source references and confidence for every field.

### 14.2 Project boundary detection

The parser combines heading/entry typography, project-title patterns, links, date rows, technology-label lines, bullets, and vertical spacing. A line beginning with a technology is not automatically a new project. Multiple repository links under one heading may be assets of one project or separate projects; ambiguity is retained when structure cannot resolve it.

### 14.3 GitHub relationship

A resume repository URL is normalized and attached to its project. Read-only GitHub Intelligence may later provide a separate source snapshot with repository metadata, languages, README, activity, and ownership caveats. The parser does not claim that a URL belongs to the user or that repository languages prove proficiency.

### 14.4 Outcome and team size safety

The engine extracts only explicit outcomes. `Improved latency by 40%` can produce an impact relation; `used 40 APIs` is a scale/input fact; `Python 3.12` is a version. Team size is populated only from statements such as `team of 4`, never from plural pronouns or contributor counts fetched later.

## 15. Semantic Understanding and Professional Signals

### 15.1 Representation

Semantic outputs are annotations linked to exact bullets/entries, not rewritten source facts. Each annotation has type, evidence spans, extractor/version, confidence, rationale code, polarity/strength where applicable, and user confirmation state.

### 15.2 Signal catalog

| Signal | Detection approach | Representation limits |
|---|---|---|
| Action | Verb/dependency predicate and domain lexicon | A strong verb alone does not prove quality |
| Quantified achievement | Action/object plus result metric relation | Numbers without result relation do not count |
| Ownership | Explicit owned/designed/led/end-to-end scope patterns | Avoid inferring sole ownership from first-person omission |
| Leadership | Managed/mentored/led plus team/process/outcome evidence | Do not infer people management from `lead developer` alone |
| Technical depth | Specific architecture, constraints, methods, systems, and tradeoffs | Tool-list length is not depth |
| Business/user impact | Result tied to users, revenue, cost, risk, reliability, time, or quality | Preserve metric source and uncertainty |
| Collaboration | Explicit cross-functional/partner/team interaction | Do not infer personality |
| Innovation | Novel method/product/patent/research evidence | Marketing adjectives alone are insufficient |
| Problem solving | Problem/constraint, action, and resolution relation | Generic `solved problems` is weak evidence |

### 15.3 Achievement frame

Where supported by text, a bullet is represented as:

`actor/role -> action -> object/system -> method/technology -> scope -> outcome -> metric -> beneficiary/context`

Every slot points to source spans. Missing slots remain absent. This frame powers report suggestions such as missing outcome or unclear scope without fabricating content.

### 15.4 AI arbitration

AI receives a bounded bullet/entry, candidate entities, source spans, allowed relation types, and explicit instruction to return `unknown` rather than infer. Its result is compared with deterministic/model candidates. Disagreement lowers confidence and may trigger review. AI output never replaces raw source text in the parser.

## 16. Resume Knowledge Graph

### 16.1 Graph purpose

The graph connects resume claims and evidence for recommendation, matching, career progression, interview grounding, source consistency, and longitudinal insight. It is not a hidden candidate-ranking graph for employers.

### 16.2 Node types

- Person/Career Profile;
- Resume, Version, Section, Entry, Bullet;
- Organization, Role, Institution, Degree;
- Project, Repository, Publication, Patent;
- Skill/Technology/Methodology/Domain;
- Certification/Credential/Award/Achievement;
- Location;
- Time Interval;
- Source File, Profile Source Snapshot, Evidence;
- Opportunity/Application.

### 16.3 Edge types

| Edge | Example |
|---|---|
| `HAS_VERSION` | Resume to Version |
| `CONTAINS` | Version to Section to Entry to Bullet |
| `HELD_ROLE` | Person to Role |
| `AT_ORGANIZATION` | Role to Organization |
| `STUDIED_AT` / `EARNED_DEGREE` | Person to Institution/Degree |
| `WORKED_ON` | Person/Role to Project |
| `USED_SKILL_IN` | Skill mention/concept to Entry/Project/Bullet |
| `ACHIEVED` | Role/Project to Achievement |
| `MEASURED_BY` | Achievement to Metric |
| `DURING` | Role/Education/Project to Time Interval |
| `ISSUED_BY` | Credential/Award to Organization |
| `SUPPORTED_BY` | Claim/edge to Evidence/Source Span |
| `DERIVED_FROM` | Tailored item/version to source item/version |
| `CONTRADICTS` | Evidence to claim |
| `SUPERSEDES` | New taxonomy concept or corrected relation to prior one |

### 16.4 Edge metadata

Each edge stores tenant, source version, assertion type (`explicit`, `normalized`, `inferred`, `user_confirmed`, `external_observation`), confidence, source refs, parser/model version, valid-time interval, transaction time, and status.

Explicit and inferred edges are never indistinguishable. An inferred promotion cannot be presented as user-confirmed history.

### 16.5 Storage decision

PostgreSQL adjacency tables and indexed typed relationships are sufficient for Phase 2. Common graph queries have projections: skills by project, evidence by claim, chronology by person, or exact application version. A graph database is justified only after measured queries require deep traversals or graph algorithms at a scale relational projections cannot meet.

### 16.6 Version semantics

Each version has an immutable graph projection. A current Career Profile view can merge confirmed facts across versions and source snapshots, but it must retain provenance and valid time. Deleting or tombstoning a version follows Phase 1 policy; shared taxonomy concepts remain non-personal, while user edges are purged or revoked.

## 17. Canonical Structured Output

### 17.1 Output layers

The Parser produces three distinct artifacts:

1. **Document Intelligence Representation:** loss-preserving physical/layout evidence.
2. **Parse Result Envelope:** execution, confidence, issues, candidates, model manifest, and review state.
3. **Candidate Canonical Resume JSON:** semantic document conforming to the Phase 1 universal format.

Downstream product features consume the canonical document and approved annotations. Debug/review tooling resolves source references through the Parse Result and DIR. Features must not depend on provider-specific OCR or model output.

### 17.2 Parse Result Envelope

| Field | Purpose |
|---|---|
| `parseResultId` | Immutable parsing execution identity |
| `parserSchemaVersion` | Envelope/DIR contract version |
| `canonicalSchemaVersion` | Target Resume JSON version |
| `userId`, `fileId`, `resumeId` | Relational ownership references; server-derived |
| `fileHash`, `documentHash`, `contentHash` | Input integrity and resulting canonical hashes |
| `status` | queued, running, partial, needs_review, succeeded, failed |
| `pipelineManifest` | All adapter/model/taxonomy/calibration versions and policy identity |
| `routeSummary` | Structured/native/layout/OCR/arbitration decisions by page/region |
| `document` | Candidate canonical Resume JSON |
| `fieldProvenance` | Canonical path/item ID to source observations and confidence |
| `entities`, `relations` | Accepted and unresolved candidates for inspection/reprocessing |
| `annotations` | Evidence-linked semantic signals |
| `validation` | Schema, semantic, conflict, quality, and readiness issues |
| `confidence` | Calibrated document/critical-field summaries and component details |
| `ambiguities` | Ranked choices requiring user or policy resolution |
| `dirReference` | Private immutable DIR artifact reference |
| `createdAt`, `completedAt` | Lifecycle timing |

The envelope is parser infrastructure, not the Resume JSON exposed as a user's professional document.

### 17.3 Canonical Resume JSON alignment

The parser populates the Phase 1 sections:

- `basics` and social/profile links;
- `summary` and optional objective/custom profile content;
- `experience`;
- `education`;
- `skills`;
- `projects`;
- `certifications`;
- `awards`;
- `publications` and patents through typed/custom extension where needed;
- `languages`;
- `volunteering` and leadership/open-source/research custom sections;
- `presentation` only for source-derived, portable preferences;
- `metadata`, `provenance`, `aiMetadata`, and namespaced `extensions`.

No parser-specific model response, OCR token list, raw page image, or provider prompt belongs in canonical Resume JSON.

### 17.4 Representative parser-populated item

This conceptual example illustrates the contract, not implementation code:

```json
{
  "id": "stable-item-id",
  "organization": "Acme Labs",
  "role": "Software Engineering Intern",
  "dateRange": {
    "start": { "value": "2025-01", "precision": "month" },
    "end": { "value": "2025-06", "precision": "month" },
    "isCurrent": false
  },
  "bullets": [
    {
      "id": "stable-bullet-id",
      "text": "Reduced deployment time by 40% by automating CI workflows.",
      "evidenceRefs": ["source-span-id"]
    }
  ],
  "sourceRefs": ["source-span-id"]
}
```

Confidence and alternatives do not wrap every scalar and make the document unusable. They are indexed by stable item ID and canonical JSON Pointer in `provenance`/Parse Result:

| Provenance field | Meaning |
|---|---|
| `canonicalPath` | Exact field such as `/experience/{id}/organization` |
| `sourceRefs` | DIR spans/polygons supporting the value |
| `rawValue` | Source text before normalization |
| `extractionMethod` | Native, OCR, rule, model, AI arbitration, structured import, or user correction |
| `componentConfidence` | Source, layout, entity, relation, normalization values |
| `calibratedConfidence` | Estimated correctness for this field/domain bucket |
| `alternatives` | Competing values and confidence |
| `verificationStatus` | extracted, policy_accepted, user_confirmed, externally_supported, contradicted |
| `parserVersion` | Pipeline/model/taxonomy identity |

### 17.5 Stable IDs

Stable item IDs are deterministic within a parse from source span identity and semantic role, with collision-safe random fallback. On a new uploaded version, matching considers source lineage, normalized content, section/entry relationships, and user edits. IDs are preserved when the semantic item remains the same; changed or split items receive new IDs plus lineage links.

IDs are not content hashes, do not expose PII, and are not reused across users.

### 17.6 AI metadata

`aiMetadata` records only provider-neutral operation IDs, policy/prompt version, model alias/version, time, affected item IDs, output schema, and accepted/rejected status. It does not store hidden reasoning, secrets, or unconstrained provider responses. Parser AI annotations with no canonical effect remain in the Parse Result rather than the document.

### 17.7 Parser persistence boundary

The parser extends, but does not duplicate, the Phase 1 persistence model:

| Record/artifact | Storage and fields | Why it exists |
|---|---|---|
| `resume_parse_results` | PostgreSQL: user/file/resume/version candidate, status, schema versions, hashes, DIR file reference, candidate canonical JSON, manifest, validation/confidence summaries, timestamps | Immutable execution and handoff source |
| `resume_parse_stage_runs` | PostgreSQL: parse result, stage, adapter/model version, attempt, status, safe metrics/error code, timing | Retry, latency, cost, and diagnosis without text logs |
| DIR artifact | Private object storage: compressed versioned DIR JSON | High-volume loss-preserving page/token/layout evidence |
| Candidate artifact | Private object storage when entity/relation alternatives exceed bounded JSONB size | Detailed reprocessing/debug evidence without bloating hot rows |
| `resume_parse_ambiguities` | PostgreSQL: parse result, canonical path/item, candidate references, severity, resolution, actor/time | Efficient review queue and audit |
| `resume_parse_corrections` | PostgreSQL: user, parse result, item/path, redacted before/after summary, selected source/candidate, actor/time | User-specific provenance and quality measurement; not automatic training data |
| `parser_registry_versions` | PostgreSQL: pipeline/model/adapter/taxonomy/calibration identity, artifact checksum, license/status, release metadata | Reproducible and auditable parser manifests |
| `skill_taxonomy_versions` | PostgreSQL plus immutable source artifact: taxonomy source/version/license/hash | Reproducible local taxonomy snapshots |
| `skill_concepts`, `skill_aliases`, `skill_relations` | PostgreSQL, version-scoped and indexed | Candidate retrieval, normalization, hierarchy, deprecation |
| `resume_graph_nodes`, `resume_graph_edges` | PostgreSQL, user and version scoped | Rebuildable knowledge graph projection |

Accepted canonical content is stored once in `resume_versions.document_json` after Version Service handoff. Parser result JSON is the immutable execution candidate used for review/recovery; it does not become a second mutable current resume. Entities, relations, and full token geometry stay out of hot relational tables unless a measured query or review workflow needs a projection.

Important constraints mirror Phase 1: every user-owned row has `user_id`; cross-record references are tenant-consistent; parse results are immutable after terminal state; correction records append rather than rewrite history; and object artifacts are finalized/deleted through idempotent reconciliation.

## 18. Validation and Quality Assurance

### 18.1 Validation layers

| Layer | Examples | Effect |
|---|---|---|
| File/security | Signature mismatch, encrypted PDF, macro, decompression bomb, malware result | Block or quarantine |
| Extraction integrity | Blank pages, replacement glyphs, duplicated OCR/native text, implausible reading order | Retry/alternate route/review |
| Canonical schema | Missing schema version, invalid type, duplicate stable ID | Block ready status |
| Referential | Broken source/evidence/item refs | Block affected output |
| Field syntax | Invalid email/URL/phone/date/credential form | Reject candidate or warn |
| Semantic | End before start, current plus fixed end, impossible month, incompatible relation | Conflict/review |
| Cross-entry | Same source span assigned to unrelated entries, duplicate entries, conflicting contact values | Resolve or review |
| Source consistency | Visible versus hidden text mismatch, OCR/native conflict | Lower confidence/review |
| Quality | Missing contact, sparse sections, weak evidence, unreadable layout | Report finding, not parser failure |
| External optional | Broken link, GitHub mismatch, credential/source freshness | Separate evidence observation |

### 18.2 Issue contract

Each issue has stable code, category, severity (`blocking`, `review`, `warning`, `information`), canonical item/path, source refs, safe user message, technical diagnostic code, suggested resolution type, parser version, and status.

Examples:

- `FILE_UNSUPPORTED_FORMAT`
- `PAGE_OCR_LOW_CONFIDENCE`
- `READING_ORDER_AMBIGUOUS`
- `SECTION_TYPE_AMBIGUOUS`
- `CONTACT_EMAIL_INVALID`
- `DATE_RANGE_REVERSED`
- `ENTRY_DATE_ATTACHMENT_AMBIGUOUS`
- `DUPLICATE_ENTRY_CANDIDATE`
- `SKILL_MAPPING_AMBIGUOUS`
- `LINK_TARGET_UNSAFE`
- `CANONICAL_SCHEMA_INVALID`

### 18.3 Confidence model

For a field, the engine retains:

- source confidence: token correctness and text-layer health;
- layout confidence: region/order/row assignment;
- entity confidence: span/type correctness;
- relation confidence: attachment to the correct entry/field;
- normalization confidence: normalized value/concept correctness;
- agreement signals: independent extractors agree/disagree;
- conflict and out-of-domain penalties;
- calibration bucket/model version.

The final confidence is not a simple average. A perfectly recognized date attached to the wrong role must be low-confidence overall because relation confidence is weak. Critical contact/date/identity fields have separate calibration and thresholds from optional interests.

### 18.4 Initial decision bands

These bands are starting policy and must be tuned on validation data:

| Calibrated confidence | Default behavior |
|---|---|
| 0.92 to 1.00 | Accept when no hard conflict and field-specific release gate permits |
| 0.70 to 0.92 | Populate with visible review indicator or sample for review, depending on criticality |
| 0.45 to 0.70 | Keep candidate and require review before ready version |
| Below 0.45 | Do not promote to canonical fact; preserve raw block/candidate for manual mapping |

Confidence thresholds are field- and domain-specific. A name or employment date may require stronger evidence than an interest heading. When the engine has no calibration evidence for a language/layout/model combination, it defaults to conservative review.

### 18.5 Readiness recommendation

The parser recommends:

- `ready`: schema valid, critical fields above policy thresholds, no blocking conflict;
- `needs_review`: usable document with important ambiguities;
- `partial`: significant sections usable but one or more pages/stages failed;
- `failed`: no safe usable semantic document could be produced.

The Version Service owns the actual version state transition. The user may confirm/correct `needs_review`; their edits are recorded with source and actor provenance.

### 18.6 Duplicate detection

Duplicate detection uses normalized semantic similarity plus section/entry context, not exact text only. It distinguishes:

- repeated page headers/footers;
- one role repeated accidentally;
- two roles at one company;
- a project mentioned in both Projects and Experience;
- a skill listed and demonstrated elsewhere.

Only true duplicate canonical entries are merge candidates. Cross-section mentions become graph/evidence links.

### 18.7 Link validation

Parser validation checks syntax, scheme, host normalization, visible-target mismatch, unsafe protocols, and known profile path patterns. Network reachability is a separate asynchronous observation because private networks, rate limits, bot protections, redirects, or transient outages make reachability unreliable as parser truth.

## 19. Error Handling and Partial Recovery

### 19.1 Error philosophy

The engine retains the best safe partial result and explains what is missing. It never converts a stage failure into fabricated content or a falsely high confidence. Each stage has independent status, retry classification, and fallback.

### 19.2 Recovery matrix

| Failure | Recovery | User outcome |
|---|---|---|
| Corrupt/unsupported container | Try only approved alternate detector/converter; no blind extension trust | Safe rejection with supported formats |
| Encrypted/password PDF | Do not bypass; optionally request unlocked user copy | Clear action required |
| Native PDF text blank | Render affected pages and OCR | Continue with OCR provenance |
| Native text garbled | Compare glyph health/OCR; select by evidence | Review if conflict remains |
| OCR low confidence | Alternate preprocessing/engine/language once within budget | Partial result with highlighted pages |
| Layout detector failure | Native blocks plus conservative geometry/lexical order | Low layout confidence and review |
| Reading order ambiguous | Keep top alternatives and section-aware preview | User can choose/correct order |
| Section classifier uncertain | Preserve custom section/title | No content loss |
| NER/model unavailable | Deterministic rules/dictionaries and raw blocks | Partial structured result |
| LLM unavailable/invalid schema | Skip arbitration; retain candidates | Deterministic parser still works |
| Taxonomy unavailable | Use pinned local snapshot; keep raw skills | No blocking external dependency |
| Timeline conflict | Preserve dates and alternatives | Review, no guessed correction |
| Canonical validation failure | Isolate invalid field/entry; retain DIR/candidates | `needs_review` or partial |
| Persistence failure after processing | Idempotent finalization from stored DIR/result artifact | Retry without reparsing if artifacts intact |
| Worker crash | Lease expiry and deterministic operation key | At-least-once retry without duplicate version |

### 19.3 Retry policy

Transient storage/network/provider/worker errors use bounded exponential backoff with jitter. Validation, malware, unsupported format, schema, and deterministic content failures are not retried unchanged. Expensive OCR/AI attempts have per-job and per-user budgets. A dead-letter record contains safe diagnostic metadata and a replay command, not resume text.

### 19.4 Manual correction

The parse-review experience shows:

- the source page with highlighted region;
- extracted and normalized values;
- confidence and plain-language ambiguity reason;
- competing candidates;
- section/entry placement;
- accept, edit, remove, remap, or mark unknown actions.

A correction updates the candidate/draft and provenance. It does not rewrite the original file or silently train a model. Training use requires explicit governed consent and de-identification.

## 20. Performance and Scalability

### 20.1 Processing classes

| Class | Typical input | Compute path |
|---|---|---|
| S0 Structured | JSON Resume, Europass structured data, LinkedIn archive | Schema adapter, normalization, validation |
| S1 Native simple | Single-column DOCX/text PDF | Native extraction, lightweight layout, deterministic NLP |
| S2 Native complex | Two-column/sidebar/table PDF/DOCX | Native extraction plus visual layout and relation model |
| S3 OCR | Scanned/image-heavy document | Render, preprocess, OCR, layout, NLP |
| S4 Arbitration | Low-confidence regions from any class | Bounded domain model/LLM comparison only on selected spans |

The router promotes a page/region to a more expensive class only when diagnostics predict meaningful quality gain.

### 20.2 Worker topology

- secure file inspection/conversion workers;
- CPU native extraction workers;
- OCR/layout workers with CPU and optional GPU pools;
- NLP/entity/relation workers;
- AI arbitration workers with provider/cost limits;
- graph/projection and persistence workers;
- reconciliation/cleanup workers.

Workloads are independently scalable and use Phase 1 durable jobs, leases, idempotency, outbox events, and backpressure. Parser workers do not share a long database transaction while processing files.

### 20.3 Caching and deduplication

Parse reuse key includes:

- tenant/user boundary;
- source file SHA-256;
- parser policy and DIR schema version;
- adapter/OCR/layout/NLP/model/taxonomy/calibration versions;
- language/config identity.

Exact repeat uploads can reuse a complete compatible Parse Result after authorization. Cross-user cache reuse is disabled because identical file hashes could leak presence and parsed PII. Global non-PII model assets and taxonomy snapshots are shared normally.

### 20.4 Incremental parsing

- A new uploaded file runs the full relevant pipeline.
- Builder edits operate on canonical stable IDs; they do not re-OCR or re-layout the original file.
- A changed section reruns schema, local entity/relation/skill/semantic validation for that section and dependent timeline/graph projections.
- A parser/model upgrade can reprocess from retained DIR when physical extraction remains compatible.
- A changed taxonomy relinks skill candidates without re-extracting text.
- A changed scoring methodology does not require reparsing if canonical/provenance contracts remain compatible.

### 20.5 Initial latency objectives

| Input class | Initial objective after clean upload acceptance |
|---|---|
| S0 structured import | p95 at or below 5 seconds |
| S1 native simple, up to 3 pages | p50 at or below 3 seconds; p95 at or below 12 seconds |
| S2 native complex, up to 3 pages | p50 at or below 8 seconds; p95 at or below 30 seconds |
| S3 scanned/complex, up to 3 pages | p50 at or below 20 seconds; p95 at or below 60 seconds |
| Optional S4 arbitration | progressive completion; p95 at or below 90 seconds when provider healthy |

These refine the Phase 1 parse SLO and exclude upload transfer/queue overload. The API acknowledges within one second and exposes progress. Quality gates override latency: the engine may return `needs_review` rather than rush a false result.

### 20.6 Capacity controls

- file/page/pixel/token/table/archive limits;
- per-plan and per-user concurrent parse caps;
- queue age and worker saturation backpressure;
- OCR GPU batch sizing by page dimensions/language;
- provider token/cost/rate budgets;
- cached taxonomy/model assets per worker;
- database writes batched after stages, not per token;
- DIR compressed in object storage rather than large relational rows.

## 21. Integration Contracts

### 21.1 Parser command and result

The Parser accepts a server-authorized `fileId`, `resumeId`, upload intent, target canonical schema, locale hints, and parser policy. It does not accept raw `userId` authority, a client-selected provider, or client confidence.

It returns a `parseResultId` immediately through an asynchronous resource. Completion publishes `resume.parse.completed`, `resume.parse.needs_review`, `resume.parse.partial`, or `resume.parse.failed` with references, not full resume content.

### 21.2 Integration matrix

| Consumer | Parser contract | Invariant |
|---|---|---|
| Base Resume | Candidate canonical JSON, file, provenance, readiness | First accepted result becomes Version 1 through Version Service |
| Resume Versioning | Document hashes, stable IDs, source lineage, parse manifest | Ready version immutable; reparse creates a new candidate/version only when accepted |
| Resume Builder | Canonical document, custom sections, stable IDs | No dependence on PDF coordinates for editing |
| Resume Editor | Draft plus source refs and item hashes | Exact item operations; stale fixes conflict safely |
| Resume Reports | Exact version, annotations, validation, provenance | Parsing confidence is distinct from resume quality score |
| ATS Scoring | Parseability diagnostics, canonical sections/text, layout profile | Does not claim one proprietary ATS truth |
| Recommendation Engine | Skills, evidence strength, semantic annotations, graph | Inferences remain explainable and source-linked |
| GitHub Intelligence | Normalized GitHub/project links and resume claims | GitHub adds separate read-only source evidence; never mutates parse truth |
| LinkedIn Intelligence | URL and user-owned structured import snapshot | No scraping; source remains separate from resume file |
| Career Intelligence/AI Memory | User-confirmed facts, timeline, evidence graph | Low-confidence parser candidates do not become durable memory |
| Application Tracker | Exact ready version/artifact and target-role context | Application records the exact version used |
| Interview Coach | Submitted/selected version, claim/evidence graph, ambiguities | Questions reference exact source claims; no invented background |

### 21.3 Parser versus ATS/report scores

The parser produces extraction/readability confidence and document diagnostics. It does not produce the product's ATS, content, role-fit, credibility, or interview-readiness scores. Scoring services consume a ready exact version plus parse provenance. A low resume score and low parse confidence are different conditions and must not be merged.

### 21.4 Source refresh

GitHub and LinkedIn source changes do not reparse the file. They create new profile source snapshots and evidence/consistency analyses. A user may choose to update the Base Resume, which creates a draft/new version under normal versioning rules.

## 22. Benchmark, Evaluation, and Release Quality

### 22.1 Golden corpus

The benchmark combines:

- synthetic resumes with known canonical source and generated visual templates;
- explicitly consented, de-identified/redacted real resumes reviewed by trained annotators;
- adversarial and corrupted test documents;
- public/openly licensed examples where terms permit;
- format-paired fixtures: same resume as DOCX, PDF, scan, HTML, Markdown, JSON Resume, and structured export.

No user resume enters training or general benchmark datasets by default.

### 22.2 Corpus strata

Stratify and report metrics by:

- single, two, and multi-column layout;
- sidebar, table, timeline, icons, text boxes, and graphic density;
- native text, scan, low resolution, rotation, and hybrid pages;
- PDF, DOCX, legacy/structured formats;
- one through five pages;
- English plus planned Indian and international language/script support;
- names, phones, locations, degrees, institutions, and career patterns relevant to India;
- student, early-career, experienced, academic, design, business, operations, healthcare, and technical profiles;
- common and custom section headings;
- template family and document producer.

Train/validation/test splits occur by person, source document, and template family. Pages from the same document never cross splits; DocLayNet reports that page-wise splitting can materially overestimate layout performance ([DocLayNet](https://arxiv.org/abs/2206.01062)).

### 22.3 Annotation layers

- word/token text and coordinates for OCR samples;
- regions and layout classes;
- reading-order edges;
- section boundaries/types/hierarchy;
- entries and bullet boundaries;
- entity spans/types/normalized values;
- relations and date attachments;
- skill mentions and taxonomy/NIL links;
- timeline intervals/promotion alternatives;
- achievement frames and semantic evidence;
- canonical Resume JSON;
- ambiguity/adjudication notes.

At least a sampled subset receives two annotators plus adjudication. Human disagreement is retained as ambiguity rather than forcing a false single answer.

### 22.4 Metrics

| Stage | Metrics |
|---|---|
| OCR | Character error rate, word error rate, exact email/URL/number accuracy |
| Layout | Per-class precision/recall/F1, IoU/mAP, region omission rate |
| Reading order | Edge F1, normalized sequence edit distance, Kendall-style order agreement |
| Section detection | Macro/micro F1, boundary F1, custom-section preservation |
| Entry segmentation | Boundary F1 and exact entry count accuracy |
| Entity extraction | Exact and relaxed span F1, field value exact/normalized accuracy |
| Relation extraction | Per-relation F1 and correct entry attachment rate |
| Skill extraction/linking | Mention F1, top-1/top-k linking accuracy, MRR, NIL precision/recall |
| Timeline | Date value/precision accuracy, interval attachment, promotion/overlap classification F1 |
| Canonical output | 100% schema validity for succeeded results, field completeness and end-to-end exact/semantic accuracy |
| Confidence | Expected calibration error, Brier score, risk-coverage curve, high-confidence error count |
| Product | Median correction count/time, abandonment, successful publish, downstream report stability |
| Operations | Latency, queue time, retry/dead-letter rate, cost by class, memory/CPU/GPU |

### 22.5 Initial release gates

Final numeric gates require a baseline run, but the release process must enforce:

- no regression beyond approved tolerance on any safety-critical/major corpus stratum;
- zero schema-invalid `succeeded` Parse Results;
- critical contacts/dates measured separately, not hidden inside aggregate accuracy;
- high-confidence errors below a stricter threshold than overall errors;
- confidence calibration within approved ECE per major class;
- no new PII in logs/events/provider payloads;
- no loss of custom/unknown content;
- bounded latency/memory for maximum supported input;
- old parser fallback available during canary rollout.

### 22.6 Model and rule release process

1. Register candidate artifact, data lineage, license, intended languages, and model card.
2. Run offline golden corpus and adversarial security corpus.
3. Compare stage and end-to-end metrics against production.
4. Review stratum regressions and calibration.
5. Shadow on consent-compatible production traffic with no user-visible write.
6. Canary by parser policy/version.
7. Monitor correction rate, fallback rate, latency, cost, and drift.
8. Promote or roll back by immutable parser manifest.

### 22.7 Feedback and active learning

User corrections are valuable quality signals but remain user data. They may improve that user's profile immediately. Any use for general training requires explicit consent, minimization/de-identification, dataset governance, retention controls, and audit. Active learning samples low-confidence/high-disagreement examples for authorized annotation; it does not automatically ingest every resume.

## 23. Component and Library Strategy

### 23.1 Selection principle

Use maintained libraries for file standards, OCR, layout, NER, and schema validation where they save meaningful time. Keep a provider-neutral adapter and choose through the TalentLaunch corpus. Do not add several overlapping frameworks before a bake-off identifies a winner.

### 23.2 Candidate matrix

| Need | Candidate | Why consider it | Decision/tradeoff |
|---|---|---|---|
| Current PDF fast path | Existing `unpdf` | Already integrated; lightweight native text | Keep as compatibility/diagnostic baseline; insufficient alone for geometry-rich intelligence |
| Current DOCX fast path | Existing `mammoth` | Already integrated; reliable raw text for common DOCX | Keep baseline; add a structure-preserving OOXML path for lists/tables/links |
| Unified document/layout worker | Docling | MIT code; PDF layout, reading order, tables, OCR, unified representation, local execution | Primary bake-off candidate; model licenses and production resource profile require review |
| OCR/layout alternative | PaddleOCR PP-StructureV3 | OCR, layout, tables, multi-column reading order, trainable components | Benchmark for complex/scanned pages; larger Python/ML operational surface |
| CPU OCR fallback | Tesseract 5 | Apache 2.0, local, broad language/script support ([Tesseract](https://tesseract-ocr.github.io/tessdoc/)) | Useful bounded fallback/baseline; layout and poor-scan accuracy may trail specialized models |
| Legacy format breadth | Apache Tika and/or isolated LibreOffice conversion | Broad Office/ODF/RTF/PDF parsing | Use only Tier C if needed; JVM/converter sandbox increases operations and attack surface |
| Rule plus statistical NER | spaCy-compatible pipeline | Efficient rules, tokenization, NER, custom training | Good baseline; resume-domain training/evaluation still required |
| Skill taxonomies | Local ESCO and O*NET snapshots plus TalentLaunch overlay | Multilingual/occupational breadth and reproducibility | Attribution, snapshot governance, and emerging-tech overlay required |
| Cloud document AI fallback | Azure, Google, or AWS adapter | Mature OCR/layout/confidence APIs | Optional enterprise/quality bake-off; cost, residency, retention, lock-in, and PII policy must pass review |
| Canonical validation | JSON Schema Draft 2020-12 validators in server and worker runtimes | Language-neutral contract | Select maintained native validators; one golden fixture suite prevents runtime disagreement |

### 23.3 Recommended deployment direction

Document/ML ecosystems make an isolated Python parser worker a justified first runtime extraction from the Phase 1 modular monolith. The Next.js application remains the authenticated command/status boundary. PostgreSQL jobs/outbox and private Storage connect the worker; there is no synchronous public Python endpoint.

The first benchmark should compare:

1. current `unpdf`/Mammoth heuristics;
2. Docling-based DIR path;
3. PaddleOCR path for scanned/complex pages;
4. one cloud layout provider on a legally approved redacted corpus, if budget/privacy allow.

Select the smallest combination meeting corpus gates. A likely initial result is native fast path plus one complex-document engine, not all engines in production.

### 23.4 Build versus buy

Build in TalentLaunch:

- Resume canonical mapping and provenance contract;
- section/entry taxonomy and India-relevant corpus;
- relation/timeline/project semantics;
- skill overlay and evidence distinctions;
- confidence policy and parse-review UX;
- graph projection and downstream contracts;
- benchmark, release gates, and observability.

Use/adapt external components for:

- standard document decoding;
- OCR and generic layout detection;
- base NER/tokenization frameworks;
- public skill/occupation taxonomies;
- JSON Schema validation.

Avoid building OCR, PDF rendering, ZIP/XML parsers, or general transformer infrastructure from scratch.

## 24. Security, Privacy, and Responsible AI

### 24.1 Hostile document boundary

All Phase 1 file controls apply: quarantine, magic/MIME/extension validation, malware scanning, random object names, private storage, decompression/page/pixel/character/time limits, no macros, no network access, and sandboxed parsers. HTML is sanitized and never executed. DOC/DOCX/ODT packages have path traversal and decompression-bomb defenses. PDF JavaScript, embedded files, launch actions, and unsafe links are ignored/rejected under policy.

### 24.2 Parser isolation

- workers run with read-only model assets and ephemeral writable scratch space;
- no cloud metadata or internal network access from hostile-file containers;
- strict CPU, memory, process, file descriptor, and wall-time limits;
- source and outputs referenced by operation-scoped signed access;
- parser image and model checksums pinned;
- temporary page renders securely deleted after retention window;
- crashes do not expose file content in logs/core dumps.

### 24.3 PII minimization

Resume content, DIR, source images, and canonical JSON are private. Logs contain IDs, stage codes, durations, dimensions, and model versions, not names, contact details, bullet text, or URLs. AI arbitration receives only the minimum region/context. Provider calls are disabled when tenant/provider retention or residency policy does not permit them.

Microsoft Presidio is a candidate for creating redacted benchmark/debug samples because it combines recognizers and anonymization operators, but automated redaction must itself be measured and manually reviewed for dataset release ([Presidio](https://microsoft.github.io/presidio/text_anonymization/)).

### 24.4 Bias and sensitive data

- Do not infer age, gender, ethnicity, caste, religion, disability, marital/family status, or socioeconomic status from names, dates, photos, locations, institutions, gaps, or language.
- Date of birth and photo are excluded from default canonical use under Phase 1 policy.
- Parser confidence is technical extraction confidence, never candidate quality.
- Institution/title/taxonomy registries must not reject unknown entities or privilege prestigious organizations.
- Quality reporting must not penalize employment gaps or non-linear careers by default.
- Benchmark slices must expose accuracy disparities across languages, names, regions, and formats.

### 24.5 LinkedIn and external sources

LinkedIn data is limited to user-entered URLs, official/user-owned exports, or authorized official APIs. LinkedIn documents a user flow for downloading account data categories such as positions, education, skills, projects, and certifications ([LinkedIn data download](https://www.linkedin.com/help/linkedin/answer/a1339364/downloading-your-account-data)). No scraping, browser session reuse, or hidden profile fetching is part of the parser.

## 25. Observability and Operations

### 25.1 Metrics

- parse count/success/partial/review/failure by format, class, language, and parser version;
- queue age, stage duration, worker saturation, timeout/retry/dead-letter;
- native text coverage, OCR page ratio, layout ambiguity, arbitration rate;
- field confidence distributions and calibration drift;
- user correction count/time by field and model version;
- canonical validation errors and source-ref completeness;
- cache hit and reparse rate;
- provider cost/latency/error without content;
- security rejection categories;
- downstream report instability after parser changes.

### 25.2 Tracing

Trace context links upload session, file, parse job, stage attempts, DIR artifact, candidate version, review, and version activation. Spans record stage/model names and safe dimensions only. The user-facing request ID maps to the same correlation ID.

### 25.3 Alerts

Alert on SLO burn, queue age, high failure/review spikes, OCR route spikes, schema-invalid success, calibration drift, critical-field correction regression, storage/DB reconciliation backlog, security scanner unavailability, and provider circuit-open duration.

### 25.4 Drift

Monitor layout/template, language, format producer, section synonym, skill vocabulary, and OCR quality drift. A rising unresolved skill rate may indicate taxonomy lag; a rising reading-order correction rate may indicate a new template family. Drift triggers corpus sampling and evaluation, not automatic unreviewed retraining.

## 26. Implementation and Migration Sequence

This is sequencing guidance, not implementation code.

### Stage 0: Corpus and contracts first

- Approve DIR v1, Parse Result envelope, source-reference contract, and Phase 1 canonical alignment.
- Build the first privacy-safe golden corpus from synthetic and authorized examples.
- Baseline current `unpdf`, Mammoth, `parseResume`, `structureResume`, and timeline behavior.
- Define field/section/relation annotation guidelines and adjudication.
- Establish parser/model/license registry and evaluation harness.

Exit: current quality is measured; no replacement is chosen by intuition.

### Stage 1: Layout-preserving Tier A extraction

- Add parse job/resource boundaries and DIR persistence contract.
- Benchmark native and candidate complex-document engines for PDF/DOCX.
- Preserve coordinates, styles, lists, tables, links, and reading order.
- Keep current text extraction as fallback/shadow comparator.

Exit: Tier A documents produce inspectable DIR with no content loss regression.

### Stage 2: Sections, entries, entities, and provenance

- Implement hybrid section and entry segmentation behind versioned policies.
- Add deterministic contact/date/link validators plus domain NER candidates.
- Add typed relations and canonical mapping.
- Expose source-highlight parse review.

Exit: candidate canonical JSON is schema valid and every accepted field has source provenance.

### Stage 3: Skill, timeline, project, and semantic intelligence

- Import versioned ESCO/O*NET snapshots with attribution.
- Add TalentLaunch technology overlay and NIL-safe linking.
- Replace midpoint date assumptions with precision-aware timeline intervals.
- Add project relations and evidence-linked semantic annotations.

Exit: downstream checker/GitHub/interview consumers can move from flat text to structured evidence.

### Stage 4: OCR and complex layout

- Add per-page diagnostics, preprocessing, selective OCR, and native/OCR fusion.
- Calibrate scanned and multi-column confidence separately.
- Add partial-page recovery and visual reading-order review.

Exit: scanned/complex Tier A corpus meets its own release gates without degrading simple documents.

### Stage 5: Additional formats and structured adapters

- Add TXT/Markdown/HTML/ODT, JSON Resume, Europass, and LinkedIn archive adapters.
- Add DOC/RTF only through hardened Tier C path.
- Publish format-specific fidelity and review behavior.

Exit: each adapter has fixtures, security tests, corpus metrics, and canonical parity.

### Stage 6: Knowledge graph and consumer migration

- Build immutable per-version graph projection.
- Migrate Base Resume, Builder, Editor, Reports, ATS, GitHub, LinkedIn, Career Intelligence, Interview, and Applications one consumer at a time.
- Stop direct use of `parseResume`/`structureResume` only after compatibility parity.

Exit: no core consumer reparses flat text independently.

### Stage 7: Calibration, active learning, and legacy retirement

- Calibrate confidence by field/format/language/layout strata.
- Canary parser versions and measure real correction behavior.
- Freeze legacy parse writes after monitored parity.
- Retain fallback/read compatibility for a defined recovery period.

Exit: one parser contract is authoritative and legacy removal has a tested rollback plan.

## 27. Architecture Tradeoffs

| Decision | Benefit | Cost/risk | Mitigation |
|---|---|---|---|
| DIR plus canonical JSON | Fidelity, provenance, reprocessing, debugging | More storage/contracts | Compress DIR; retention policy; clear ownership |
| Hybrid deterministic/ML/AI | Better accuracy and graceful degradation | More stage orchestration | Versioned pipeline, manifest, stage metrics |
| Selective OCR | Lower latency/cost and fewer OCR errors | Page routing complexity | Benchmark diagnostics and retain alternatives |
| User review for ambiguity | Truth-preserving and correctable | Additional UX friction | Only critical/meaningful ambiguities; source-highlight review |
| Taxonomy plus NIL | Consistent skills without forcing errors | Taxonomy governance | Versioned local snapshots and overlay |
| Relational graph first | Operational simplicity and tenant control | Deep graph queries may be slower | Projections/indexes; extract only on measured need |
| Python parser worker | Access to mature document/ML ecosystem | Second runtime/deployment | Private job interface, pinned image/models, narrow contract |
| No universal ATS claim | Honest and defensible | Less simple marketing score | Transparent diagnostics and methodology-specific testing |
| No user-data training by default | Privacy and trust | Slower corpus growth | Synthetic paired data and explicit consent program |

## 28. Assumptions and Open Risks

### 28.1 Assumptions

- Phase 1 private Storage, immutable versions, jobs, outbox, and server-derived authorization remain the foundation.
- PDF and DOCX remain the first production-quality formats.
- English and India-focused data are first-class in the initial corpus; multilingual support expands only with measured quality.
- AI provider availability is optional for core parse success.
- The product will provide a parse-review state before trusting critical low-confidence facts.
- External taxonomy attribution and model licenses will be reviewed before distribution/deployment.

### 28.2 High-risk questions for implementation planning

| Question | Why it matters | Planning default |
|---|---|---|
| Which parser/OCR engine wins the TalentLaunch corpus? | Quality, runtime, license, and cost | Run bake-off; do not lock architecture to one engine |
| Which languages launch beyond English? | OCR, NER, section synonyms, names, date locale, calibration | Enable only languages with corpus and thresholds; preserve unknown text elsewhere |
| Is a GPU pool available? | OCR/layout latency and cost | CPU-capable path required; GPU is an optimization by class |
| Which cloud providers satisfy data-retention/residency policy? | Resume PII | Local-first; cloud adapter disabled until policy approval |
| How much DIR should be retained? | Reparse/debug value versus PII/storage | Retain with version initially, then validate a shorter policy for heavy page artifacts |
| What user corrections may be used for training? | Privacy and quality | None by default; separate explicit consent/governance program |
| Should DOC/RTF launch early? | ATS interoperability versus attack/operations surface | Tier C after PDF/DOCX quality; use hardened conversion only |
| How are custom sections exposed in Builder? | No-loss round trip | Preserve original title/content and allow user mapping |

### 28.3 Principal risks

- **Benchmark mismatch:** synthetic documents may underrepresent real extraction failures. Use consented/redacted real samples and production correction telemetry.
- **Overconfident models:** calibrate by strata and gate high-confidence errors, not only F1.
- **Layout cascade:** reading-order errors can corrupt every downstream stage. Preserve alternatives and evaluate end-to-end.
- **Taxonomy lag/bias:** support NIL candidates, overlay governance, and regional review.
- **Pipeline complexity:** introduce stages incrementally; one selected engine per function after bake-off.
- **Provider leakage:** local-first processing, PII minimization, policy-based provider routing, no content logs.
- **User correction fatigue:** require review only where uncertainty affects facts or downstream behavior.
- **Legacy divergence:** shadow/compare, one compatibility boundary, short dual-write period.

## 29. Research Reference Map

| Source | Research observation used |
|---|---|
| [DocLayNet](https://arxiv.org/abs/2206.01062) | Diverse layout data, document-level splits, human ambiguity, generalization limitations |
| [LayoutLMv3](https://arxiv.org/abs/2204.08387) | Joint text/image representations for document understanding and layout tasks |
| [Microsoft Document Intelligence layout](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/prebuilt/layout?view=doc-intel-4.0.0) | Paragraph roles, geometry, words, tables, and confidence as first-class outputs |
| [Google Document AI layout parser](https://docs.cloud.google.com/document-ai/docs/layout-parse-chunk) | Preserving hierarchical headings, lists, tables, figures, and contextual structure |
| [Amazon Textract document objects](https://docs.aws.amazon.com/textract/latest/dg/how-it-works-document-layout.html) | Block, geometry, table, layout, and confidence-oriented document response design |
| [Docling](https://github.com/docling-project/docling) | Local multi-format document representation, PDF layout/reading order/tables/OCR; MIT code with model-specific license review |
| [PaddleOCR PP-StructureV3](https://www.paddleocr.ai/latest/en/version3.x/pipeline_usage/PP-StructureV3.html) | Modular OCR/layout/table/reading-order pipeline and trainable component option |
| [Tesseract](https://tesseract-ocr.github.io/tessdoc/) | Local Apache-licensed OCR baseline with broad language/script models |
| [Apache Tika formats](https://tika.apache.org/2.9.2/formats.html) | Format-specific extraction breadth for legacy/office/ODF/RTF/HTML inputs |
| [ResumeBench](https://aclanthology.org/2025.emnlp-main.1626/) | Resume/template/language-specific evaluation and cross-lingual LLM limitations |
| [Resume NER](https://arxiv.org/abs/2306.13062) | Resume information extraction as domain NER with transformer adaptation |
| [SkillSpan](https://arxiv.org/abs/2204.12811) | Hard/soft skill span extraction and value of domain-adapted models |
| [ESCO](https://esco.ec.europa.eu/en/about-esco/what-esco) | Multilingual occupation/skill concepts and machine-readable relationships |
| [O*NET database](https://www.onetcenter.org/database.html) | Versioned occupation, technology, task, skill, and work-activity data with attribution |
| [JSON Resume schema](https://jsonresume.org/schema) | Community JSON resume interoperability reference, not a complete TalentLaunch provenance model |
| [Europass interoperability](https://europass.europa.eu/en/stakeholders/interoperability-europass) | Structured exchange of CV/profile/skill/qualification information |
| [LinkedIn account data download](https://www.linkedin.com/help/linkedin/answer/a1339364/downloading-your-account-data) | User-owned structured categories as the compliant LinkedIn import route |
| [Greenhouse supported formats](https://support.greenhouse.io/hc/en-us/articles/360052218132-Supported-formats-for-resumes-cover-letters-and-other-candidate-uploads) | ATS input format variation |
| [Lever resume parsing](https://help.lever.co/hc/en-us/articles/20087345054749-Understanding-Resume-Parsing) | ATS field extraction and image-only document limitation example |
| [Confidence calibration](https://arxiv.org/abs/1706.04599) | Raw neural confidence can be unreliable; calibration must be evaluated |

## 30. Phase 2 Acceptance Checklist

This architecture is ready for implementation planning when stakeholders accept:

- DIR as the loss-preserving parser artifact;
- canonical Resume JSON as the only downstream semantic document;
- hybrid native/layout/OCR/NLP/AI routing;
- calibrated field-level confidence and source provenance;
- user review for critical ambiguity;
- precision-aware neutral timeline rules;
- skill mention/concept/evidence separation and versioned taxonomy;
- relational derived knowledge graph first;
- benchmark-gated component selection and release;
- local-first PII processing and no LinkedIn scraping;
- staged migration with the current parser retained as fallback until parity.

## Conclusion

TalentLaunch's parser should be trusted because it can show its work. Every accepted field should trace to a page, region, line, token, structured import field, or explicit user correction. Every uncertain relation should remain uncertain. Every model and taxonomy should be versioned. Every release should be measured on the resumes TalentLaunch actually serves.

The resulting engine is more than text extraction: it is a secure, layout-aware, evidence-preserving interpretation system that creates the professional data foundation for Base Resume, Builder, Editor, Reports, ATS analysis, GitHub and LinkedIn intelligence, Career Intelligence, Interview Coach, and Applications without allowing any one model or provider to control the user's truth.
