"use client";

import {
  BriefcaseBusiness,
  FolderKanban,
  GraduationCap,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Input, Textarea } from "@/components/ui/form";
import type { ResumeBuilderContentReason } from "@/lib/resume-builder-state";
import {
  createBlankEducation,
  createBlankExperience,
  createBlankProject,
  duplicateEducationEntry,
  duplicateExperienceEntry,
  duplicateProjectEntry,
  insertResumeEntryCopy,
  moveResumeEntry,
  parseCommaSeparatedValues,
  parseStructuredBullets,
  parseStructuredLinks,
  resumeFieldText,
} from "@/lib/resume-structured-editor";
import type {
  CanonicalEducation,
  CanonicalExperience,
  CanonicalProject,
} from "@/lib/resume-foundation";
import {
  DateFields,
  EntryShell,
  Field,
  OptionalFields,
  type EntryEditorProps,
} from "./structured-content-editor-fields";

export function ExperienceEditor({
  entries,
  onChange,
  onRemove,
  entryLabel = "Experience",
  addLabel = "Add experience",
  ...entryProps
}: EntryEditorProps & {
  entries: CanonicalExperience[];
  onChange: (entries: CanonicalExperience[], reason?: ResumeBuilderContentReason) => void;
  onRemove: (index: number, entry: CanonicalExperience, label: string) => void;
  entryLabel?: string;
  addLabel?: string;
}) {
  const update = (index: number, value: CanonicalExperience) => onChange(
    entries.map((entry, item) => item === index ? { ...value, sourceRefs: [] } : entry),
  );
  const add = () => {
    const entry = createBlankExperience();
    onChange([...entries, entry], "section_added");
    entryProps.onExpand(entry.id, true);
  };
  if (!entries.length) {
    return (
      <EmptyState
        compact
        icon={<BriefcaseBusiness className="h-5 w-5" />}
        title={`No ${entryLabel.toLowerCase()} entries yet`}
        description="Add a role, internship, freelance engagement, or relevant volunteer position."
        action={<Button variant="secondary" onClick={add}><Plus className="h-4 w-4" aria-hidden="true" />{addLabel}</Button>}
      />
    );
  }
  return (
    <div>
      <div className="structured-entry-list" role="list">
        {entries.map((entry, index) => {
          const title = entry.role || entry.organization || `${entryLabel} ${index + 1}`;
          const subtitle = [
            entry.organization && entry.role ? entry.organization : null,
            entry.dateRange?.isCurrent ? "Current" : entry.dateRange?.start?.value,
            entry.bullets.length ? `${entry.bullets.length} bullet${entry.bullets.length === 1 ? "" : "s"}` : "Add achievements",
          ].filter(Boolean).join(" · ");
          return (
            <div role="listitem" key={entry.id}>
              <EntryShell
                id={entry.id}
                title={title}
                subtitle={subtitle}
                expanded={entryProps.expandedEntryId === entry.id}
                index={index}
                count={entries.length}
                focusFirstField={entryProps.focusEntryId === entry.id}
                onFocusHandled={entryProps.onFocusHandled}
                onToggle={() => entryProps.onExpand(
                  entryProps.expandedEntryId === entry.id ? null : entry.id,
                )}
                onMove={(direction) => onChange(
                  moveResumeEntry(entries, index, direction),
                  "section_reordered",
                )}
                onDuplicate={() => {
                  const copy = duplicateExperienceEntry(entry);
                  onChange(insertResumeEntryCopy(entries, index, copy), "section_duplicated");
                  entryProps.onExpand(copy.id, true);
                }}
                onRemove={() => onRemove(index, entry, title)}
              >
                <Field label="Role">
                  <Input value={resumeFieldText(entry.role)} onChange={(event) => update(index, { ...entry, role: event.target.value || null })} />
                </Field>
                <Field label="Organization">
                  <Input value={resumeFieldText(entry.organization)} onChange={(event) => update(index, { ...entry, organization: event.target.value || null })} />
                </Field>
                <DateFields value={entry.dateRange} onChange={(value) => update(index, { ...entry, dateRange: value })} />
                <Field label="Achievement bullets" help="Use one bullet per line. Lead with an action and include the result when you can verify it.">
                  <Textarea rows={7} value={entry.bullets.map((value) => value.text).join("\n")} onChange={(event) => update(index, { ...entry, bullets: parseStructuredBullets(event.target.value, entry.bullets) })} />
                </Field>
                <OptionalFields>
                  <Field label="Employment type">
                    <Input value={resumeFieldText(entry.employmentType)} onChange={(event) => update(index, { ...entry, employmentType: event.target.value })} />
                  </Field>
                  <Field label="Location">
                    <Input value={resumeFieldText(entry.location)} onChange={(event) => update(index, { ...entry, location: event.target.value || null })} />
                  </Field>
                  <Field label="Role summary">
                    <Textarea rows={3} value={resumeFieldText(entry.summary)} onChange={(event) => update(index, { ...entry, summary: event.target.value || null })} />
                  </Field>
                  <Field label="Skills" help="Separate skills with commas.">
                    <Input value={entry.skills.join(", ")} onChange={(event) => update(index, { ...entry, skills: parseCommaSeparatedValues(event.target.value) })} />
                  </Field>
                  <Field label="Links" help="Add one complete URL per line.">
                    <Textarea rows={2} value={entry.links.map((value) => value.url).join("\n")} onChange={(event) => update(index, { ...entry, links: parseStructuredLinks(event.target.value, entry.links) })} />
                  </Field>
                </OptionalFields>
              </EntryShell>
            </div>
          );
        })}
      </div>
      <Button className="structured-add-entry" variant="secondary" onClick={add}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        {addLabel}
      </Button>
    </div>
  );
}

export function ProjectEditor({
  entries,
  onChange,
  onRemove,
  ...entryProps
}: EntryEditorProps & {
  entries: CanonicalProject[];
  onChange: (entries: CanonicalProject[], reason?: ResumeBuilderContentReason) => void;
  onRemove: (index: number, entry: CanonicalProject, label: string) => void;
}) {
  const update = (index: number, value: CanonicalProject) => onChange(
    entries.map((entry, item) => item === index ? { ...value, sourceRefs: [] } : entry),
  );
  const add = () => {
    const entry = createBlankProject();
    onChange([...entries, entry], "section_added");
    entryProps.onExpand(entry.id, true);
  };
  if (!entries.length) {
    return (
      <EmptyState
        compact
        icon={<FolderKanban className="h-5 w-5" />}
        title="No project entries yet"
        description="Add shipped products, portfolio work, research, or substantial open-source contributions."
        action={<Button variant="secondary" onClick={add}><Plus className="h-4 w-4" aria-hidden="true" />Add project</Button>}
      />
    );
  }
  return (
    <div>
      <div className="structured-entry-list" role="list">
        {entries.map((entry, index) => {
          const title = entry.name || `Project ${index + 1}`;
          const subtitle = [
            entry.role,
            entry.technologies.length ? `${entry.technologies.length} technologies` : null,
            entry.bullets.length ? `${entry.bullets.length} bullet${entry.bullets.length === 1 ? "" : "s"}` : "Add outcomes",
          ].filter(Boolean).join(" · ");
          return (
            <div role="listitem" key={entry.id}>
              <EntryShell
                id={entry.id}
                title={title}
                subtitle={subtitle}
                expanded={entryProps.expandedEntryId === entry.id}
                index={index}
                count={entries.length}
                focusFirstField={entryProps.focusEntryId === entry.id}
                onFocusHandled={entryProps.onFocusHandled}
                onToggle={() => entryProps.onExpand(entryProps.expandedEntryId === entry.id ? null : entry.id)}
                onMove={(direction) => onChange(moveResumeEntry(entries, index, direction), "section_reordered")}
                onDuplicate={() => {
                  const copy = duplicateProjectEntry(entry);
                  onChange(insertResumeEntryCopy(entries, index, copy), "section_duplicated");
                  entryProps.onExpand(copy.id, true);
                }}
                onRemove={() => onRemove(index, entry, title)}
              >
                <Field label="Project name">
                  <Input value={entry.name} onChange={(event) => update(index, { ...entry, name: event.target.value })} />
                </Field>
                <Field label="Description">
                  <Textarea rows={3} value={resumeFieldText(entry.description)} onChange={(event) => update(index, { ...entry, description: event.target.value || null })} />
                </Field>
                <Field label="Technologies" help="Separate technologies with commas.">
                  <Input value={entry.technologies.join(", ")} onChange={(event) => update(index, { ...entry, technologies: parseCommaSeparatedValues(event.target.value) })} />
                </Field>
                <Field label="Outcome bullets" help="Use one bullet per line and describe what changed because of the work.">
                  <Textarea rows={6} value={entry.bullets.map((value) => value.text).join("\n")} onChange={(event) => update(index, { ...entry, bullets: parseStructuredBullets(event.target.value, entry.bullets) })} />
                </Field>
                <OptionalFields>
                  <Field label="Role">
                    <Input value={resumeFieldText(entry.role)} onChange={(event) => update(index, { ...entry, role: event.target.value || null })} />
                  </Field>
                  <Field label="Organization">
                    <Input value={resumeFieldText(entry.organization)} onChange={(event) => update(index, { ...entry, organization: event.target.value || null })} />
                  </Field>
                  <DateFields
                    value={entry.dateRange}
                    currentLabel="Ongoing project"
                    onChange={(value) => update(index, { ...entry, dateRange: value })}
                  />
                  <Field label="Links" help="Add one complete URL per line.">
                    <Textarea rows={2} value={entry.links.map((value) => value.url).join("\n")} onChange={(event) => update(index, { ...entry, links: parseStructuredLinks(event.target.value, entry.links) })} />
                  </Field>
                </OptionalFields>
              </EntryShell>
            </div>
          );
        })}
      </div>
      <Button className="structured-add-entry" variant="secondary" onClick={add}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add project
      </Button>
    </div>
  );
}

export function EducationEditor({
  entries,
  onChange,
  onRemove,
  ...entryProps
}: EntryEditorProps & {
  entries: CanonicalEducation[];
  onChange: (entries: CanonicalEducation[], reason?: ResumeBuilderContentReason) => void;
  onRemove: (index: number, entry: CanonicalEducation, label: string) => void;
}) {
  const update = (index: number, value: CanonicalEducation) => onChange(
    entries.map((entry, item) => item === index ? { ...value, sourceRefs: [] } : entry),
  );
  const add = () => {
    const entry = createBlankEducation();
    onChange([...entries, entry], "section_added");
    entryProps.onExpand(entry.id, true);
  };
  if (!entries.length) {
    return (
      <EmptyState
        compact
        icon={<GraduationCap className="h-5 w-5" />}
        title="No education entries yet"
        description="Add a degree, diploma, certification program, bootcamp, or relevant training."
        action={<Button variant="secondary" onClick={add}><Plus className="h-4 w-4" aria-hidden="true" />Add education</Button>}
      />
    );
  }
  return (
    <div>
      <div className="structured-entry-list" role="list">
        {entries.map((entry, index) => {
          const title = entry.credential || entry.institution || `Education ${index + 1}`;
          const subtitle = [
            entry.institution && entry.credential ? entry.institution : null,
            entry.fieldOfStudy,
            entry.dateRange?.start?.value,
          ].filter(Boolean).join(" · ") || "Add education details";
          return (
            <div role="listitem" key={entry.id}>
              <EntryShell
                id={entry.id}
                title={title}
                subtitle={subtitle}
                expanded={entryProps.expandedEntryId === entry.id}
                index={index}
                count={entries.length}
                focusFirstField={entryProps.focusEntryId === entry.id}
                onFocusHandled={entryProps.onFocusHandled}
                onToggle={() => entryProps.onExpand(entryProps.expandedEntryId === entry.id ? null : entry.id)}
                onMove={(direction) => onChange(moveResumeEntry(entries, index, direction), "section_reordered")}
                onDuplicate={() => {
                  const copy = duplicateEducationEntry(entry);
                  onChange(insertResumeEntryCopy(entries, index, copy), "section_duplicated");
                  entryProps.onExpand(copy.id, true);
                }}
                onRemove={() => onRemove(index, entry, title)}
              >
                <Field label="Institution">
                  <Input value={resumeFieldText(entry.institution)} onChange={(event) => update(index, { ...entry, institution: event.target.value || null })} />
                </Field>
                <Field label="Credential">
                  <Input value={resumeFieldText(entry.credential)} onChange={(event) => update(index, { ...entry, credential: event.target.value || null })} />
                </Field>
                <Field label="Field of study">
                  <Input value={resumeFieldText(entry.fieldOfStudy)} onChange={(event) => update(index, { ...entry, fieldOfStudy: event.target.value || null })} />
                </Field>
                <DateFields
                  value={entry.dateRange}
                  currentLabel="Currently studying"
                  onChange={(value) => update(index, { ...entry, dateRange: value })}
                />
                <OptionalFields>
                  <Field label="Location">
                    <Input value={resumeFieldText(entry.location)} onChange={(event) => update(index, { ...entry, location: event.target.value || null })} />
                  </Field>
                  <Field label="Grade">
                    <Input value={resumeFieldText(entry.grade)} onChange={(event) => update(index, { ...entry, grade: event.target.value || null })} />
                  </Field>
                  <Field label="Honors" help="Separate honors with commas.">
                    <Input value={entry.honors.join(", ")} onChange={(event) => update(index, { ...entry, honors: parseCommaSeparatedValues(event.target.value) })} />
                  </Field>
                  <Field label="Coursework" help="Separate courses with commas.">
                    <Input value={entry.coursework.join(", ")} onChange={(event) => update(index, { ...entry, coursework: parseCommaSeparatedValues(event.target.value) })} />
                  </Field>
                  <Field label="Details" help="Use one bullet per line.">
                    <Textarea rows={5} value={entry.bullets.map((value) => value.text).join("\n")} onChange={(event) => update(index, { ...entry, bullets: parseStructuredBullets(event.target.value, entry.bullets) })} />
                  </Field>
                </OptionalFields>
              </EntryShell>
            </div>
          );
        })}
      </div>
      <Button className="structured-add-entry" variant="secondary" onClick={add}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add education
      </Button>
    </div>
  );
}
