"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/form";
import {
  synchronizeBuilderSections,
  validateBuilderDocument,
} from "@/lib/resume-builder-document";
import type { ResumeBuilderContentReason } from "@/lib/resume-builder-state";
import {
  createStructuredResumeId,
  parseStructuredLinks,
  restoreRemovedResumeEntry,
  resumeFieldText,
} from "@/lib/resume-structured-editor";
import { normalizeGithubUrl, normalizeLinkedInUrl } from "@/lib/resume-links";
import type {
  CanonicalResumeDocument,
  CanonicalSkill,
} from "@/lib/resume-foundation";
import {
  CredentialsEditor,
  type StructuredRemovalAction,
} from "./structured-content-credentials-editor";
import {
  entryCountLabel,
  Field,
  type EntryEditorProps,
} from "./structured-content-editor-fields";
import {
  EducationEditor,
  ExperienceEditor,
  ProjectEditor,
} from "./structured-content-repeatable-editors";

export type StructuredContentSection =
  | "basics"
  | "summary"
  | "experience"
  | "projects"
  | "education"
  | "skills"
  | "credentials";

type SectionDefinition = {
  id: StructuredContentSection;
  label: string;
  description: string;
};

const SECTIONS: SectionDefinition[] = [
  {
    id: "basics",
    label: "Contact",
    description: "Name, headline, contact details, and recruiter-ready profile links.",
  },
  {
    id: "summary",
    label: "Summary",
    description: "A concise professional introduction tailored to the work you want.",
  },
  {
    id: "experience",
    label: "Experience",
    description: "Roles, responsibilities, and evidence-backed achievements.",
  },
  {
    id: "projects",
    label: "Projects",
    description: "Selected work that demonstrates your skills and outcomes.",
  },
  {
    id: "education",
    label: "Education",
    description: "Degrees, training, coursework, and relevant academic details.",
  },
  {
    id: "skills",
    label: "Skills",
    description: "Searchable capabilities grouped in the order recruiters should see them.",
  },
  {
    id: "credentials",
    label: "More",
    description: "Volunteering, certifications, awards, publications, languages, and custom sections.",
  },
];

type DocumentMutation = (current: CanonicalResumeDocument) => CanonicalResumeDocument;
type RemovalAction = StructuredRemovalAction & {
  apply: DocumentMutation;
  undo: DocumentMutation;
};

export function structuredContentSectionLabel(section: StructuredContentSection): string {
  return SECTIONS.find((entry) => entry.id === section)?.label ?? "Content";
}

export function structuredContentSectionForHeading(heading: string): StructuredContentSection {
  const normalized = heading.toLowerCase();
  if (/summary|objective|profile/.test(normalized)) return "summary";
  if (/volunteer/.test(normalized)) return "credentials";
  if (/experience|employment|work/.test(normalized)) return "experience";
  if (/project/.test(normalized)) return "projects";
  if (/education|academic/.test(normalized)) return "education";
  if (/skill|technology|competenc/.test(normalized)) return "skills";
  return "credentials";
}

function sectionMetric(
  document: CanonicalResumeDocument,
  section: StructuredContentSection,
): string {
  if (section === "basics") {
    const values = [
      document.basics.name,
      document.basics.headline,
      document.basics.email,
      document.basics.phone,
      document.basics.location?.display,
      document.basics.linkedin,
      document.basics.github,
    ];
    return `${values.filter(Boolean).length}/7`;
  }
  if (section === "summary") {
    const words = resumeFieldText(document.summary?.text)
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    return words ? `${words} words` : "Empty";
  }
  if (section === "experience") return entryCountLabel(document.experience?.length ?? 0);
  if (section === "projects") return entryCountLabel(document.projects?.length ?? 0);
  if (section === "education") return entryCountLabel(document.education?.length ?? 0);
  if (section === "skills") return entryCountLabel(document.skills?.length ?? 0, "skill");
  const count = (document.volunteering?.length ?? 0)
    + (document.certifications?.length ?? 0)
    + (document.awards?.length ?? 0)
    + (document.publications?.length ?? 0)
    + (document.languages?.length ?? 0)
    + (document.customSections?.length ?? 0);
  return entryCountLabel(count);
}

function firstEntryId(
  document: CanonicalResumeDocument,
  section: StructuredContentSection,
): string | null {
  if (section === "experience") return document.experience?.[0]?.id ?? null;
  if (section === "projects") return document.projects?.[0]?.id ?? null;
  if (section === "education") return document.education?.[0]?.id ?? null;
  if (section === "credentials") {
    return document.volunteering?.[0]?.id
      ?? document.certifications?.[0]?.id
      ?? document.awards?.[0]?.id
      ?? document.publications?.[0]?.id
      ?? document.languages?.[0]?.id
      ?? document.customSections?.[0]?.id
      ?? null;
  }
  return null;
}

function createRemovalAction<T extends { id: string }>({
  label,
  entry,
  index,
  read,
  write,
}: {
  label: string;
  entry: T;
  index: number;
  read: (document: CanonicalResumeDocument) => readonly T[];
  write: (document: CanonicalResumeDocument, entries: T[]) => CanonicalResumeDocument;
}): RemovalAction {
  return {
    label,
    entryId: entry.id,
    apply: (current) => write(
      current,
      read(current).filter((candidate) => candidate.id !== entry.id),
    ),
    undo: (current) => write(
      current,
      restoreRemovedResumeEntry(read(current), entry, index),
    ),
  };
}

export function StructuredContentPanel({
  document,
  syncing,
  selectedSection = "basics",
  onSectionChange,
  onChange,
}: {
  document: CanonicalResumeDocument;
  syncing: boolean;
  selectedSection?: StructuredContentSection;
  onSectionChange?: (section: StructuredContentSection) => void;
  onChange: (
    document: CanonicalResumeDocument,
    reason?: ResumeBuilderContentReason,
  ) => void;
}) {
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(
    () => firstEntryId(document, selectedSection),
  );
  const [focusEntryId, setFocusEntryId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<RemovalAction | null>(null);
  const [undoRemoval, setUndoRemoval] = useState<
    (RemovalAction & { message: string }) | null
  >(null);
  const sectionTabs = useRef<Array<HTMLButtonElement | null>>([]);
  const documentRef = useRef(document);
  const errors = useMemo(() => validateBuilderDocument(document), [document]);
  const definition = SECTIONS.find((entry) => entry.id === selectedSection) ?? SECTIONS[0];

  useEffect(() => {
    documentRef.current = document;
  }, [document]);

  useEffect(() => {
    setExpandedEntryId(firstEntryId(documentRef.current, selectedSection));
    setFocusEntryId(null);
  }, [selectedSection]);

  function commit(
    next: CanonicalResumeDocument,
    reason: ResumeBuilderContentReason = "structured_edit",
  ) {
    onChange(synchronizeBuilderSections(next), reason);
  }

  function selectSection(next: StructuredContentSection) {
    onSectionChange?.(next);
    setExpandedEntryId(firstEntryId(document, next));
    setFocusEntryId(null);
  }

  function handleSectionKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const last = SECTIONS.length - 1;
    const nextIndex = event.key === "ArrowLeft" || event.key === "ArrowUp"
      ? (index === 0 ? last : index - 1)
      : event.key === "ArrowRight" || event.key === "ArrowDown"
        ? (index === last ? 0 : index + 1)
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? last
            : null;
    if (nextIndex == null) return;
    event.preventDefault();
    selectSection(SECTIONS[nextIndex].id);
    window.requestAnimationFrame(() => sectionTabs.current[nextIndex]?.focus());
  }

  function expandEntry(entryId: string | null, focus = false) {
    setExpandedEntryId(entryId);
    setFocusEntryId(focus ? entryId : null);
  }

  function confirmDelete() {
    if (!pendingDelete) return;
    commit(pendingDelete.apply(document), "section_removed");
    if (expandedEntryId === pendingDelete.entryId) setExpandedEntryId(null);
    setUndoRemoval({ ...pendingDelete, message: `${pendingDelete.label} removed.` });
    setPendingDelete(null);
  }

  function undoDelete() {
    if (!undoRemoval) return;
    commit(undoRemoval.undo(document), "undo");
    setExpandedEntryId(undoRemoval.entryId);
    setFocusEntryId(undoRemoval.entryId);
    setUndoRemoval(null);
  }

  const sharedEntryProps: EntryEditorProps = {
    expandedEntryId,
    focusEntryId,
    onExpand: expandEntry,
    onFocusHandled: () => setFocusEntryId(null),
  };
  const tabId = `structured-content-tab-${selectedSection}`;
  const panelId = `structured-content-panel-${selectedSection}`;

  return (
    <section
      className="structured-editor"
      data-testid="builder-structured-content"
      aria-busy={syncing}
      aria-labelledby="structured-editor-title"
    >
      <header className="structured-editor-heading">
        <div>
          <h2 id="structured-editor-title">Resume content</h2>
          <p>Changes update the live resume and autosave when every entry is valid.</p>
        </div>
        {syncing && (
          <span role="status" aria-live="polite" className="structured-editor-sync">
            Syncing
          </span>
        )}
      </header>

      <div
        className="structured-section-tabs"
        role="tablist"
        aria-label="Resume content sections"
        aria-orientation="horizontal"
      >
        {SECTIONS.map((item, index) => {
          const selected = selectedSection === item.id;
          return (
            <button
              key={item.id}
              ref={(node) => { sectionTabs.current[index] = node; }}
              type="button"
              id={`structured-content-tab-${item.id}`}
              role="tab"
              aria-selected={selected}
              aria-controls={`structured-content-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              data-selected={selected}
              onClick={() => selectSection(item.id)}
              onKeyDown={(event) => handleSectionKeyDown(event, index)}
            >
              <span>{item.label}</span>
              <span>{sectionMetric(document, item.id)}</span>
            </button>
          );
        })}
      </div>

      {errors.length > 0 && (
        <div className="structured-editor-warning" role="status" aria-live="polite">
          <strong>Finish this entry before autosave.</strong>
          <span>
            {errors[0]}
            {errors.length > 1 ? ` +${errors.length - 1} more` : ""}
          </span>
        </div>
      )}

      {undoRemoval && (
        <div className="structured-editor-undo" role="status" aria-live="polite">
          <span>{undoRemoval.message}</span>
          <Button size="sm" variant="ghost" onClick={undoDelete}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Undo
          </Button>
        </div>
      )}

      <section
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId}
        className="structured-section-panel"
      >
        <header className="structured-section-heading">
          <div>
            <h3>{definition.label}</h3>
            <p>{definition.description}</p>
          </div>
          <span>{sectionMetric(document, selectedSection)}</span>
        </header>

        <fieldset disabled={syncing}>
          <legend className="sr-only">Edit {definition.label}</legend>
          {selectedSection === "basics" && (
            <BasicsEditor document={document} onChange={commit} />
          )}
          {selectedSection === "summary" && (
            <SummaryEditor document={document} onChange={commit} />
          )}
          {selectedSection === "experience" && (
            <ExperienceEditor
              {...sharedEntryProps}
              entries={document.experience ?? []}
              onChange={(experience, reason) => commit({ ...document, experience }, reason)}
              onRemove={(index, entry, label) => setPendingDelete(createRemovalAction({
                label,
                entry,
                index,
                read: (current) => current.experience ?? [],
                write: (current, experience) => ({ ...current, experience }),
              }))}
            />
          )}
          {selectedSection === "projects" && (
            <ProjectEditor
              {...sharedEntryProps}
              entries={document.projects ?? []}
              onChange={(projects, reason) => commit({ ...document, projects }, reason)}
              onRemove={(index, entry, label) => setPendingDelete(createRemovalAction({
                label,
                entry,
                index,
                read: (current) => current.projects ?? [],
                write: (current, projects) => ({ ...current, projects }),
              }))}
            />
          )}
          {selectedSection === "education" && (
            <EducationEditor
              {...sharedEntryProps}
              entries={document.education ?? []}
              onChange={(education, reason) => commit({ ...document, education }, reason)}
              onRemove={(index, entry, label) => setPendingDelete(createRemovalAction({
                label,
                entry,
                index,
                read: (current) => current.education ?? [],
                write: (current, education) => ({ ...current, education }),
              }))}
            />
          )}
          {selectedSection === "skills" && (
            <SkillsEditor
              entries={document.skills ?? []}
              onChange={(skills) => commit({ ...document, skills })}
            />
          )}
          {selectedSection === "credentials" && (
            <CredentialsEditor
              {...sharedEntryProps}
              document={document}
              onChange={commit}
              onRemove={setPendingDelete}
            />
          )}
        </fieldset>
      </section>

      <Dialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title="Remove resume entry"
        description={`Remove ${pendingDelete?.label ?? "this entry"} from the working draft?`}
        privacy="resume-editor"
        footer={(
          <>
            <Button variant="ghost" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmDelete}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remove
            </Button>
          </>
        )}
      >
        <p className="text-sm leading-6 text-muted">
          Undo restores only this entry, so edits you make elsewhere remain intact.
        </p>
      </Dialog>
    </section>
  );
}

function BasicsEditor({
  document,
  onChange,
}: {
  document: CanonicalResumeDocument;
  onChange: (value: CanonicalResumeDocument) => void;
}) {
  const update = (key: keyof CanonicalResumeDocument["basics"], value: unknown) => {
    onChange({ ...document, basics: { ...document.basics, [key]: value } });
  };
  const email = resumeFieldText(document.basics.email).trim();
  const phone = resumeFieldText(document.basics.phone).trim();
  const nonProfileLinks = (document.basics.links ?? []).filter(
    (entry) => entry.type !== "linkedin" && entry.type !== "github",
  );
  const profileError = (value: string, kind: "linkedin" | "github") => {
    if (!value) return null;
    const normalized = kind === "linkedin"
      ? normalizeLinkedInUrl(value)
      : normalizeGithubUrl(value);
    return normalized
      ? null
      : kind === "linkedin"
        ? "Use linkedin.com/in/username."
        : "Use github.com/username.";
  };
  const emailError = email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? "Enter a valid email address."
    : null;
  const phoneError = phone && !/^[+()\d\s.-]{7,40}$/.test(phone)
    ? "Use 7-40 digits and standard phone punctuation."
    : null;
  const linkedinError = profileError(
    resumeFieldText(document.basics.linkedin),
    "linkedin",
  );
  const githubError = profileError(resumeFieldText(document.basics.github), "github");

  return (
    <div className="structured-field-stack">
      <section className="structured-field-group" aria-labelledby="structured-identity-heading">
        <h4 id="structured-identity-heading">Identity</h4>
        <Field label="Full name">
          <Input
            value={resumeFieldText(document.basics.name)}
            maxLength={120}
            autoComplete="name"
            onChange={(event) => update("name", event.target.value || null)}
          />
        </Field>
        <Field
          label="Professional headline"
          help="Lead with the role and strengths recruiters should remember."
        >
          <Input
            value={resumeFieldText(document.basics.headline)}
            maxLength={160}
            onChange={(event) => update("headline", event.target.value || null)}
          />
        </Field>
        <Field label="Location">
          <Input
            value={resumeFieldText(document.basics.location?.display)}
            maxLength={160}
            autoComplete="address-level2"
            onChange={(event) => update(
              "location",
              event.target.value
                ? { ...document.basics.location, display: event.target.value }
                : null,
            )}
          />
        </Field>
      </section>

      <section className="structured-field-group" aria-labelledby="structured-contact-heading">
        <h4 id="structured-contact-heading">Contact</h4>
        <Field label="Email" error={emailError}>
          <Input
            type="email"
            aria-invalid={Boolean(emailError)}
            value={email}
            maxLength={254}
            autoComplete="email"
            onChange={(event) => update("email", event.target.value || null)}
          />
        </Field>
        <Field label="Phone" error={phoneError}>
          <Input
            type="tel"
            aria-invalid={Boolean(phoneError)}
            value={phone}
            maxLength={40}
            autoComplete="tel"
            onChange={(event) => update("phone", event.target.value || null)}
          />
        </Field>
      </section>

      <section className="structured-field-group" aria-labelledby="structured-profiles-heading">
        <h4 id="structured-profiles-heading">Profiles</h4>
        <Field label="LinkedIn URL" error={linkedinError}>
          <Input
            type="url"
            aria-invalid={Boolean(linkedinError)}
            value={resumeFieldText(document.basics.linkedin)}
            onChange={(event) => update("linkedin", event.target.value || null)}
          />
        </Field>
        <Field label="GitHub URL" error={githubError}>
          <Input
            type="url"
            aria-invalid={Boolean(githubError)}
            value={resumeFieldText(document.basics.github)}
            onChange={(event) => update("github", event.target.value || null)}
          />
        </Field>
        <Field
          label="Portfolio and website links"
          help="Add one complete URL per line."
        >
          <Textarea
            rows={3}
            value={nonProfileLinks.map((entry) => entry.url).join("\n")}
            onChange={(event) => update(
              "links",
              [
                ...(document.basics.links ?? []).filter(
                  (entry) => entry.type === "linkedin" || entry.type === "github",
                ),
                ...parseStructuredLinks(event.target.value, nonProfileLinks),
              ],
            )}
          />
        </Field>
      </section>
    </div>
  );
}

function SummaryEditor({
  document,
  onChange,
}: {
  document: CanonicalResumeDocument;
  onChange: (value: CanonicalResumeDocument) => void;
}) {
  const value = resumeFieldText(document.summary?.text);
  const words = value.trim().split(/\s+/).filter(Boolean).length;
  return (
    <Field
      label="Professional summary"
      help={`${words} words · Aim for 40-80 words grounded in your actual experience.`}
    >
      <Textarea
        rows={10}
        maxLength={2_000}
        value={value}
        onChange={(event) => onChange({
          ...document,
          summary: event.target.value
            ? {
              id: document.summary?.id ?? createStructuredResumeId(),
              text: event.target.value,
              evidenceRefs: document.summary?.text === event.target.value
                ? document.summary.evidenceRefs
                : [],
              sourceRefs: document.summary?.text === event.target.value
                ? document.summary.sourceRefs
                : [],
            }
            : null,
        })}
      />
    </Field>
  );
}

function SkillsEditor({
  entries,
  onChange,
}: {
  entries: CanonicalSkill[];
  onChange: (entries: CanonicalSkill[]) => void;
}) {
  const duplicates = entries
    .map((entry) => entry.displayName.trim().toLowerCase())
    .filter((value, index, values) => value && values.indexOf(value) !== index);
  return (
    <Field
      label="Skills"
      error={duplicates.length ? `Remove duplicate skill: ${duplicates[0]}.` : null}
      help={`${entries.length} skills · Use “Category | Skill” when you want grouped headings. Reorder lines to change display order.`}
    >
      <Textarea
        aria-invalid={duplicates.length > 0}
        rows={16}
        value={entries.map((entry) => (
          entry.category && entry.category !== "Technical"
            ? `${entry.category} | ${entry.displayName}`
            : entry.displayName
        )).join("\n")}
        onChange={(event) => {
          const previous = new Map(
            entries.map((entry) => [entry.displayName.toLowerCase(), entry]),
          );
          const next = event.target.value
            .split(/\r?\n/)
            .map((value) => value.trim())
            .filter(Boolean)
            .map((value) => {
              const [maybeCategory, ...parts] = value
                .split("|")
                .map((part) => part.trim());
              const displayName = parts.length ? parts.join(" | ") : maybeCategory;
              const category = parts.length ? maybeCategory : "Technical";
              const before = previous.get(displayName.toLowerCase());
              return {
                id: before?.id ?? createStructuredResumeId(),
                canonicalName: displayName.toLowerCase(),
                displayName,
                category,
                evidenceRefs: before?.evidenceRefs ?? [],
                sourceRefs: before?.sourceRefs ?? [],
                verificationStatus: before?.verificationStatus ?? "user_confirmed",
              } satisfies CanonicalSkill;
            });
          onChange(next);
        }}
      />
    </Field>
  );
}
