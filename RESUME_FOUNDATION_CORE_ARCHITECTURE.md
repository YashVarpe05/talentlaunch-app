# TalentLaunch Resume Foundation and Core Architecture

## Phase 1 Architectural Blueprint

| Field | Value |
|---|---|
| Status | Proposed foundation for implementation planning |
| Last updated | July 10, 2026 |
| Scope | Resume domain, data, storage, APIs, events, security, operations, and integration contracts |
| Product source of truth | `RESUME_OPERATING_SYSTEM_PRODUCT_DEFINITION.md` |
| Primary audience | Product engineering, platform engineering, AI engineering, data, security, operations, and future integration teams |
| Explicit non-goal | This document does not contain implementation code or reopen Phase 0 product decisions |

This document defines the technical foundation for the TalentLaunch Resume Operating System. It is intentionally more stable than any one screen, model provider, parser, template, or framework. Future implementation plans may refine physical deployment details, but they should preserve the domain boundaries, immutable lineage, ownership rules, and contracts established here unless an Architecture Decision Record explicitly changes them.

## 1. Executive Architecture Decisions

### 1.1 The Resume module is a domain, not an upload feature

The Resume domain owns the authoritative resume lineage for a user. Resume Checker, Builder, Tailoring, Applications, Interview Coach, GitHub Intelligence, LinkedIn Intelligence, Portfolio Builder, and future recruiter products consume exact resume versions. They do not create private copies that silently diverge.

The first accepted resume creates the logical Base Resume and Version 1. An update creates Version 2, Version 3, and later immutable versions. A tailored resume is a related resume lineage derived from a precise source version and opportunity context. It is not allowed to overwrite the Base Resume.

### 1.2 Use a modular monolith before distributed microservices

TalentLaunch should expose clear logical services but initially deploy most of them as modules in the existing Next.js server application plus independently scalable worker processes. This provides strong boundaries without introducing network failure, distributed tracing, service discovery, and deployment overhead before traffic or team ownership requires it.

Logical modules communicate in two ways:

- synchronous calls for fast, transactional operations such as reading a resume, saving a draft, or requesting an upload;
- durable asynchronous jobs and domain events for parsing, AI analysis, GitHub refreshes, rendering, notifications, and deletion.

A logical service may become an independent network service only when one of these conditions is measured: materially different scaling, an isolated security boundary, a separate owning team, a distinct availability objective, or a runtime requirement incompatible with the web application.

### 1.3 PostgreSQL owns truth; object storage owns bytes

Supabase PostgreSQL is the system of record for identity, ownership, lifecycle, relationships, canonical structured documents, analysis metadata, and audit history. Supabase Storage holds original files, generated PDFs and DOCX files, images, and other binary artifacts. Large binaries never live in JSONB or relational byte columns.

The canonical resume document is stored as an immutable, versioned JSONB payload. Relational columns hold values needed for integrity, ownership, lifecycle, filtering, ordering, and frequent joins. This hybrid avoids both an over-normalized document editor schema and an unqueryable all-JSON database.

PostgreSQL supports GIN indexes for JSONB, but indexes should be added only for demonstrated query paths because each index increases write cost and storage use. See [PostgreSQL JSON types](https://www.postgresql.org/docs/16/datatype-json.html).

### 1.4 Ready resume versions are immutable

Editing happens in a mutable Resume Draft with optimistic concurrency. Publishing a draft atomically creates a new immutable Resume Version. A ready version is never edited in place. Restore creates a new version whose content points back to the restored source. This makes application provenance, report reproducibility, comparison, audit, and rollback reliable.

### 1.5 Every result is reproducible or explicitly marked otherwise

An analysis identifies the exact resume version, semantic content hash, methodology version, context, provider or engine version, and input evidence used. A PDF identifies the exact resume version, document hash, template version, render options, and renderer version. A tailored resume identifies the source version and opportunity. If a third-party model or volatile external source prevents exact reproduction, the result records that limitation.

### 1.6 AI is an enrichment layer, not the source of truth

Deterministic parsing, validation, and scoring remain available when AI providers fail. AI output is validated against explicit schemas, tagged with provider and prompt versions, and never writes unconfirmed claims into the Career Profile or a ready Resume Version. A user must approve substantive generated changes before publication.

### 1.7 Delivery is at least once; consumers are idempotent

Domain state changes and outgoing events are committed in one PostgreSQL transaction using a transactional outbox. Workers may deliver an event more than once. Every consumer therefore records processed event IDs or uses a domain idempotency key. This follows the reliability tradeoff described by the [transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html): no distributed transaction is required, but duplicate delivery must be expected.

### 1.8 Privacy and tenant isolation are design constraints

The authenticated user ID comes from Clerk on the server. It is never trusted from a request body, query string, file path, or event payload. Every user-owned table includes `user_id`; important cross-table references use tenant-consistent constraints. Storage paths are private, downloads use short-lived signed URLs, logs exclude resume text, and third-party provider data is minimized.

## 2. Context and Current-State Fit

### 2.1 Existing foundation to preserve

The current TalentLaunch codebase already provides useful pieces of this target architecture:

- Clerk authentication and server-derived user identity;
- Supabase PostgreSQL and a private `resumes` Storage bucket accessed with a server-only service role;
- `base_resumes` with atomic version replacement through `replace_base_resume`;
- `resume_checker_reports` with report, editor markdown, metadata, and PDF path;
- deterministic resume parsing, checks, scoring, job matching, and timeline validation;
- builder markdown, templates, PDF rendering, report export, and report history;
- GitHub public profile enrichment and user-owned LinkedIn data import without scraping;
- applications, job descriptions, application kits, and interview sessions;
- provider-aware AI orchestration and administrative integration configuration.

This blueprint evolves those capabilities rather than replacing them all at once.

### 2.2 Current limitations the foundation resolves

| Current condition | Architectural risk | Target resolution |
|---|---|---|
| `base_resumes` combines version content, file metadata, report, scores, and social scans | One row has too many lifecycles and grows difficult to index or retry safely | Separate logical resume, immutable version, file, analysis, report, score, and source snapshot entities |
| Checker reports duplicate resume text and editor state | Copies can diverge from the version used for analysis | Reports reference an exact version; intentional snapshots use a document hash and retention reason |
| `resumes` legacy table and `base_resumes` coexist | Ambiguous ownership and migration behavior | Introduce one canonical lineage and a compatibility layer during staged migration |
| Applications store kits and interview preparation as broad JSON | Application outcome cannot always be traced to an exact resume version | Add explicit application-to-version and application-to-artifact links |
| Parsing, GitHub scanning, scoring, AI, and persistence occur in request paths | Slow requests and partial writes become likely under load | Acknowledge quickly, move expensive steps to durable jobs, expose processing status |
| Structured resume data is shallow | It cannot power rich editing, tailoring, evidence, or stable item-level fixes | Adopt the canonical Resume JSON specification in this document |
| Storage paths are created at upload time with runtime bucket checks | Quarantine, retention, lineage, and high-volume upload control are limited | Add explicit upload sessions, file records, quarantine, validation, and deterministic path policy |
| No explicit outbox, job, or event receipt model | Cross-feature updates can be lost or duplicated | Add transactional outbox, durable jobs, and idempotent consumers |

### 2.3 Migration principle

Migration must be additive and reversible at each stage:

1. Create the new foundation tables and contracts without removing current tables.
2. Backfill logical Resume and Version records from current Base Resume rows.
3. Dual-read behind a server-side compatibility repository and compare results.
4. Dual-write only where necessary and for a short, monitored period.
5. Switch one consumer at a time to exact version references.
6. Freeze legacy writes after parity is proven.
7. Retain legacy data read-only for the agreed recovery window.
8. Remove legacy structures in a later migration, never in the first foundation release.

## 3. High-Level System Architecture

### 3.1 Deployment view

```mermaid
flowchart LR
    Client["TalentLaunch Web Client"] --> Web["Next.js Web and API"]
    Web --> Auth["Clerk Authentication"]
    Web --> Domain["Resume Domain Modules"]
    Domain --> DB[("Supabase PostgreSQL")]
    Domain --> Storage[("Private Object Storage")]
    Domain --> Outbox[("Jobs and Event Outbox")]
    Worker["Background Worker Pools"] --> Outbox
    Worker --> DB
    Worker --> Storage
    Worker --> AI["AI Provider Gateway"]
    Worker --> GitHub["GitHub REST API"]
    Worker --> LinkedIn["Official or User-Provided LinkedIn Data"]
    Worker --> Notify["Notification Providers"]
    Web --> Observe["Telemetry and Error Monitoring"]
    Worker --> Observe
```

The web tier is stateless. It authenticates, authorizes, validates commands, performs short transactional operations, and returns resource state or job acknowledgements. Workers are grouped by workload type so PDF rendering cannot starve parsing, and AI concurrency cannot exhaust database connections.

### 3.2 Logical services

| Logical service | Responsibilities | Owns | Does not own |
|---|---|---|---|
| Resume Service | Resume lineage, current Base Resume pointer, tailored resume relationships, reads, tombstones | `resumes` and lineage rules | Binary files, parsing, scoring |
| Version Service | Draft publication, immutable versions, compare, restore, hashes, current-version activation | `resume_versions`, `resume_drafts` | UI editor behavior or analysis |
| Resume Storage | Upload sessions, private files, quarantine, integrity checks, signed downloads, deletion | `resume_files` and object paths | Resume meaning or scoring |
| Parser Service | Extract text, detect sections, normalize into canonical JSON, emit validation issues | Parse jobs and parser metadata | User confirmation or truth decisions |
| Report Service | Assemble user-readable reports and findings from analyses | `resume_reports`, `resume_findings` | Core score algorithms |
| Scoring Service | Deterministic dimensions, methodology versions, score explanations | `resume_scores` and scoring definitions | Report presentation |
| AI Service | Provider routing, schema validation, grounded suggestions, rewrite proposals | AI execution records and provider metadata | Canonical facts without user approval |
| GitHub Service | Read-only public/OAuth-aware scans, ETag caching, evidence candidates | GitHub profile source snapshots | Repository mutation within Resume OS |
| LinkedIn Service | URL storage, manual fields, user-owned exports, official API contracts | LinkedIn profile source snapshots | Scraping or browser automation |
| Template Service | Template catalog, immutable template versions, compatibility metadata | `resume_templates`, `resume_template_versions` | Generated binaries |
| PDF/Artifact Service | PDF, DOCX, JSON, thumbnails, render manifests | `resume_artifacts` and artifact files | Template authoring or version content |
| Analytics Service | Product events, aggregate outcomes, privacy-safe metrics | Analytics projections | Transactional domain truth |
| Notification Service | Processing completion, failure, reminders, delivery preferences | Notification delivery records | Resume state transitions |
| Application Service | Opportunities, job descriptions, application state, exact resume links, outcomes | Applications and application-version links | Resume version mutation |
| Career Evidence Service | Confirmed facts, provenance, contradiction status, evidence graph | Career evidence and evidence links | Resume presentation order |

### 3.3 Communication rules

1. **Commands are directed.** A user command has one owning module, such as `PublishResumeDraft` or `RequestResumeAnalysis`.
2. **Queries do not mutate.** Read endpoints may use optimized read models but cannot silently refresh external sources.
3. **Cross-module side effects are asynchronous.** Publishing a version emits `resume.version.activated`; Report, Analytics, Application, and Notification consumers react independently.
4. **Transactions do not cross external providers.** Database state records intent before calling AI, GitHub, email, or storage-dependent workers.
5. **Events carry references, not full resumes.** A consumer loads authorized data from the source of truth. This limits personally identifiable information in queues.
6. **Every module publishes a versioned contract.** Payload additions are backward compatible; breaking changes require a new event or API version.

### 3.4 Why not one network service per box

Thirteen separately deployed services would create distributed transactions, more secrets, larger operational cost, and failure modes disproportionate to current scale. A modular monolith retains local transactions and refactorability. Worker processes still allow independent compute scaling. Extraction remains possible because ownership and contracts are explicit from the beginning.

## 4. Resume Domain Model

### 4.1 Aggregate boundaries

The primary aggregate is **Resume**, a logical lineage with one active Base Resume per user and zero or more tailored lineages. **Resume Version** is an immutable child snapshot. **Resume Draft** is a mutable working copy that publishes a version. Files, analyses, reports, artifacts, evidence, and application links are separate aggregates referencing an exact version.

The Career Profile described in Phase 0 sits above this domain. It stores user-confirmed professional facts and evidence. A Resume Version is a curated presentation of those facts at a point in time, not the Career Profile itself.

### 4.2 Core entity definitions

#### Resume

| Field | Purpose |
|---|---|
| `id` | Stable opaque identifier for the logical resume lineage |
| `user_id` | Tenant owner; derived from server authentication |
| `kind` | `base` or `tailored`; extensible through controlled values |
| `title` | User-visible name, such as Base Resume or Backend Engineer at Acme |
| `status` | `active`, `archived`, or `deleted` |
| `current_version_id` | Pointer to the currently active ready version |
| `derived_from_resume_id` | Source lineage for tailored resumes |
| `opportunity_id` | Optional application/opportunity context for tailored resumes |
| `created_by_actor_id` | User or authorized admin/service actor that created it |
| `created_at`, `updated_at` | Operational timestamps |
| `archived_at`, `deleted_at` | Lifecycle and soft-deletion timestamps |

Constraints enforce at most one non-deleted Base Resume per user. A tailored lineage cannot point to another user's resume or opportunity.

#### Resume Version

| Field | Purpose |
|---|---|
| `id` | Stable identifier for this immutable snapshot |
| `user_id`, `resume_id` | Tenant and parent lineage |
| `version_number` | Monotonically increasing number within the resume |
| `status` | `processing`, `needs_review`, `ready`, `failed`, or `tombstoned` |
| `document_schema_version` | Canonical Resume JSON schema version |
| `document_json` | Complete normalized resume document |
| `document_text` | Derived plain text for search and deterministic analysis |
| `document_hash` | SHA-256 of the complete canonical document for integrity and exact reproduction |
| `content_hash` | SHA-256 of a defined semantic projection that excludes identity, timestamps, execution metadata, and presentation-only settings |
| `source_file_id` | Optional original uploaded file |
| `parent_version_id` | Immediately preceding version in the lineage |
| `derived_from_version_id` | Source version for tailoring or import derivation |
| `restored_from_version_id` | Historical version restored into this new version |
| `creation_reason` | `initial_upload`, `resume_update`, `builder_publish`, `tailoring`, `restore`, or migration |
| `parser_name`, `parser_version` | Parser provenance when created from a file |
| `normalizer_version` | Normalization contract used |
| `validation_summary` | Small status summary; detailed findings live separately |
| `created_by_actor_id` | Actor responsible for publication |
| `created_at`, `ready_at`, `tombstoned_at` | Lifecycle timestamps |

Once `status=ready`, document content and provenance columns are immutable. A processing row may be finalized exactly once by the responsible job.

#### Resume Snapshot

A ready Resume Version is the canonical snapshot. A separate snapshot table is deliberately not introduced in Phase 1 because it would duplicate immutable content. A consumer records `resume_version_id` and `document_hash`; analysis reuse additionally records `content_hash`. A physical copy is allowed only for a legal retention boundary, exported package, provider request record, or external application submission that must remain independent of later deletion policy.

#### Resume Draft

| Field | Purpose |
|---|---|
| `id`, `user_id`, `resume_id` | Identity and ownership |
| `base_version_id` | Ready version from which editing started |
| `document_json` | Mutable canonical-shaped working document |
| `revision` | Integer optimistic-lock counter |
| `status` | `active`, `publishing`, `published`, or `abandoned` |
| `editor_state` | Presentation-only state such as selection or panel preferences; size-limited |
| `last_saved_at`, `created_at`, `updated_at` | Autosave and lifecycle timestamps |
| `published_version_id` | Resulting immutable version after successful publication |

Drafts avoid creating a permanent version for every keystroke. `revision` and ETags prevent one browser tab from silently overwriting another.

#### Resume File

| Field | Purpose |
|---|---|
| `id`, `user_id` | Identity and ownership |
| `purpose` | `source`, `artifact`, `asset`, `report`, or `temporary` |
| `bucket`, `object_path` | Private storage location; never accepted from the client after creation |
| `original_name`, `safe_name` | Display name and sanitized server name |
| `declared_mime`, `detected_mime`, `extension` | Upload and verified file types |
| `byte_size`, `sha256` | Limits, integrity, deduplication, and audit |
| `security_status` | `quarantined`, `scanning`, `clean`, `rejected`, `deleted` |
| `scan_engine`, `scan_version`, `scan_result` | Malware and content validation provenance |
| `retention_class` | Policy identifier rather than an ad hoc date calculation |
| `created_at`, `verified_at`, `deleted_at` | Lifecycle timestamps |

#### Resume Section

Resume sections are stored canonically inside `document_json`. A derived `resume_version_sections` read model provides queryability without becoming a second source of truth.

| Field | Purpose |
|---|---|
| `resume_version_id`, `user_id` | Exact source and tenant |
| `section_id` | Stable ID from canonical JSON |
| `section_type` | Summary, experience, education, skills, projects, or custom |
| `position` | Display order |
| `plain_text` | Search and lightweight analysis projection |
| `section_json` | Bounded section projection for specialized consumers |

This table is rebuildable from Resume JSON. If it disagrees with the version, the version wins.

#### Resume Metadata

Metadata is not a separate entity or key-value table. Stable metadata belongs in Resume Version columns or the canonical JSON `metadata` object. Extensible integration-specific metadata belongs in namespaced JSON `extensions`. An EAV metadata table is rejected because it weakens type safety, constraints, migrations, and discoverability.

#### Resume Analysis

| Field | Purpose |
|---|---|
| `id`, `user_id`, `resume_version_id` | Identity, owner, and exact input |
| `analysis_type` | `general`, `ats`, `job_match`, `credibility`, `timeline`, `github_consistency`, `linkedin_consistency`, or future type |
| `status` | `queued`, `running`, `succeeded`, `partial`, `failed`, or `cancelled` |
| `methodology_id`, `methodology_version` | Reproducible rule/scoring contract |
| `context_type`, `context_id` | Optional opportunity, job description, or target role |
| `context_hash` | Detects changed job descriptions or source context |
| `input_hash` | Resume content hash plus relevant context and evidence versions |
| `engine_type`, `engine_name`, `engine_version` | Deterministic or AI execution provenance |
| `result_json` | Versioned machine-readable output |
| `confidence` | Overall confidence where meaningful |
| `job_id`, `attempt_count` | Operational link to asynchronous execution |
| `started_at`, `completed_at`, `created_at` | Timing and SLO measurement |
| `error_code`, `error_summary` | Safe failure information without provider secrets |

#### Resume Score

| Field | Purpose |
|---|---|
| `id`, `analysis_id`, `user_id` | Identity and ownership |
| `dimension` | Named score such as clarity, evidence, structure, role fit, or ATS readability |
| `value` | Normalized 0 to 100 result |
| `confidence` | 0 to 1 confidence, distinct from score |
| `weight` | Weight used in the parent methodology |
| `methodology_version` | Protects comparisons across rule changes |
| `explanation` | Short user-readable rationale |
| `evidence_refs` | Stable finding or document item references |

Scores are observations, not fields on the Resume Version. An overall score without methodology is misleading and must not overwrite historical values when scoring changes.

#### Resume Report

| Field | Purpose |
|---|---|
| `id`, `user_id`, `resume_version_id` | Identity, owner, and exact resume |
| `analysis_id` | Primary analysis execution |
| `report_type` | General checker, job match, interview readiness, or other report |
| `schema_version` | Report contract version |
| `status` | `generating`, `ready`, `partial`, `failed`, `superseded` |
| `report_json` | Summary, ordered groups, recommendations, and references |
| `generated_at` | Creation time |
| `superseded_by_report_id` | Optional newer report under the same methodology/context |

#### Report Finding

| Field | Purpose |
|---|---|
| `id`, `report_id`, `user_id` | Identity and scope |
| `finding_key` | Stable methodology-defined key |
| `category`, `severity` | Grouping and priority |
| `title`, `summary` | User-readable presentation |
| `document_item_refs` | Exact section, entry, or bullet IDs |
| `evidence_refs` | Supporting or contradicting evidence |
| `confidence` | Confidence in the finding |
| `rule_version` | Rule that produced it |
| `resolution_status` | `open`, `dismissed`, `applied`, `not_applicable` |
| `resolved_in_version_id` | Version that addressed it, when known |

#### Resume Artifact

| Field | Purpose |
|---|---|
| `id`, `user_id`, `resume_version_id` | Identity, owner, exact source |
| `artifact_type` | `pdf`, `docx`, `json`, `preview_image`, or `report_pdf` |
| `template_version_id` | Immutable template version used |
| `render_options` | Validated, bounded presentation options |
| `render_hash` | Content, template, options, and renderer hash |
| `renderer_name`, `renderer_version` | Reproduction metadata |
| `file_id` | Generated private file |
| `status` | `queued`, `rendering`, `ready`, `failed`, or `expired` |
| `created_at`, `ready_at`, `expires_at` | Lifecycle and retention |

#### Resume Asset

| Field | Purpose |
|---|---|
| `id`, `user_id`, `file_id` | Identity, owner, backing file |
| `asset_type` | Profile image, project image, portfolio attachment, or custom asset |
| `title`, `alt_text` | Accessible presentation metadata |
| `privacy` | Private, user-shareable, or public-by-explicit-action |
| `source` | Upload, GitHub, portfolio, or another approved source |
| `created_at`, `deleted_at` | Lifecycle |

Profile photos are not part of the default ATS-safe canonical resume and require explicit template support.

#### Career Evidence and Resume Relationship

| Entity | Important fields | Purpose |
|---|---|---|
| `career_evidence` | type, claim, normalized value, source, provenance, verification status, confidence, freshness, sensitivity | User-owned fact or evidence candidate used across Career Profile and Resume OS |
| `resume_evidence_links` | resume version, document item ID, evidence ID, relation, confidence | Explains whether evidence supports, derives, or contradicts a resume claim |
| `profile_sources` | provider type, account URL/identifier, consent, status, refresh policy | Represents GitHub, LinkedIn, manual, portfolio, or future sources |
| `profile_source_snapshots` | source ID, fetched/imported time, source revision/ETag, raw-safe payload, normalized payload, hash | Immutable external or user-provided observations |

Generic polymorphic relationship tables are avoided for core integrity. Parent, derived, restored, opportunity, evidence, and application relations use explicit typed references. New relationship types should be added only when their semantics and deletion behavior are clear.

#### Resume Timeline, Event, and Application Link

| Entity | Purpose |
|---|---|
| `career_timeline_events` | User-visible chronology of uploads, confirmations, version publications, applications, interviews, and outcomes |
| `domain_event_outbox` | Reliable technical integration events committed with domain changes |
| `resume_audit_log` | Security and administrative record of who changed or accessed sensitive resume state |
| `application_resume_links` | Exact resume version and optional artifact used for draft, submission, or interview preparation |

User-visible timeline events and technical domain events are intentionally separate. The timeline may be corrected or filtered for user experience; the outbox is an operational delivery mechanism; the audit log is append-only security evidence.

#### Career Timeline Event

| Field | Purpose |
|---|---|
| `id`, `user_id` | Identity and owner |
| `event_type` | Controlled user-facing type, such as resume updated, application submitted, or interview completed |
| `occurred_at` | When the event happened in the system |
| `effective_at` | Optional real-world date when it differs from system time |
| `source_type`, `source_id` | Typed origin such as version, application, interview, or evidence record |
| `title`, `summary` | Bounded user-readable presentation |
| `visibility` | Private by default; future explicit sharing policy |
| `metadata` | Versioned, bounded display metadata without raw resume payload |
| `correction_of_event_id` | Optional prior event corrected by this entry |
| `created_at`, `deleted_at` | Lifecycle; correction is preferred to silent mutation |

#### Application Resume Link

| Field | Purpose |
|---|---|
| `id`, `user_id`, `application_id` | Identity, owner, and application |
| `resume_version_id` | Exact immutable version used |
| `artifact_id` | Optional exact rendered file used |
| `role` | `considered`, `tailored_draft`, `submitted`, `interview_source`, or audited correction |
| `linked_by_actor_id` | User/admin/service actor responsible |
| `linked_at` | When the association became effective |
| `supersedes_link_id` | Optional correction/replacement link |
| `notes` | Bounded non-sensitive operational context |

#### Resume Template and Template Version

| Entity/field | Purpose |
|---|---|
| Template `id`, `slug` | Stable catalog identity and route-safe key |
| Template `name`, `status`, `audience` | User display, published/archived lifecycle, and intended use |
| Template `capabilities` | Supported sections, page sizes, columns, images, and accessibility/ATS metadata |
| Template Version `id`, `template_id`, `version` | Immutable template release identity |
| Template Version `definition` | Validated design tokens and layout rules, never arbitrary executable code |
| Template Version `supported_schema_range` | Canonical Resume JSON compatibility |
| Template Version `asset_manifest` | Versioned fonts/images with integrity references |
| Template Version `renderer_contract_version` | Required renderer interface |
| Template Version `published_at`, `retired_at` | Availability lifecycle without mutating old artifacts |

#### Upload Session and Validation Result

| Entity/field | Purpose |
|---|---|
| Upload Session `id`, `user_id` | Identity and owner |
| Upload Session `intent` | Create Base Resume or update existing Base Resume |
| Upload Session `expected_name`, `expected_mime`, `expected_bytes`, `expected_hash` | Bounded upload declaration |
| Upload Session `object_path`, `file_id` | Server-created target and eventual file record |
| Upload Session `status`, `expires_at`, `completed_at` | Lifecycle and orphan cleanup |
| Upload Session `idempotency_key` | Prevents duplicate completion/parse scheduling |
| Validation Result `id`, `user_id`, `resume_version_id` | Identity, owner, and exact candidate |
| Validation Result `validator`, `validator_version`, `category` | Reproducible schema, semantic, quality, or trust validator |
| Validation Result `status`, `issues`, `summary` | Pass/warn/fail and bounded structured issues |
| Validation Result `created_at` | Execution time |

#### Operational Job, Event Receipt, and Idempotency Record

| Entity/field | Purpose |
|---|---|
| Job `id`, `job_type`, `user_id`, `aggregate_id` | Work identity, owner, and related domain resource |
| Job `status`, `priority`, `available_at` | Queue scheduling state |
| Job `attempt_count`, `max_attempts` | Retry policy |
| Job `lease_owner`, `lease_expires_at` | Crash-safe worker claim |
| Job `operation_key`, `input_hash` | Idempotent execution and deduplication |
| Job `correlation_id`, `trace_id` | End-to-end observability |
| Job `last_error_code`, `completed_at` | Safe failure/result state |
| Event Receipt `consumer_name`, `event_id`, `processed_at`, `result_hash` | Prevents duplicate side effects and supports replay audit |
| API Idempotency `user_id`, `route_key`, `idempotency_key` | Uniquely scopes a client command |
| API Idempotency `request_hash`, `response_status`, `response_reference`, `expires_at` | Rejects key reuse with different input and replays the first result |

#### Resume Audit Log

| Field | Purpose |
|---|---|
| `id`, `user_id` | Record identity and affected tenant |
| `actor_type`, `actor_id` | User, admin, worker, or system actor |
| `action` | Stable action code |
| `target_type`, `target_id` | Resource affected or accessed |
| `purpose`, `reason` | Required context for sensitive admin operations |
| `before_summary`, `after_summary` | Redacted field-level change summary, never full resume text |
| `request_id`, `trace_id`, `ip_hash`, `session_id` | Investigation context with privacy controls |
| `result`, `error_code` | Success/failure outcome |
| `created_at` | Immutable event time |

## 5. Database Architecture

### 5.1 Proposed table catalog

| Table | Source of truth | Retention character |
|---|---|---|
| `resumes` | Logical resume lineage and current pointer | Long-lived, soft deletable |
| `resume_versions` | Immutable canonical resume snapshots | Long-lived, tombstonable |
| `resume_drafts` | Mutable editor work | Short/medium-lived |
| `resume_files` | Private object metadata and security status | Policy-driven |
| `resume_version_sections` | Rebuildable section projection | Same as source version |
| `resume_upload_sessions` | Upload intent and completion state | Short-lived |
| `resume_validation_results` | Schema and quality validation details | Same as version or policy |
| `resume_analyses` | Immutable analysis executions | Long-lived enough for comparison |
| `resume_scores` | Methodology-specific score dimensions | Same as analysis |
| `resume_reports` | User-readable report contracts | Long-lived or policy-driven |
| `resume_findings` | Actionable item-level report details | Same as report |
| `resume_artifacts` | Generated output manifests | Manifest long-lived; bytes policy-driven |
| `resume_assets` | User-managed supporting assets | Until deletion/policy |
| `resume_templates` | Stable template identities | Permanent catalog |
| `resume_template_versions` | Immutable template definitions | Permanent for reproducibility |
| `career_evidence` | Confirmed facts and evidence candidates | Career Profile policy |
| `resume_evidence_links` | Resume item-to-evidence graph | Same as version/evidence |
| `profile_sources` | User-approved external/manual source connection | Until revoked/deleted |
| `profile_source_snapshots` | Immutable source observations | Freshness and retention policy |
| `application_resume_links` | Exact version/artifact used by an application | Application retention policy |
| `career_timeline_events` | User-visible career chronology | Long-lived |
| `resume_jobs` | Durable asynchronous work | Operational retention |
| `domain_event_outbox` | Undelivered/delivered integration events | Operational retention |
| `event_receipts` | Consumer idempotency records | Operational retention |
| `api_idempotency_keys` | Request deduplication and response replay | Short/medium-lived |
| `resume_audit_log` | Sensitive access and admin action trail | Compliance policy |

### 5.2 Relationship diagram

```mermaid
erDiagram
    USER ||--o{ RESUME : owns
    RESUME ||--o{ RESUME_VERSION : contains
    RESUME ||--o{ RESUME_DRAFT : edits
    RESUME_VERSION ||--o{ RESUME_ANALYSIS : analyzed_by
    RESUME_ANALYSIS ||--o{ RESUME_SCORE : produces
    RESUME_ANALYSIS ||--o{ RESUME_REPORT : summarized_as
    RESUME_REPORT ||--o{ RESUME_FINDING : contains
    RESUME_VERSION ||--o{ RESUME_ARTIFACT : renders
    RESUME_TEMPLATE ||--o{ RESUME_TEMPLATE_VERSION : versions
    RESUME_TEMPLATE_VERSION ||--o{ RESUME_ARTIFACT : styles
    RESUME_FILE ||--o| RESUME_VERSION : sources
    RESUME_FILE ||--o| RESUME_ARTIFACT : stores
    RESUME_VERSION ||--o{ RESUME_VERSION_SECTION : projects
    RESUME_VERSION ||--o{ RESUME_EVIDENCE_LINK : cites
    CAREER_EVIDENCE ||--o{ RESUME_EVIDENCE_LINK : supports
    PROFILE_SOURCE ||--o{ PROFILE_SOURCE_SNAPSHOT : captures
    APPLICATION ||--o{ APPLICATION_RESUME_LINK : uses
    RESUME_VERSION ||--o{ APPLICATION_RESUME_LINK : submitted_as
```

### 5.3 Ownership and foreign key rules

- Every user-owned table includes `user_id`, even when it could be inferred through several joins. This makes authorization filters explicit and reduces accidental cross-tenant queries.
- Parent tables expose composite uniqueness on `(id, user_id)`. Child references use `(parent_id, user_id)` where PostgreSQL modeling permits it. This makes cross-user links fail at the database boundary.
- `resume.current_version_id` must reference a ready version in the same resume. Because a simple foreign key cannot enforce status, the activation command validates and updates this pointer in one transaction.
- Version numbers are unique per resume. They are allocated under a row/advisory lock or equivalent transactional serialization.
- Content hashes are indexed for reuse but are not globally unique because identical user content must not create a cross-tenant inference channel.
- User deletion does not depend on a single huge cascade. It marks access-revoking roots first, then purges dependent data and storage in bounded, retryable batches.

### 5.4 Core indexes

| Table | Index | Reason |
|---|---|---|
| `resumes` | unique partial `(user_id)` where kind is base and not deleted | Exactly one active Base Resume lineage |
| `resumes` | `(user_id, status, updated_at desc)` | User resume listing |
| `resume_versions` | unique `(resume_id, version_number)` | Version sequence integrity |
| `resume_versions` | `(user_id, resume_id, created_at desc)` | History reads |
| `resume_versions` | `(user_id, content_hash)` | Per-user semantic deduplication and analysis cache lookup |
| `resume_drafts` | `(user_id, resume_id, status, updated_at desc)` | Active draft lookup and cleanup |
| `resume_files` | `(user_id, security_status, created_at)` | Validation queues and user file reads |
| `resume_files` | `(user_id, sha256, byte_size)` | Per-user duplicate detection |
| `resume_analyses` | `(user_id, resume_version_id, analysis_type, created_at desc)` | History and latest result |
| `resume_analyses` | `(user_id, input_hash, methodology_version, status)` | Safe result reuse |
| `resume_scores` | `(analysis_id, dimension)` unique | One dimension per analysis |
| `resume_reports` | `(user_id, resume_version_id, report_type, generated_at desc)` | Report history |
| `resume_findings` | `(report_id, severity, category)` | Workbench filtering |
| `resume_artifacts` | `(user_id, render_hash, status)` | Render deduplication |
| `profile_source_snapshots` | `(source_id, captured_at desc)` | Fresh source lookup |
| `application_resume_links` | `(application_id, role, created_at desc)` | Submission lineage |
| `resume_jobs` | `(status, available_at, priority)` | Worker claiming |
| `domain_event_outbox` | `(delivery_status, available_at, created_at)` | Event dispatch |
| `event_receipts` | unique `(consumer_name, event_id)` | Idempotent consumption |
| `api_idempotency_keys` | unique `(user_id, route_key, idempotency_key)` | Request replay safety |

JSONB GIN indexes are not part of the default foundation. Add narrow indexes after query telemetry proves that JSON path searches are both frequent and too slow. Full-text search over derived section text may later use PostgreSQL text search or a dedicated search service, not ad hoc JSON scans.

### 5.5 Constraints and validation

- Status, kind, purpose, and relation fields use constrained values. PostgreSQL enums are acceptable only for highly stable values; lookup/check constraints are easier to evolve for product taxonomies.
- Scores are constrained to 0 through 100; confidence and weights to 0 through 1.
- File byte size is positive and bounded by the relevant upload policy.
- Object paths are unique and server-generated.
- A ready artifact requires a clean file and a ready source version.
- A report references an analysis for the same user and version.
- A draft's published version is set only when status becomes `published`.
- Timestamps are stored as UTC `timestamptz`; user time zones affect presentation only.
- Canonical JSON and report JSON are validated at the application boundary and revalidated in workers. Database checks cover shape/version presence, not the entire schema, because duplicating JSON Schema logic in SQL would be brittle.

### 5.6 Soft deletion and immutability

Root user-facing entities use `deleted_at` to revoke normal access immediately and support a defined recovery window. Immutable versions use `tombstoned_at`; their content is not mutated to simulate deletion. Security or legal erasure is a separate purge operation that removes bytes and personally identifiable payloads according to policy while retaining only non-identifying operational proof when legally required.

Administrative restore of a deleted root is audited. User restore of resume content creates a new version. Audit logs and event outbox records are append-only; corrections are represented by a later compensating record.

### 5.7 Partitioning and archival

Do not partition core resume/version tables initially. PostgreSQL declarative partitioning is useful for very large append-heavy tables but adds operational and query-planning complexity. Consider monthly partitions for `resume_audit_log`, `career_timeline_events`, `domain_event_outbox`, and completed `resume_jobs` when measured row volume, retention deletion cost, or index size justifies it. See [PostgreSQL table partitioning](https://www.postgresql.org/docs/17/ddl-partitioning.html).

## 6. Canonical Resume JSON Specification

### 6.1 Purpose and rules

Canonical Resume JSON is the universal semantic format for parsing, editing, analysis, tailoring, evidence mapping, templates, export, applications, and future integrations. It describes resume meaning, not an editor's DOM, a PDF layout tree, a parser's raw response, or a provider-specific AI payload.

The contract uses [JSON Schema Draft 2020-12](https://json-schema.org/specification). Each document declares `schemaVersion` using semantic versioning. Writers produce the newest supported version; readers support the current and immediately previous major-compatible versions. Schema migrations are pure, deterministic transformations with fixtures and content-hash verification.

Stable item IDs are mandatory for sections, entries, and bullets. They allow exact apply-fix behavior, comments, evidence, report findings, comparison, and collaborative editing without unreliable text matching.

### 6.2 Canonical shape

The following is a representative document shape, not application implementation code:

```json
{
  "schemaVersion": "1.0.0",
  "documentId": "uuid",
  "locale": "en-IN",
  "basics": {
    "name": "Person Name",
    "headline": "Software Engineer",
    "email": "person@example.com",
    "phone": "+91...",
    "location": {
      "city": "Bengaluru",
      "region": "Karnataka",
      "countryCode": "IN",
      "display": "Bengaluru, Karnataka"
    },
    "links": [
      {
        "id": "uuid",
        "type": "linkedin",
        "url": "https://www.linkedin.com/in/example",
        "label": "LinkedIn",
        "verificationStatus": "user_confirmed"
      }
    ]
  },
  "summary": {
    "id": "uuid",
    "text": "Concise professional summary.",
    "evidenceRefs": []
  },
  "experience": [],
  "education": [],
  "skills": [],
  "projects": [],
  "certifications": [],
  "awards": [],
  "publications": [],
  "languages": [],
  "volunteering": [],
  "customSections": [],
  "presentation": {},
  "metadata": {},
  "provenance": {},
  "aiMetadata": {},
  "extensions": {}
}
```

`documentId` identifies the logical resume document and stays stable across versions in that lineage. It is regenerated when content is imported into a different lineage and is never used for authorization. Database ownership and version identity remain authoritative.

Two hashes remove an important ambiguity. `document_hash` covers the complete immutable canonical payload for integrity. `content_hash` covers a documented semantic projection that excludes `documentId`, item IDs, timestamps, provenance execution details, AI execution metadata, and presentation-only choices. Analyses use `content_hash` plus context and evidence hashes; artifact rendering uses `document_hash` plus template, renderer, and presentation options.

### 6.3 Common value objects

| Object | Fields and rules |
|---|---|
| Stable ID | UUID/ULID-compatible opaque string; generated once and preserved through edits when semantic identity remains |
| Partial date | `value` as `YYYY`, `YYYY-MM`, or full date only when required; `precision` is `year`, `month`, or `day`; no fabricated day/month |
| Date range | `start`, optional `end`, `isCurrent`; current entries omit end |
| Link | ID, controlled type, normalized HTTPS URL, optional label, verification status |
| Bullet | ID, text, optional evidence refs, tags, provenance refs; no embedded HTML |
| Location | Optional city, region, country code, and display string; omit unknown fields |
| Source reference | Source type, source snapshot/file ID, locator, extraction confidence, user confirmation status |
| Money/metric | Original display string plus normalized value/unit only when explicitly present or user confirmed |

Unknown optional values are omitted rather than represented as empty strings. An empty array means the section is known to contain no entries. Dates preserve source precision; `2024` must not be normalized to January 1, 2024.

### 6.4 Section contracts

#### Personal information and social links

Required: `name` after user review. Optional: headline, email, phone, location, and links. Date of birth, gender, marital status, government identifiers, and profile image are excluded by default because they are not needed for the core career workflow and increase privacy and bias risk. Jurisdiction- or template-specific support must be explicit.

Link types include LinkedIn, GitHub, portfolio, personal site, X, Dev.to, Hashnode, Medium, YouTube, Kaggle, LeetCode, Codeforces, HackerRank, CodeChef, and custom. URLs are normalized and validated, but validation does not imply ownership.

#### Summary

Fields: stable ID, plain text, evidence references, provenance references, and optional target-role context. The canonical summary does not contain rich layout. Emphasis is a presentation concern unless semantic marks become necessary later.

#### Experience

Each entry contains: ID, organization, role, employment type when known, location, date range, summary, bullets, skills, links, evidence references, and source references. Organization and role are distinct. Bullets are individual addressable objects. Metrics retain their source evidence and confirmation status.

#### Education

Each entry contains: ID, institution, credential/degree, field of study, location, date range or expected graduation, grade with scale when explicitly supplied, honors, coursework, activities, links, evidence, and source references. Grade is not inferred from percentages or GPA conversions.

#### Skills

Each skill has: ID, canonical name, user display name, category, optional proficiency label, evidence references, source references, and verification status. The system may maintain aliases in a separate skill taxonomy, but Resume JSON preserves the user's intended wording. AI-inferred skills remain candidates until confirmed.

#### Projects

Each project has: ID, name, role, organization/context, date range, description, bullets, technologies, links, evidence references, source references, and optional repository source link. A GitHub repository can support a project but does not automatically prove every claimed outcome.

#### Certifications

Fields: ID, name, issuing organization, issue date, optional expiry date, credential ID, verification URL, evidence, and source. Expired credentials remain historically accurate and are marked, not silently removed.

#### Awards

Fields: ID, title, issuer, date, description, evidence, and source.

#### Publications

Fields: ID, title, publisher/venue, authors, publication date, URL/DOI, summary, evidence, and source.

#### Languages

Fields: ID, language, optional proficiency using a controlled framework or user label, evidence, and source. The UI must not pretend proficiency was independently verified unless it was.

#### Volunteering and custom sections

Volunteering follows the experience structure. A custom section contains ID, title, type hint, position, and structured entries composed of headings, subheadings, dates, links, descriptions, and bullets. Arbitrary executable HTML, script, and unbounded nested JSON are forbidden.

### 6.5 Presentation contract

`presentation` stores semantic preferences that can move across templates:

- section order and section visibility;
- template ID and preferred template version range;
- density, font preset, base font size, spacing, and bullet style from controlled values;
- page size and locale;
- optional color tokens meeting contrast requirements.

It must not store pixel coordinates for every text node in v1. Templates own layout. Highly visual freeform resumes may later use a separate layout document that still references canonical item IDs.

### 6.6 Metadata and provenance

`metadata` includes document language, target roles, source type, created time, updated time, creator actor type, and quality status. Database identity, ownership, lifecycle, and access control remain relational and are not trusted from this object.

`provenance` maps document item IDs to source references, extraction confidence, confirmation status, and last confirmation time. It supports the Phase 0 truth-preserving product promise.

`aiMetadata` may contain provider-neutral metadata: whether AI assisted, operation type, suggestion IDs, model family alias, prompt policy version, completion time, and user acceptance status. It must not store provider secrets, hidden prompts, raw chain-of-thought, or unbounded provider responses.

`extensions` is namespaced, for example `talentlaunch.github` or a future enterprise namespace. Extension payloads have size limits and versioned owners. Unknown extensions are preserved by round-trip transformations but ignored by consumers that do not understand them.

### 6.7 Validation layers

1. **Syntactic validation:** valid JSON and declared schema version.
2. **Schema validation:** required fields, types, controlled values, maximum lengths, and nesting limits.
3. **Referential validation:** unique stable IDs and valid internal evidence references.
4. **Semantic validation:** valid date ranges, no current entry with an end date, URL normalization, score-independent content rules.
5. **Quality validation:** missing contact information, weak bullets, sparse evidence, or likely parsing ambiguity. These are findings, not schema failures.
6. **Trust validation:** AI-added factual changes require evidence or user confirmation.
7. **Presentation validation:** selected template supports visible sections and content fits within bounded rendering policy.

Both hashes use SHA-256 over deterministic canonical serialization, such as the method standardized by [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html). The schema owns the exact semantic projection so two services cannot make different exclusion choices.

## 7. Resume Lifecycle and State Machines

### 7.1 End-to-end lifecycle

```mermaid
flowchart TD
    A["Create upload session"] --> B["Upload to private quarantine"]
    B --> C["Verify size, type, signature, and hash"]
    C -->|Rejected| X["Record safe rejection and expire bytes"]
    C -->|Accepted| D["Malware and content scan"]
    D -->|Clean| E["Extract text and structure"]
    D -->|Unsafe| X
    E --> F["Normalize to canonical Resume JSON"]
    F --> G["Schema and semantic validation"]
    G -->|Ambiguous| H["Create Version 1 as needs review"]
    G -->|Confident| I["Create Version 1 as ready"]
    H --> J["User reviews and confirms"]
    J --> I
    I --> K["Activate current Base Resume version"]
    K --> L["Queue deterministic analyses"]
    L --> M["Queue optional AI enrichment"]
    M --> N["Generate scores, findings, and report"]
    N --> O["Enable builder, export, tailoring, applications, and interview use"]
    O --> P["Create mutable draft"]
    P --> Q["Publish immutable next version"]
    Q --> K
```

The first accepted and confirmed version establishes the Base Resume. A rejected upload never becomes a resume. A partially parsed upload may become `needs_review` so the user can correct extraction without losing the original file.

### 7.2 Upload session states

| State | Allowed next states | Meaning |
|---|---|---|
| `created` | `uploading`, `expired`, `cancelled` | Server issued a bounded upload destination |
| `uploading` | `uploaded`, `expired`, `cancelled` | Client is transferring bytes |
| `uploaded` | `scanning`, `rejected` | Completion callback verified object presence and declared limits |
| `scanning` | `accepted`, `rejected` | Type, signature, malware, decompression, and parser safety checks run |
| `accepted` | terminal for session | Clean file may enter parsing |
| `rejected` | terminal for session | File cannot be used; safe reason is visible |
| `expired` | terminal for session | Upload was not completed in time |
| `cancelled` | terminal for session | User or system cancelled before acceptance |

Completion is idempotent. Repeating it returns the same accepted/rejected resource. It never creates duplicate parse jobs.

### 7.3 Resume version states

| State | Allowed next states | Invariant |
|---|---|---|
| `processing` | `needs_review`, `ready`, `failed` | Document is not yet consumable as current |
| `needs_review` | `ready`, `failed`, `tombstoned` | User correction or confirmation is required |
| `ready` | `tombstoned` | Document and provenance are immutable |
| `failed` | `tombstoned` | Failure is preserved for diagnosis; retry creates a new execution or version candidate |
| `tombstoned` | terminal | Hidden from normal use; restoration creates a new version |

Only a ready version can be `resumes.current_version_id`, linked as submitted, analyzed as a final report, or rendered as a final artifact. Preview rendering of a draft is explicitly marked as a preview and is not an application artifact.

### 7.4 Draft states

| State | Allowed next states | Behavior |
|---|---|---|
| `active` | `publishing`, `abandoned` | Autosave with optimistic concurrency |
| `publishing` | `published`, `active` | Validation and atomic version creation are in progress |
| `published` | terminal | Points to one created version |
| `abandoned` | terminal | Retained briefly, then purged according to draft policy |

The publish operation validates the draft, creates the immutable version, advances the current pointer when appropriate, and appends an outbox event in one transaction. If any database step fails, none of these changes are visible.

### 7.5 Analysis and report states

| Entity | States | Notes |
|---|---|---|
| Analysis | `queued`, `running`, `succeeded`, `partial`, `failed`, `cancelled` | `partial` preserves deterministic output when an optional provider fails |
| Report | `generating`, `ready`, `partial`, `failed`, `superseded` | A newer report does not mutate historical reports |
| Artifact | `queued`, `rendering`, `ready`, `failed`, `expired` | Expiry may remove bytes while retaining the render manifest |
| External source snapshot | `requested`, `fetching`, `ready`, `stale`, `failed`, `revoked` | Revocation stops refresh and access under the source policy |

### 7.6 Update, compare, and restore

**Update Resume** creates or reuses an active draft based on the current version. It does not erase the old version. Publication increments the version number and makes the new ready version current.

**Compare Versions** uses stable item IDs first, then semantic matching for content imported from unrelated files. The comparison records added, removed, moved, and modified sections/items; score changes are compared only when methodology versions are compatible.

**Restore Version** creates a new version with `restored_from_version_id` set to the chosen historical version. Its version number remains monotonic. It never moves the current pointer backward to an old row because that would make the history non-linear and undermine auditability.

### 7.7 Tailoring lifecycle

1. Select an exact ready source version and an opportunity/job description.
2. Normalize and hash the opportunity context.
3. Generate grounded change proposals linked to source item IDs and evidence.
4. Present additions, removals, and rewrites for approval.
5. Save accepted changes to a tailored draft.
6. Publish a new version in a tailored resume lineage.
7. Render an application artifact using an exact template version.
8. Link the version and artifact to the application as `draft` or `submitted`.

Tailoring never changes employment dates, metrics, skills, or credentials without evidence or explicit user confirmation.

### 7.8 Lifecycle events

Important transitions append domain events in the same database transaction. Event names and payload contracts are detailed in Section 10. A state transition without its outbox event is a transaction failure, not a partially successful operation.

## 8. Storage Strategy and Retention

### 8.1 Storage classes

| Storage class | Examples | Storage location | Access |
|---|---|---|---|
| Quarantine | Newly uploaded PDF/DOCX before validation | Separate private bucket or isolated prefix | Scanner/worker only |
| Source | Accepted original PDF/DOCX | Private resume source bucket/prefix | Owner through short signed URL; authorized workers |
| Artifact | Generated resume PDF/DOCX/JSON and previews | Private artifact bucket/prefix | Owner through short signed URL; explicit public share later |
| Report artifact | Diagnostic report PDF | Private report bucket/prefix | Owner/admin-by-policy through signed URL |
| Asset | User-uploaded image or portfolio attachment | Private asset bucket/prefix | Policy-specific signed access |
| Transient | Parser intermediate, render scratch data | Ephemeral local/temporary object storage | Worker only, short TTL |

Supabase private buckets require an authenticated request or signed URL; bucket-level file size and MIME restrictions can provide an additional boundary. See [Supabase Storage bucket fundamentals](https://supabase.com/docs/guides/storage/buckets/fundamentals) and [file limits](https://supabase.com/docs/guides/storage/uploads/file-limits).

### 8.2 Object path policy

Object paths are opaque, server-generated, and tenant-prefixed for operations, not for authorization alone:

```text
users/{userId}/resumes/{resumeId}/versions/{versionId}/source/{fileId}.{ext}
users/{userId}/resumes/{resumeId}/versions/{versionId}/artifacts/{artifactId}.{ext}
users/{userId}/reports/{reportId}/{artifactId}.pdf
users/{userId}/assets/{assetId}/{fileId}.{ext}
quarantine/{uploadSessionId}/{fileId}.upload
```

Original names remain metadata and are never used directly as object keys. Paths are stored in `resume_files`; clients cannot choose or modify them after upload creation.

### 8.3 Upload strategy

For small current traffic, server-mediated upload may remain as a compatibility path. The scale target uses direct-to-storage signed upload sessions so application servers do not buffer multi-megabyte documents. The server creates a bounded session with expected size, type, expiry, and object path. After upload, the client calls completion; a worker verifies object metadata and file signature before parsing.

An upload being present in Storage does not make it trusted. It remains quarantined until content validation and malware scanning succeed.

### 8.4 Retention policy

| Data | Default retention proposal | Rationale |
|---|---|---|
| Accepted original files | While the version/account is retained, unless user deletes under policy | Original evidence and reparsing |
| Canonical version JSON | While account/resume is retained | Product lineage source of truth |
| Version and report metadata | While account is retained, subject to legal/product policy | History and reproducibility |
| Generated resume/report bytes | 90 days after last access by default if reproducible; regenerate on demand | Controls storage cost while preserving manifest |
| Artifact manifest | Same as version/application linkage | Reproducibility and audit |
| Rejected/quarantined files | Maximum 24 hours after terminal state | Security diagnosis without unnecessary exposure |
| Incomplete/orphan uploads | Maximum 24 hours after session expiry | Storage hygiene |
| Active drafts | Until published plus recovery window; stale drafts reviewed after 90 days | Autosave recovery without permanent clutter |
| Abandoned drafts | 30 days | User recovery window |
| Raw AI request/response payload | Avoid by default; if operationally required, redact and retain at most 30 days | Privacy and provider debugging balance |
| Provider execution metadata | 90 days or aggregate after | Cost and reliability analysis |
| Audit records | Initial target 13 months, configurable by compliance plan | Investigation and accountability |
| Completed job/event operational records | 30 to 90 days online, then aggregate/archive | Replay and observability |

These are initial product policies, not legal conclusions. Final retention must be reviewed against applicable privacy requirements and enterprise contracts.

### 8.5 Secure downloads and sharing

Downloads use one-time or short-lived signed URLs, normally 5 to 10 minutes, with attachment content disposition and a safe filename. The API checks current ownership and file security status before issuing the URL. Signed URLs are never stored in the database, analytics, or logs.

Public resume sharing is a future separate aggregate with explicit user consent, revocable share IDs, optional expiry, independent analytics policy, and a render snapshot. Making the private object path public is not an acceptable sharing design.

### 8.6 Deletion workflow

1. Revoke normal reads by marking the resume/account deleted.
2. Append `resume.deletion.requested` and create bounded purge jobs.
3. Delete generated artifacts and assets in batches.
4. Delete or redact source files and canonical PII according to policy.
5. Verify no live application/share pointers remain or apply retention exceptions.
6. Record a non-sensitive purge receipt and `resume.deletion.completed`.
7. Allow encrypted backups to age out under backup retention rather than attempting unsafe in-place modification.

Object deletion is idempotent: a missing object is considered already deleted. Database rows do not claim physical deletion until Storage confirms or the retry/dead-letter process has an operator-visible exception.

## 9. API Architecture

### 9.1 API principles

- User-facing domain APIs are versioned under `/api/v1` when the foundation migration begins.
- Authentication is required unless an endpoint is explicitly a revocable public-share resource.
- `userId` is never accepted as an authorization input.
- Commands use `POST`, `PATCH`, or `DELETE`; reads use `GET` and have no refresh side effects.
- Long operations return `202 Accepted` with a resource/job URL.
- Creation and side-effect commands accept `Idempotency-Key`.
- Mutable draft updates require `If-Match` with the current ETag/revision.
- Collections use cursor pagination, stable ordering, and bounded page sizes.
- Every response includes a request ID; versioned JSON documents include their schema version.
- Errors use [RFC 9457 Problem Details](https://www.rfc-editor.org/rfc/rfc9457.html) plus a stable TalentLaunch `code`.

### 9.2 Standard resource envelope

Successful single-resource responses contain:

| Field | Purpose |
|---|---|
| `data` | Versioned resource representation |
| `meta.requestId` | Support and trace correlation |
| `meta.schemaVersion` | Contract version where applicable |
| `meta.etag` | Mutable resource concurrency token when applicable |

Collection responses additionally include `page.nextCursor` and `page.hasMore`. They do not return unbounded totals by default; exact counts are a separate, potentially cached query.

### 9.3 Upload APIs

#### `POST /api/v1/resume-uploads`

Creates a bounded upload session.

Request fields: original filename, declared MIME type, byte size, SHA-256 when the client can calculate it, and intent (`create_base` or `update_base`).

Response fields: upload session ID, accepted constraints, signed upload target, required headers, and expiry. It does not create a Resume Version yet.

Errors: unsupported format, file too large, active quota exceeded, duplicate in-progress session, and rate limit.

#### `POST /api/v1/resume-uploads/{uploadSessionId}/complete`

Confirms transfer and starts validation. Requires an idempotency key. Returns `202` with upload state and processing resource URL. Repeating completion returns the same result.

#### `GET /api/v1/resume-uploads/{uploadSessionId}`

Returns upload, scan, parse, and version-creation status safe for the owner.

### 9.4 Resume and version APIs

| Endpoint | Contract summary |
|---|---|
| `GET /api/v1/resumes/base` | Current Base Resume, current ready version summary, active draft summary, latest report summary |
| `GET /api/v1/resumes/{resumeId}` | Authorized logical resume and current pointer |
| `GET /api/v1/resumes/{resumeId}/versions?cursor=` | Cursor-paginated immutable history |
| `GET /api/v1/resume-versions/{versionId}` | Exact canonical document, provenance summary, and processing state |
| `GET /api/v1/resume-versions/{versionId}/compare?to={versionId}` | Stable item-level and section-level difference |
| `POST /api/v1/resume-versions/{versionId}/restore` | Creates a new version from a historical version; idempotent command |
| `DELETE /api/v1/resumes/{resumeId}` | Requests tombstone/purge according to policy |

Version list items include version number, creation reason, source filename, ready time, score summaries grouped by methodology, and application-use count. The API never labels scores from incompatible methodologies as a direct improvement without qualification.

### 9.5 Draft and update APIs

#### `POST /api/v1/resumes/{resumeId}/drafts`

Creates or returns the user's active draft from an exact base version. Request may specify `baseVersionId`. Response includes draft document, revision, and ETag.

#### `PATCH /api/v1/resume-drafts/{draftId}`

Accepts a bounded set of validated document operations or a full canonical document for the current revision. Requires `If-Match`. Returns the updated revision and validation summary. A stale ETag returns `409 Conflict` with the current revision and no silent overwrite.

#### `POST /api/v1/resume-drafts/{draftId}/publish`

Requires idempotency key and expected revision. Validates content and creates the next immutable version atomically. It returns `201` for immediate deterministic publication or `202` when final validation requires background work.

### 9.6 Analysis and report APIs

#### `POST /api/v1/resume-versions/{versionId}/analyses`

Request fields: analysis type, optional target role, optional authorized job-description/application reference, requested enrichment set, and methodology preference only when product policy exposes it. The server computes input hashes and ignores client-supplied scores or provider names.

Response: `202`, analysis ID, status URL, estimated class of completion time, and whether a compatible cached result was reused.

#### `GET /api/v1/resume-analyses/{analysisId}`

Returns status, dimensions, confidence, methodology, safe partial results, and linked report when available.

#### `GET /api/v1/resume-reports/{reportId}`

Returns report summary, scores, findings, exact document item references, methodology, context, and freshness. The owner can filter findings in the client without refetching sensitive content unnecessarily.

#### `POST /api/v1/resume-reports/{reportId}/findings/{findingId}/actions`

Creates a deterministic fix proposal, AI rewrite proposal, dismissal, or not-applicable decision. Applying a proposal edits a draft only. It never mutates a ready version.

### 9.7 Artifact and template APIs

| Endpoint | Behavior |
|---|---|
| `GET /api/v1/resume-templates` | Compatible published templates, capabilities, preview references, and accessibility metadata |
| `POST /api/v1/resume-versions/{versionId}/artifacts` | Requests PDF/DOCX/JSON with exact template version/options; returns existing artifact for same render hash when valid |
| `GET /api/v1/resume-artifacts/{artifactId}` | Manifest and status |
| `POST /api/v1/resume-artifacts/{artifactId}/download` | Performs authorization and returns a short signed URL |

Artifact creation is idempotent on user, version hash, template version, render options, renderer version, and artifact type.

### 9.8 Tailoring and application APIs

| Endpoint | Behavior |
|---|---|
| `POST /api/v1/opportunities/{opportunityId}/tailored-resumes` | Creates grounded proposals or a tailored draft from an exact version |
| `POST /api/v1/applications/{applicationId}/resume-links` | Links an exact ready version/artifact with role such as draft or submitted |
| `GET /api/v1/applications/{applicationId}/resume-links` | Returns lineage used through the application funnel |

The Application Service verifies the application belongs to the user and stores the exact version, not only a copied PDF URL.

### 9.9 Error contract

Problem responses contain:

| Field | Purpose |
|---|---|
| `type` | Documentation URL for the problem class |
| `title`, `status`, `detail`, `instance` | RFC 9457 fields |
| `code` | Stable machine code such as `RESUME_VERSION_CONFLICT` |
| `requestId` | Trace/support correlation |
| `retryable` | Whether the same operation may succeed without user correction |
| `fieldErrors` | Bounded validation errors keyed by canonical path |
| `currentResource` | Optional safe revision/status for conflict recovery |

Internal stack traces, SQL messages, provider payloads, storage paths, and secrets are never returned. Retryable overload responses include `Retry-After`.

### 9.10 Initial error taxonomy

- `AUTHENTICATION_REQUIRED`
- `RESOURCE_FORBIDDEN`
- `RESUME_NOT_FOUND`
- `RESUME_VERSION_NOT_READY`
- `RESUME_VERSION_CONFLICT`
- `DRAFT_REVISION_CONFLICT`
- `DOCUMENT_SCHEMA_INVALID`
- `UPLOAD_FORMAT_UNSUPPORTED`
- `UPLOAD_TOO_LARGE`
- `UPLOAD_SECURITY_REJECTED`
- `UPLOAD_EXPIRED`
- `ANALYSIS_ALREADY_RUNNING`
- `ANALYSIS_CONTEXT_INVALID`
- `PROVIDER_TEMPORARILY_UNAVAILABLE`
- `ARTIFACT_RENDER_FAILED`
- `RATE_LIMITED`
- `DEPENDENCY_UNAVAILABLE`

Codes remain stable even when internal libraries or providers change.

## 10. Event-Driven Architecture

### 10.1 Event envelope

Events follow a small [CloudEvents](https://github.com/cloudevents/spec/blob/main/cloudevents/spec.md)-compatible envelope:

| Field | Purpose |
|---|---|
| `eventId` | Globally unique delivery identity |
| `eventType` | Namespaced name such as `resume.version.activated` |
| `eventVersion` | Payload contract version |
| `source` | Owning logical module |
| `occurredAt` | Domain occurrence time |
| `aggregateType`, `aggregateId`, `aggregateVersion` | Ordering and optimistic processing context |
| `userId` | Tenant routing; queue access remains server-only |
| `actor` | User, admin, worker, or system identity reference |
| `correlationId` | Groups an end-to-end user operation |
| `causationId` | Command or event that caused this event |
| `traceId` | Observability propagation |
| `payload` | Minimal versioned facts and resource references |

Events do not include full resume text, provider tokens, signed URLs, raw files, or hidden prompts.

### 10.2 Outbox flow

```mermaid
sequenceDiagram
    participant API as Resume Command
    participant DB as PostgreSQL Transaction
    participant Outbox as Event Outbox
    participant Dispatcher as Dispatcher Worker
    participant Consumer as Domain Consumer

    API->>DB: Validate and change domain state
    API->>Outbox: Insert event in same transaction
    DB-->>API: Commit
    API-->>API: Return success or 202
    Dispatcher->>Outbox: Claim available event
    Dispatcher->>Consumer: Deliver event
    Consumer->>Consumer: Check event receipt/idempotency
    Consumer-->>Dispatcher: Acknowledge
    Dispatcher->>Outbox: Mark delivered
```

Delivery is at least once. Ordering is guaranteed only per aggregate where required, using aggregate version and worker claim rules. Consumers reject impossible gaps, retry later, or rebuild their projection from source state.

### 10.3 Event catalog

| Event | Producer | Typical consumers |
|---|---|---|
| `resume.upload.requested` | Storage | Analytics, security operations |
| `resume.upload.completed` | Storage | Scanner/Parser |
| `resume.upload.rejected` | Storage/Scanner | Notification, Analytics |
| `resume.created` | Resume | Timeline, Analytics |
| `resume.parse.started` | Parser | Status projection |
| `resume.parse.completed` | Parser | Normalizer, Timeline |
| `resume.parse.failed` | Parser | Notification, Operations |
| `resume.version.created` | Version | Section projection, validation |
| `resume.version.needs_review` | Version | Notification, UI status |
| `resume.version.activated` | Version | Analysis, Application freshness, Cache invalidation, Timeline |
| `resume.version.restored` | Version | Timeline, Analytics |
| `resume.version.tombstoned` | Version | Artifact cleanup, Application policy check |
| `resume.validation.completed` | Parser/Validator | Version, Report |
| `resume.analysis.requested` | Resume API | Analysis worker |
| `resume.analysis.completed` | Analysis | Scoring, Report, Analytics |
| `resume.analysis.partial` | Analysis | Report, Notification |
| `resume.analysis.failed` | Analysis | Notification, Operations |
| `resume.report.generated` | Report | Notification, Checker history projection |
| `resume.artifact.generated` | Artifact | Notification, Application |
| `resume.artifact.failed` | Artifact | Operations, UI status |
| `profile.github.scan.completed` | GitHub | Evidence, Analysis invalidation |
| `profile.github.scan.failed` | GitHub | Operations, UI freshness |
| `profile.linkedin.import.completed` | LinkedIn | Evidence, Analysis invalidation |
| `profile.linkedin.import.failed` | LinkedIn | Operations, UI freshness |
| `resume.template.published` | Template | Cache invalidation, Analytics |
| `application.resume.linked` | Application | Timeline, Outcome analytics |
| `resume.deletion.requested` | Resume/Account | Purge orchestrator |
| `resume.deletion.completed` | Purge | Audit, Operations |

### 10.4 Jobs versus events

A job is a command to perform work exactly for an owning worker, such as parse file or render PDF. An event is a statement that something already happened and may have many consumers. Jobs have attempts, priority, lease, timeout, and result state. Events have subscribers and receipts. Conflating them makes retries and ownership unclear.

Initial durable jobs may be implemented with a PostgreSQL jobs table and safe row claiming. Supabase Queues is a later compatible option because it provides durable pull-based queues on PostgreSQL; its service-role access must remain server-side. See [Supabase Queues quickstart](https://supabase.com/docs/guides/queues/quickstart).

### 10.5 Event evolution

- Additive optional fields are backward compatible.
- Consumers ignore unknown fields.
- Breaking semantic changes publish a new event version.
- Event transformations are tested against retained fixtures.
- Outbox retention supports bounded replay; long-term analytics events are copied to an analytics store before operational expiry.
- A replay has a new delivery attempt but the same event ID, so consumers remain idempotent.

## 11. Caching Strategy

### 11.1 Cache goals

Caching reduces repeated parsing, analysis, rendering, template loading, and external API calls. It must not become an authorization boundary or a second mutable truth store.

| Data | Key | Initial TTL/invalidation | Notes |
|---|---|---|---|
| Immutable Resume Version | user ID + version ID + document hash | 24 hours or longer; immutable | Include tenant in every key |
| Current Base Resume pointer | user ID | 30 to 60 seconds; invalidate on version activation | Small pointer, not full history |
| Resume history page | user ID + cursor/filter | Short TTL; invalidate on version event | Cursor-specific |
| Analysis result | user ID + input hash + methodology + engine version | Methodology policy, often days | Do not reuse across users by default |
| Report | user ID + analysis ID + report schema version | Long for immutable ready report | Supersession changes latest pointer only |
| Rendered artifact | user ID + render hash | Until artifact expiry | Content-addressable manifest |
| Template definition | template version ID | Long/CDN immutable | Published version never changes |
| Template catalog | locale + capabilities | Minutes; invalidate on publish/archive | No user PII |
| GitHub response | source ID + endpoint + ETag | Conditional requests; typically 6 to 24 hours | Respect provider headers and user refresh rate limits |
| LinkedIn user import | source snapshot hash | Immutable snapshot | No scraping cache |
| Signed URL | Never shared-cache | Valid only until short expiry | Generate after authorization |
| Draft | No shared response cache | Client/local state plus authoritative DB revision | Avoid stale writes |

### 11.2 AI result caching

AI reuse requires the exact resume content hash, normalized context hash, source snapshot hashes, operation type, policy/prompt version, model family/engine version, and output schema version. A change to any truth-affecting input invalidates reuse. Results containing user-specific PII are never globally shared, even if content hashes happen to match.

Deterministic analysis may be reused more aggressively because it is reproducible. AI suggestions expire sooner when provider/model behavior is non-deterministic or source freshness matters. Cached AI content remains a proposal subject to the same evidence and approval rules.

### 11.3 Technology progression

Start with database lookups, immutable object caching, HTTP ETags, and Next.js cache primitives appropriate to the installed framework version. Add Redis or another distributed cache only when metrics show repeated expensive reads across instances, lock contention, or provider quota pressure. Cache invalidation is event-driven where possible and TTL-bounded as a fallback.

## 12. Security, Privacy, and Access Control

### 12.1 Identity and authorization

- Clerk authenticates the user; server code resolves the stable application user.
- Route protection in middleware/proxy is convenience, not the authorization boundary. Every route and mutation authorizes again.
- Repositories and service methods require an authenticated actor context and scope queries to its `user_id`.
- User IDs in request bodies are ignored or rejected.
- Admin operations require explicit admin authorization, reason capture for sensitive actions, and audit logging.
- Service-to-service work uses narrowly scoped worker identities when introduced, not a client-exposed service key.

### 12.2 Supabase posture

All resume foundation tables enable Row Level Security. Tables not intended for the Data API revoke `anon` and `authenticated` grants and explicitly grant only required server roles. This is important because new tables are no longer automatically exposed under Supabase's explicit-grant model; see the [Supabase Data API grant change](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically).

The current service-role architecture bypasses RLS by design. Therefore, RLS is defense for accidentally exposed/direct paths, while application repository scoping is the active tenant boundary. Over time, separate least-privileged database roles for API, worker, analytics, and migration workloads should reduce the blast radius of one credential. PostgreSQL privilege and RLS behavior are documented in [Privileges](https://www.postgresql.org/docs/17/ddl-priv.html) and [Row Security Policies](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).

### 12.3 File security

Resume files are hostile input. The pipeline follows the [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html):

- allowlist PDF and non-macro DOCX for the initial product;
- validate extension, declared MIME, detected MIME, and file signature;
- use random server filenames and private storage;
- enforce upload, decompressed, page, character, nesting, and processing-time limits;
- reject encrypted files unless a safe, explicit workflow is added;
- reject executable content, macros, polyglot anomalies, and malformed archives;
- protect DOCX/ZIP parsing from path traversal and decompression bombs;
- quarantine before malware/content scanning;
- parse in a restricted worker with time, memory, CPU, and network limits;
- never render uploaded active content directly in an admin or user browser.

### 12.4 Data protection

- TLS protects data in transit; Supabase/platform encryption protects storage at rest.
- Provider tokens and sensitive integration settings use the existing encrypted-secret strategy and never enter Resume JSON.
- Logs, traces, analytics, queue messages, and error monitoring exclude resume text, email, phone, signed URLs, and raw provider payloads.
- Support/admin views mask unnecessary personal fields and enforce a reason/audit policy for sensitive access.
- Backups use encrypted managed storage, point-in-time recovery, documented retention, and periodic restore tests.
- Exports are owner-authorized and include an inventory of data; deletion is verifiable and asynchronous.

### 12.5 AI and external provider privacy

Before any provider call, the AI gateway applies purpose-based minimization. A bullet rewrite receives the relevant bullet, approved context, and constraints, not the entire account history. Provider contracts must state retention/training posture; enterprise tenants may require providers with zero-retention controls or disable external AI.

Provider responses are untrusted data. They are schema-validated, length-limited, escaped for display, checked for unsupported factual additions, and attached to provenance metadata. Hidden chain-of-thought is neither requested nor stored.

### 12.6 GitHub and LinkedIn boundaries

GitHub Resume Intelligence is read-only. Public data may use a server token for rate capacity; OAuth may be used only for user-authorized private/read scopes or existing non-Resume features. Tokens are encrypted and scopes minimized. GitHub rate headers and secondary limits are respected as documented in [GitHub REST API rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api?apiVersion=2026-03-10).

LinkedIn support stores a normalized URL, manual user-confirmed data, user-owned exports, or official partner API data. TalentLaunch does not scrape profiles, ingest session cookies, or depend on unofficial APIs.

### 12.7 Audit categories

Audit records cover:

- upload acceptance/rejection and security classification;
- version publication, restore, tombstone, and purge;
- admin read/update/delete of user resume data;
- signed download issuance for sensitive artifacts;
- external source connection, consent, refresh, and revocation;
- AI provider invocation metadata and user acceptance/rejection of substantive suggestions;
- application submission linkage;
- retention exception and legal/administrative action.

Audit records include actor, action, target, timestamp, request/trace ID, purpose/reason where required, safe before/after summaries, and result. They exclude full resume payloads and secrets.

## 13. Scalability and Workload Design

### 13.1 Scale posture

The foundation should support millions of stored versions without pretending all components need internet-scale infrastructure on day one. Correct data ownership, immutable content, bounded APIs, direct object upload, durable jobs, and idempotency provide the path. Capacity is increased from telemetry, not speculative service sprawl.

### 13.2 Request path versus worker path

The synchronous web path performs authentication, authorization, validation, idempotency lookup, short transactions, status reads, and signed URL issuance. It does not wait for malware scans, PDF extraction, AI completion, a full GitHub scan, or high-quality PDF rendering.

Worker pools are separated by resource profile:

| Pool | Resource profile | Concurrency control |
|---|---|---|
| File security | CPU/IO, untrusted input | Strict sandbox, low bounded concurrency |
| Parser/normalizer | CPU/memory | Per-file timeout and size class |
| Deterministic analysis | CPU | Horizontal, input-hash dedupe |
| AI analysis | External IO/cost | Per-user, per-plan, per-provider, and global budgets |
| GitHub/LinkedIn source | External IO/rate-limited | Token/source/provider buckets and conditional requests |
| Artifact rendering | CPU/memory/font assets | Template/version queues and render timeout |
| Notifications | External IO | Provider rate limits and batch delivery |
| Purge/retention | Storage/DB IO | Low-priority bounded batches |

### 13.3 Queue behavior

- Jobs are leased, not permanently claimed. An expired lease permits retry after worker failure.
- Workers heartbeat only for operations that legitimately exceed the lease.
- Priority exists for user-waiting work, but starvation controls reserve capacity for background maintenance.
- Concurrency is bounded by provider, tenant, plan, and workload.
- Backpressure returns `202` with longer expectations or `429/503` before exhausting the database.
- Retries use exponential backoff with jitter and provider `Retry-After` values.
- Permanent validation failures are not retried.
- Dead-letter jobs preserve safe context and offer an audited operator replay.

### 13.4 Database scale

- Use transaction pooling/connection pooling suitable for serverless and workers.
- Keep transactions short and avoid provider calls while locks are held.
- Claim jobs with safe skip-locked semantics or the queue product's native lease.
- Use keyset/cursor pagination for histories and audit feeds.
- Maintain narrow indexes based on production query plans.
- Move analytical aggregates to projections/materialized views and eventually an analytics store; do not run unbounded dashboard scans on transactional tables.
- Add read replicas for heavy read paths only after replica lag behavior is acceptable for each query.
- Partition append-heavy operational tables when measured size and retention operations warrant it.

### 13.5 External provider scale

The provider gateway maintains timeouts, circuit breakers, rate budgets, cost budgets, and per-provider health. GitHub requests use ETags and conditional fetches. AI work degrades to deterministic results or another configured provider according to policy. Provider failover must not change truth-preservation rules or silently use a provider disallowed by a tenant.

### 13.6 Microservice extraction criteria

A logical module becomes a separate deployable only when at least one is true:

1. Its compute profile materially harms other workloads despite worker separation.
2. It requires stronger network/security isolation, such as hostile file parsing.
3. A dedicated team owns its roadmap and on-call responsibility.
4. Its availability or release cadence differs materially from the core API.
5. Its runtime/language requirement cannot be supported cleanly in the shared deployment.

The first likely extraction candidates are parser sandbox, artifact rendering, and AI gateway. Resume/Version transactional ownership should remain together as long as possible.

## 14. Error Recovery and Consistency

### 14.1 Recovery matrix

| Failure | User-visible result | System recovery |
|---|---|---|
| Upload interrupted | Upload remains incomplete; retry or resume if supported | Session expires; orphan object cleanup verifies path and age |
| Storage completion but DB callback fails | Processing not yet started | Idempotent completion reconciles object metadata and creates one job |
| File rejected | Clear safe reason and supported formats | Delete after short quarantine retention; no resume version created |
| Malware scanner unavailable | Processing delayed, never treated as clean | Retry with backoff; operator alert after SLO |
| Parser timeout/crash | Original retained; user sees parse failure/manual path | Retry transient parser failure; alternate parser/manual correction; dead-letter after limit |
| Normalization/schema failure | `needs_review` or failed candidate | Preserve extracted text and validation issues; no active ready version |
| Database fails during publish | No new current version | Transaction rolls back version, pointer, and outbox together; retry with same idempotency key |
| Worker dies after completing work but before ack | Operation may be redelivered | Input/result hash and event receipt make consumer idempotent |
| Deterministic analysis succeeds, AI fails | Partial report with explicit unavailable enrichment | Retry optional AI independently; deterministic report remains usable |
| All AI providers unavailable | Core checker remains available where possible | Circuit breaker, queued retry, no fabricated fallback |
| GitHub rate limit/provider outage | Stale scan shown with timestamp | Conditional retry after provider reset; analysis labels source stale |
| LinkedIn import malformed | URL/manual data remains; import rejected safely | Validation errors and corrected re-upload; no scraping fallback |
| Artifact rendering fails | Version/report remains valid; export unavailable temporarily | Retry renderer, preserve manifest/error, alternate compatible renderer if approved |
| Storage artifact write succeeds but DB finalize fails | Artifact appears missing | Reconciliation job matches operation/file IDs and finalizes or deletes orphan |
| Cache stale/missing | Slightly older pointer within TTL or DB read | Version activation invalidation plus bounded TTL; DB remains truth |
| Restore requested twice | One logical restore result | API idempotency key replays first response |
| Deletion partially completes | Access stays revoked; purge status visible to operators | Idempotent batches continue until verified; dead-letter requires audited handling |

### 14.2 Partial updates

Domain transactions are small and atomic. Operations spanning database, Storage, and providers use an explicit saga-like workflow with compensating actions:

- Database records intent and job state.
- External side effect executes with an operation ID.
- Database finalizes the result.
- A reconciler finds intents stuck beyond their expected duration.
- Compensation deletes an orphan artifact or marks a provider result unavailable; it never guesses a successful state.

### 14.3 Retry classification

Retryable failures include network timeout, provider 429/5xx, worker interruption, temporary database unavailability, and object-storage transient errors. Non-retryable failures include invalid document schema, unsupported type, malware detection, missing authorization, invalid template options, and provider policy rejection that requires different input.

Every job stores attempt count, last safe error code, next availability, lease, and correlation ID. Raw personal input is not copied into job error fields.

### 14.4 Reconciliation jobs

Periodic reconcilers detect:

- uploaded objects without completed sessions;
- accepted sessions without parse jobs;
- processing versions with expired job leases;
- ready versions not projected into section read models;
- resume current pointers to non-ready/missing versions;
- outbox events not delivered within SLO;
- ready artifact manifests with missing files and orphan files without manifests;
- application links to tombstoned/deleted artifacts;
- deletion requests with remaining objects.

Reconciliation repairs only deterministic omissions. Ambiguous content or ownership is escalated, not auto-corrected.

## 15. Integration Contracts

### 15.1 Contract rule

Every consuming feature receives an exact `resumeVersionId`, `contentHash`, and schema version. It may create its own analysis, draft, report, artifact, or link, but it may not mutate the ready source version. Consumers that need current content resolve the Base Resume pointer explicitly and record what they used.

### 15.2 Feature integration matrix

| Consumer | Reads | Writes | Key contract/invariant |
|---|---|---|---|
| Resume Checker | Ready version, selected context, evidence/source snapshots | Analysis, scores, report, findings | Results identify methodology and exact version |
| Resume Builder | Version/career evidence/template config | Mutable draft; publish command | Autosave never creates immutable versions; publish does |
| Resume Editor | Draft with stable item IDs | Draft revisions and accepted fix proposals | Optimistic concurrency; no text-match-only edits |
| Resume Reports | Analysis and findings | Report and report artifacts | Presentation cannot change scores or evidence |
| Resume Tailoring | Source version, opportunity/JD, confirmed evidence | Tailored draft/version, proposals | No unsupported factual changes; source version remains unchanged |
| GitHub Intelligence | Profile source and latest allowed snapshot | Source snapshot, evidence candidates, consistency analysis | Read-only; freshness timestamp and confidence required |
| LinkedIn Intelligence | URL, manual fields, user-owned export/official API snapshot | Source snapshot, evidence candidates | No scraping; imported claims require confirmation policy |
| AI Career Coach | Current/selected version, confirmed evidence, reports, applications | Advice sessions/proposals | Advice references evidence and never silently edits resume |
| Portfolio Builder | Confirmed projects/evidence and selected version | Portfolio draft/artifacts | Public sharing requires separate consent; resume remains private |
| Interview Coach | Submitted/selected version, job description, report risks | Interview session and readiness report | Questions are grounded in exact claims and application context |
| Project Library | Project templates and user-confirmed project evidence | Project association/evidence candidates | Project installation/push remains outside Resume OS mutation boundary |
| Application Tracker | Opportunity/JD and version/artifact links | Application state, exact submission link, outcome | Submission history never follows current pointer implicitly |
| Analytics | Domain events and privacy-safe projections | Aggregates | No raw resume text or direct operational mutation |
| Notification | Event references and user preferences | Delivery status | Loads minimal presentation data at send time under policy |

### 15.3 Resume Builder and Editor

The editor binds nodes to stable canonical IDs. Template selection changes presentation, not semantic content. Deterministic fixes and AI proposals target IDs plus expected source hashes. If the target hash no longer matches because the user edited the bullet, the operation returns a conflict and requires a fresh preview instead of rewriting the wrong content.

### 15.4 Checker and scoring

The checker invokes a methodology registry. Each methodology declares required inputs, deterministic/AI stages, dimensions, weights, confidence behavior, and report schema. New engines can coexist. Historical scores remain tied to the old methodology. A re-analysis produces a new Analysis, never overwrites the old one.

### 15.5 Applications and outcomes

An application may link multiple versions by role: considered, tailored draft, submitted, interview source, and later update. The submitted link is immutable except for an audited correction. Outcome analytics correlate application outcomes with exact content/methodology while applying minimum cohort and privacy thresholds.

### 15.6 Career Profile and evidence

Parser, GitHub, LinkedIn, application, and user edits produce evidence candidates. Candidate evidence has source, confidence, freshness, and verification status. Only confirmed or policy-approved evidence may become authoritative Career Profile facts. Resume versions may preserve historical claims even if later evidence becomes stale; current reports surface that staleness or contradiction.

### 15.7 Template and artifact compatibility

Template versions declare supported canonical schema versions, section capabilities, page sizes, fonts, ATS safety metadata, and accessibility checks. A renderer refuses unsupported combinations with a stable error. Publishing a template version is immutable; fixes create a new version so old application PDFs remain reproducible.

## 16. Non-Functional Requirements

These are initial service objectives to validate with production measurements. They are not marketing promises. Service Level Objectives should focus on user journeys and be revised through error-budget review, consistent with the approach in Google's [SRE guidance on SLOs](https://sre.google/sre-book/service-level-objectives/).

### 16.1 Performance targets

| Journey | Initial target |
|---|---|
| Get Base Resume/current version summary | p95 at or below 300 ms server time |
| List first page of version history | p95 at or below 500 ms |
| Create upload session | p95 at or below 300 ms, excluding object transfer |
| Autosave draft | p95 at or below 500 ms |
| Acknowledge analysis/render request | p95 at or below 1 second |
| Parse and normalize supported resume | p50 at or below 15 seconds, p95 at or below 60 seconds after upload acceptance |
| Deterministic checker report | p95 at or below 30 seconds for normal files |
| AI-enriched report | p95 at or below 90 seconds when providers are healthy; progressive status required |
| PDF render | p95 at or below 15 seconds for supported bounded documents |
| Signed download issuance | p95 at or below 500 ms |

Client-perceived performance should use progressive states and not block the entire workbench while optional enrichment continues.

### 16.2 Availability and reliability

| Capability | Initial objective |
|---|---|
| Authenticated core resume reads/draft saves | 99.9% monthly availability |
| Upload session and version publication | 99.9% monthly availability |
| Deterministic analysis | 99.9% monthly availability excluding malformed user files |
| Optional AI enrichment | 99.5% monthly availability, with deterministic degradation |
| Artifact rendering | 99.5% monthly availability |
| Job completion | 99% of non-provider normal-priority jobs complete within 2 minutes |
| Event delivery | 99.9% delivered within 60 seconds; no unobserved loss |
| Recovery | RPO at or below 15 minutes; RTO at or below 4 hours for core metadata |

Backups and point-in-time recovery are not sufficient without restore testing. Run a documented restore exercise at least quarterly and a smaller recovery drill after material schema/storage changes.

### 16.3 Security and privacy targets

- No client exposure of Supabase service-role, provider secret, or decrypted integration credential.
- 100% of user-owned endpoints authorize server-side.
- 100% of accepted files pass type/signature policy and malware/content scan before parsing as trusted.
- Zero resume body text in standard logs, traces, analytics events, or queue errors.
- Critical dependency and security patches triaged within one business day; remediation SLA based on exploitability.
- Sensitive admin actions produce audit records.
- Account deletion revokes user access immediately and completes active-data purge within the published policy target.

### 16.4 Accessibility

User-facing Resume OS workflows target [WCAG 2.2 Level AA](https://www.w3.org/TR/WCAG22/): keyboard-complete editor/report navigation, visible focus, semantic headings, labeled controls, sufficient contrast, zoom/reflow support, non-color status cues, accessible progress updates, reduced-motion support, and screen-reader descriptions for score visualizations. Exported PDFs should include selectable text and semantic structure where renderer support permits.

### 16.5 Observability

Adopt OpenTelemetry-compatible traces, metrics, and structured logs using stable semantic conventions where available; see [OpenTelemetry semantic conventions](https://opentelemetry.io/docs/specs/semconv/).

Required correlation dimensions:

- request ID, trace ID, correlation ID;
- job ID, event ID, aggregate ID, and operation type;
- service/module, deployment version, methodology version, parser/renderer version;
- provider alias, outcome, latency, retry count, and cost units without content;
- queue age, processing time, dead-letter count, and worker saturation;
- cache hit/miss by safe resource class;
- upload rejection category and parser failure category without filename/content.

Dashboards cover the user journey from upload acceptance through ready version/report/artifact, not only individual endpoint health. Alerts use SLO burn rate and backlog age rather than raw error count alone.

### 16.6 Maintainability and quality

- Domain modules have explicit public interfaces and cannot import another module's persistence internals.
- All schemas, API contracts, event contracts, methodology definitions, and template versions have fixtures and compatibility tests.
- Database migrations are idempotent where operationally appropriate, forward-only in production, and verified against a production-like schema copy.
- Architecture Decision Records capture changes to locked foundation choices.
- Dependency additions require a maintained need, license review, and removal plan when replacing a native capability.
- Generated files and provider payloads are never manually parsed with fragile string logic when a structured parser exists.
- Performance budgets include database query count, artifact bundle size, and worker memory by file size class.

## 17. Future-Proofing and Extension Points

### 17.1 New AI providers and models

Provider adapters implement a provider-neutral operation contract. Domain modules request capabilities such as grounded bullet proposal or role-fit explanation, not a model name. Routing policy accounts for tenant permission, data residency, cost, health, quality tier, and schema support. Provider metadata is recorded on each execution; switching providers does not change Resume JSON.

### 17.2 New parsers and formats

Parser adapters produce extraction output with coordinates/provenance before normalization. Adding ODT, RTF, images/OCR, or a new DOCX parser does not change downstream contracts. Every parser declares supported MIME/signatures, resource limits, confidence behavior, and version. Low-confidence extraction enters review rather than becoming silent truth.

### 17.3 New scoring engines

The methodology registry versions dimensions, weights, rules, context requirements, and comparison compatibility. Multiple analyses can coexist for one version. New models never rewrite old score rows. Product UI can select latest recommended methodology while preserving historical explanations.

### 17.4 New templates and freeform design

ATS-safe templates remain semantic renderers over canonical JSON. A future freeform layout system may add an independent layout document referencing stable canonical IDs. It must not fork resume facts into text boxes that lose provenance. Template marketplace or user templates require sandboxed assets, versioning, compatibility declarations, and security review.

### 17.5 Recruiter and enterprise features

Future recruiter access uses explicit candidate-controlled share/application contexts, not access to the user's private Base Resume by default. Enterprise organizations introduce organization membership, policy, data residency, retention, and audit boundaries without changing user ownership semantics. Team collaboration adds comments/proposals and actor identity; direct mutation of ready versions remains forbidden.

### 17.6 Collaboration

The stable-ID document and draft revision model supports future comments, suggestions, and real-time editing. Real-time CRDT/OT is not required for Phase 1. It should be introduced only if concurrent editing is a validated need. Comments and suggestions can first use optimistic concurrency and item references.

### 17.7 Internationalization

Canonical JSON stores locale and preserves native characters. Dates remain precision-aware and timezone-independent where appropriate. Templates own locale-aware labels. Controlled taxonomies use stable codes plus translated display names. Right-to-left and jurisdiction-specific resume conventions are template capabilities, not hardcoded into the domain.

### 17.8 Search, graph, and analytics evolution

Derived section projections and career evidence can later feed full-text search, a skill graph, embeddings, or a warehouse. Embeddings are derived indexes, never the source of truth, and must inherit tenant/deletion policy. Outcome analytics use de-identified cohorts, minimum group sizes, methodology version, and causal humility; correlation is not presented as guaranteed hiring impact.

## 18. Implementation Sequence and Migration Blueprint

This section is sequencing guidance, not implementation code.

### Stage 1: Establish contracts and compatibility

- Freeze terminology from Phase 0 and this blueprint.
- Publish canonical Resume JSON v1 and validation fixtures.
- Introduce actor context, stable error contract, request IDs, and idempotency conventions.
- Add a Resume Foundation repository interface over current and target storage.
- Add observability around current Base Resume/checker flows before migration.

Exit condition: current behavior can be measured and read through one server-side abstraction.

### Stage 2: Add lineage, version, file, and draft foundations

- Create `resumes`, `resume_versions`, `resume_files`, `resume_upload_sessions`, and `resume_drafts` additively.
- Backfill one logical Base Resume and ordered versions per current user.
- Preserve current IDs in migration metadata for reconciliation.
- Convert shallow parsed data to canonical JSON with explicit migration confidence.
- Keep existing `base_resumes` readable until parity is proven.

Exit condition: every current Base Resume resolves to an exact canonical version and original file record.

### Stage 3: Separate analysis, scores, reports, and findings

- Introduce immutable analysis/report entities and methodology versions.
- Migrate checker report metadata into exact version references.
- Preserve legacy report JSON as a versioned payload where full decomposition is not safe.
- Make checker reads use the new version and analysis contracts.

Exit condition: a report can explain exactly which version, context, evidence, and methodology produced it.

### Stage 4: Durable processing and event outbox

- Add durable jobs, leases, outbox, receipts, idempotency records, and reconcilers.
- Move file security, parsing, AI, source scans, and rendering out of request handlers in measured increments.
- Keep deterministic quick paths where they meet timeout and isolation policy.

Exit condition: worker crashes and provider outages cannot lose domain transitions or create duplicate versions.

### Stage 5: Consumer migration

- Link Applications to exact resume versions/artifacts.
- Move Builder/Editor to draft publication.
- Move GitHub/LinkedIn observations to source snapshots and evidence candidates.
- Move Interview Coach, Portfolio, and Career Coach to version/evidence contracts.

Exit condition: no core Resume OS consumer maintains an untraceable private copy of current resume state.

### Stage 6: Legacy freeze and removal

- Stop writes to legacy `resumes`, `base_resumes`, and duplicated checker fields after monitored parity.
- Run integrity and object reconciliation.
- Retain read-only fallback for a defined recovery period.
- Remove legacy schema in a later, explicit migration and update documentation.

Exit condition: one canonical lineage is the source of truth and rollback no longer depends on dual writes.

## 19. Architecture Decision Register

| Decision | Chosen approach | Rejected/Deferred approach | Tradeoff |
|---|---|---|---|
| Deployment | Modular monolith plus worker pools | One microservice per logical service | Lower operations cost now; requires module-boundary discipline |
| Document storage | Immutable JSONB plus relational lifecycle/index fields | Fully normalized blocks or one unstructured blob | Strong editing portability and integrity; JSON schema governance required |
| Draft/version | Mutable draft publishes immutable version | Edit current version in place | More rows and publication flow; reliable history and reproducibility |
| Snapshot | Ready version is snapshot | Duplicate snapshot table | Less duplication; external retention cases need explicit copy records |
| Events | Transactional outbox, at-least-once | Best-effort in-process hooks or distributed transactions | Consumers must be idempotent; no silent lost side effects |
| Queue | PostgreSQL durable jobs first, queue product later | Immediate complex broker | Simpler operations; database must be protected from excessive queue load |
| Storage | Private object storage with quarantine | Database blobs or public bucket | Additional lifecycle coordination; safer and cheaper binary handling |
| External sources | Immutable source snapshots and evidence candidates | Merge provider data directly into resume | More confirmation UX; stronger truth and provenance |
| LinkedIn | URL/manual/export/official API | Scraping | Less automatic data; compliant and durable approach |
| GitHub | Read-only intelligence | Repository mutation | Clear trust boundary; existing push feature remains separate |
| Restore | Create a new version | Move current pointer to an old version | More history entries; monotonic, auditable timeline |
| Score history | Immutable methodology-specific analysis | One mutable score column | More data; honest comparison and reproducibility |
| Cache | Tenant-scoped derived acceleration | Cache as source of truth | More DB fallback traffic; fewer consistency/security failures |
| Collaboration | Stable IDs and optimistic revisions first | CRDT immediately | No real-time co-editing in Phase 1; avoids premature complexity |

## 20. Assumptions and Open Risks

### 20.1 Assumptions

- Clerk remains the authentication provider in the near term.
- Supabase PostgreSQL and private Storage remain the primary persistence platform.
- The service-role key remains server-only during the migration.
- The first supported source formats remain PDF and non-macro DOCX with bounded size.
- GitHub Resume Intelligence remains read-only.
- LinkedIn scraping remains prohibited.
- Existing AI payment/entitlement policy is outside this architecture and is enforced before costly jobs are accepted.
- The Career Profile domain will be specified in a later phase but will honor evidence/provenance contracts here.
- One user is the owner of a resume in the initial model; organization collaboration comes later.

### 20.2 High-risk questions to resolve before physical schema implementation

| Question | Why it matters | Default assumption for planning |
|---|---|---|
| Which malware/content-disarm service is available in deployment? | Accepted file security and operating cost | Define adapter contract; quarantine remains mandatory even if initial engine is asynchronous |
| Must original files be retained indefinitely or user-configurable? | Privacy, legal, and storage cost | Retain with version until user/account deletion; expose deletion policy transparently |
| What is the maximum supported resume size/page count? | Parser safety and SLOs | 5 MB current limit, with explicit page/decompression/character caps established during implementation |
| Which analyses are deterministic versus AI-assisted? | Availability, cost, and explanation | Core ATS/structure/timeline remains deterministic; AI is additive |
| Do enterprise tenants require regional residency or customer-managed keys? | Storage/provider architecture | Not Phase 1, but provider and storage adapters must not assume one region forever |
| Does a submitted application require legal retention after user resume deletion? | Purge and application integrity | Default to user privacy policy; any exception requires explicit product/legal decision |
| How long should generated artifacts remain downloadable without regeneration? | Storage and UX | 90-day byte retention with long-lived manifest, subject to product validation |
| When should Supabase Queues or a managed broker replace the jobs table? | Operational scale | Trigger from queue backlog, write load, isolation, and delivery SLOs rather than a fixed date |

### 20.3 Risks and mitigations

- **Schema ambition exceeds product need.** Mitigation: implement in stages; tables such as collaboration are not created until their stage.
- **Legacy dual-write divergence.** Mitigation: minimize dual-write window, reconcile hashes, and use one compatibility repository.
- **AI output creates unsupported claims.** Mitigation: stable item IDs, evidence references, schema validation, proposal-only writes, user confirmation.
- **Service-role credential has broad database access.** Mitigation: strict server boundary now; move toward least-privileged roles and isolate workers.
- **File parsing expands attack surface.** Mitigation: quarantine, signature checks, malware scanning, sandbox/resource limits, no direct rendering.
- **Scores change meaning over time.** Mitigation: methodology versions, immutable analyses, comparison compatibility rules.
- **Event backlog creates stale integrations.** Mitigation: queue-age SLOs, burn-rate alerts, idempotent replay, source-of-truth rebuild.
- **Storage and database drift.** Mitigation: manifests, operation IDs, reconciliation jobs, verified deletion.
- **Too much PII enters observability.** Mitigation: allowlisted telemetry fields and automated redaction tests.

## 21. Implementation Readiness Checklist

Phase 2 implementation planning should not begin until the following artifacts are approved:

- Phase 0 terminology and locked product decisions remain unchanged.
- Canonical Resume JSON v1 field catalog and validation policy are accepted.
- Resume, Version, Draft, File, Analysis, Report, Finding, Artifact, Evidence, and Application Link ownership is accepted.
- The immutable-version and restore-as-new-version rules are accepted.
- Initial upload limits, quarantine path, and malware scanning approach are selected.
- Retention and user deletion policies have product/legal review.
- API error, idempotency, cursor, and optimistic concurrency contracts are accepted.
- Event envelope, outbox delivery, and idempotent consumer rules are accepted.
- Initial SLOs and telemetry redaction policy are accepted.
- The additive migration and legacy retirement sequence is accepted.

## 22. Recommended Reference Standards

- [JSON Schema Draft 2020-12](https://json-schema.org/specification) for canonical document and result contracts.
- [RFC 8785 JSON Canonicalization Scheme](https://www.rfc-editor.org/rfc/rfc8785.html) for deterministic document and semantic hashes.
- [RFC 9457 Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457.html) for stable error responses.
- [CloudEvents specification](https://github.com/cloudevents/spec/blob/main/cloudevents/spec.md) as the event envelope reference.
- [AWS Transactional Outbox guidance](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) for reliable event publication and duplicate handling.
- [PostgreSQL JSON types](https://www.postgresql.org/docs/16/datatype-json.html), [partitioning](https://www.postgresql.org/docs/17/ddl-partitioning.html), [privileges](https://www.postgresql.org/docs/17/ddl-priv.html), and [row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).
- [Supabase private Storage buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals), [Storage limits](https://supabase.com/docs/guides/storage/uploads/file-limits), and [Queues](https://supabase.com/docs/guides/queues/quickstart).
- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) for hostile file controls.
- [OpenTelemetry semantic conventions](https://opentelemetry.io/docs/specs/semconv/) for observability interoperability.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) for accessible product and report experiences.

## Conclusion

TalentLaunch should build the Resume Operating System around one durable promise: every career output can be traced to an exact, user-owned, evidence-aware version of professional truth.

The architecture supports that promise with an immutable version lineage, mutable drafts, canonical Resume JSON, explicit evidence and source snapshots, methodology-versioned analyses, reproducible artifacts, exact application links, private object storage, durable background work, transactional events, and tenant-safe APIs. It deliberately avoids premature microservices, generic metadata systems, duplicated snapshots, LinkedIn scraping, and AI-controlled truth.

This foundation is broad enough for future builders, reports, tailoring, GitHub and LinkedIn intelligence, interview coaching, portfolios, recruiter sharing, enterprise policy, and collaboration, while still allowing a staged migration from the codebase that exists today.
