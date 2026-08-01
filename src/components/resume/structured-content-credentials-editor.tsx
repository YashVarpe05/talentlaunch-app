"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/form";
import type { ResumeBuilderContentReason } from "@/lib/resume-builder-state";
import {
  createBlankNamedEntry,
  createStructuredResumeId,
  duplicateCustomSection,
  duplicateNamedEntry,
  insertResumeEntryCopy,
  moveResumeEntry,
  parseStructuredCustomItems,
  restoreRemovedResumeEntry,
  resumeFieldText,
  withCustomSectionPositions,
} from "@/lib/resume-structured-editor";
import type {
  CanonicalCustomSection,
  CanonicalNamedEntry,
  CanonicalResumeDocument,
} from "@/lib/resume-foundation";
import {
  EntryShell,
  Field,
  entryCountLabel,
  type EntryEditorProps,
} from "./structured-content-editor-fields";
import { ExperienceEditor } from "./structured-content-repeatable-editors";

type DocumentMutation = (
  current: CanonicalResumeDocument,
) => CanonicalResumeDocument;

export type StructuredRemovalAction = {
  label: string;
  entryId: string;
  apply: DocumentMutation;
  undo: DocumentMutation;
};

export function CredentialsEditor({
  document,
  onChange,
  onRemove,
  ...entryProps
}: EntryEditorProps & {
  document: CanonicalResumeDocument;
  onChange: (
    document: CanonicalResumeDocument,
    reason?: ResumeBuilderContentReason,
  ) => void;
  onRemove: (action: StructuredRemovalAction) => void;
}) {
  const groups: Array<{
    key: "certifications" | "awards" | "publications" | "languages";
    label: string;
  }> = [
    { key: "certifications", label: "Certification" },
    { key: "awards", label: "Award" },
    { key: "publications", label: "Publication" },
    { key: "languages", label: "Language" },
  ];

  return (
    <div className="structured-credential-groups">
      <section aria-labelledby="structured-volunteering-heading">
        <h4 id="structured-volunteering-heading">Volunteering</h4>
        <ExperienceEditor
          {...entryProps}
          entries={document.volunteering ?? []}
          entryLabel="Volunteer role"
          addLabel="Add volunteer role"
          onChange={(volunteering, reason) => onChange({ ...document, volunteering }, reason)}
          onRemove={(index, entry, label) => onRemove({
            label,
            entryId: entry.id,
            apply: (current) => ({
              ...current,
              volunteering: (current.volunteering ?? []).filter(
                (candidate) => candidate.id !== entry.id,
              ),
            }),
            undo: (current) => ({
              ...current,
              volunteering: restoreRemovedResumeEntry(
                current.volunteering ?? [],
                entry,
                index,
              ),
            }),
          })}
        />
      </section>
      {groups.map((group) => (
        <NamedEntryGroup
          key={group.key}
          {...entryProps}
          document={document}
          group={group}
          onChange={onChange}
          onRemove={onRemove}
        />
      ))}
      <CustomSectionsEditor
        {...entryProps}
        document={document}
        onChange={onChange}
        onRemove={onRemove}
      />
    </div>
  );
}

function NamedEntryGroup({
  document,
  group,
  onChange,
  onRemove,
  ...entryProps
}: EntryEditorProps & {
  document: CanonicalResumeDocument;
  group: {
    key: "certifications" | "awards" | "publications" | "languages";
    label: string;
  };
  onChange: (
    document: CanonicalResumeDocument,
    reason?: ResumeBuilderContentReason,
  ) => void;
  onRemove: (action: StructuredRemovalAction) => void;
}) {
  const entries = document[group.key] ?? [];
  const add = () => {
    const entry = createBlankNamedEntry();
    onChange({ ...document, [group.key]: [...entries, entry] }, "section_added");
    entryProps.onExpand(entry.id, true);
  };
  const update = (index: number, entry: CanonicalNamedEntry) => onChange({
    ...document,
    [group.key]: entries.map((value, item) => (
      item === index ? { ...entry, sourceRefs: [] } : value
    )),
  });

  return (
    <section aria-labelledby={`structured-${group.key}-heading`}>
      <h4 id={`structured-${group.key}-heading`}>{group.label}s</h4>
      {entries.length > 0 && (
        <div className="structured-entry-list" role="list">
          {entries.map((entry, index) => {
            const title = entry.name || `${group.label} ${index + 1}`;
            const subtitle = [entry.issuer, entry.date?.value]
              .filter(Boolean)
              .join(" · ") || "Add details";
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
                    {
                      ...document,
                      [group.key]: moveResumeEntry(entries, index, direction),
                    },
                    "section_reordered",
                  )}
                  onDuplicate={() => {
                    const copy = duplicateNamedEntry(entry);
                    onChange(
                      {
                        ...document,
                        [group.key]: insertResumeEntryCopy(entries, index, copy),
                      },
                      "section_duplicated",
                    );
                    entryProps.onExpand(copy.id, true);
                  }}
                  onRemove={() => onRemove({
                    label: title,
                    entryId: entry.id,
                    apply: (current) => ({
                      ...current,
                      [group.key]: (current[group.key] ?? []).filter(
                        (candidate) => candidate.id !== entry.id,
                      ),
                    }),
                    undo: (current) => ({
                      ...current,
                      [group.key]: restoreRemovedResumeEntry(
                        current[group.key] ?? [],
                        entry,
                        index,
                      ),
                    }),
                  })}
                >
                  <Field label="Name">
                    <Input
                      value={entry.name}
                      onChange={(event) => update(
                        index,
                        { ...entry, name: event.target.value },
                      )}
                    />
                  </Field>
                  <Field label="Issuer">
                    <Input
                      value={resumeFieldText(entry.issuer)}
                      onChange={(event) => update(
                        index,
                        { ...entry, issuer: event.target.value || null },
                      )}
                    />
                  </Field>
                  <Field label="Date" help="Use YYYY or YYYY-MM.">
                    <Input
                      placeholder="YYYY or YYYY-MM"
                      value={entry.date?.value ?? ""}
                      onChange={(event) => update(index, {
                        ...entry,
                        date: event.target.value
                          ? {
                            value: event.target.value,
                            precision: event.target.value.length > 4 ? "month" : "year",
                          }
                          : null,
                      })}
                    />
                  </Field>
                  <Field label="Description">
                    <Textarea
                      rows={3}
                      value={resumeFieldText(entry.description)}
                      onChange={(event) => update(
                        index,
                        { ...entry, description: event.target.value || null },
                      )}
                    />
                  </Field>
                </EntryShell>
              </div>
            );
          })}
        </div>
      )}
      <Button
        className="structured-add-entry"
        size="sm"
        variant="secondary"
        onClick={add}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add {group.label.toLowerCase()}
      </Button>
    </section>
  );
}

function CustomSectionsEditor({
  document,
  onChange,
  onRemove,
  ...entryProps
}: EntryEditorProps & {
  document: CanonicalResumeDocument;
  onChange: (
    document: CanonicalResumeDocument,
    reason?: ResumeBuilderContentReason,
  ) => void;
  onRemove: (action: StructuredRemovalAction) => void;
}) {
  const entries = document.customSections ?? [];
  const add = () => {
    const entry: CanonicalCustomSection = {
      id: createStructuredResumeId(),
      title: "",
      position: entries.length,
      items: [],
      sourceRefs: [],
    };
    onChange({ ...document, customSections: [...entries, entry] }, "section_added");
    entryProps.onExpand(entry.id, true);
  };
  const update = (index: number, entry: CanonicalCustomSection) => onChange({
    ...document,
    customSections: withCustomSectionPositions(
      entries.map((value, item) => (
        item === index ? { ...entry, sourceRefs: [] } : value
      )),
    ),
  });

  return (
    <section aria-labelledby="structured-custom-sections-heading">
      <h4 id="structured-custom-sections-heading">Custom sections</h4>
      {entries.length > 0 && (
        <div className="structured-entry-list" role="list">
          {entries.map((entry, index) => {
            const title = entry.title || `Custom section ${index + 1}`;
            const subtitle = entry.items.length
              ? entryCountLabel(entry.items.length, "item")
              : "Add section content";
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
                    {
                      ...document,
                      customSections: withCustomSectionPositions(
                        moveResumeEntry(entries, index, direction),
                      ),
                    },
                    "section_reordered",
                  )}
                  onDuplicate={() => {
                    const copy = duplicateCustomSection(entry);
                    const next = insertResumeEntryCopy(entries, index, copy);
                    onChange(
                      {
                        ...document,
                        customSections: withCustomSectionPositions(next),
                      },
                      "section_duplicated",
                    );
                    entryProps.onExpand(copy.id, true);
                  }}
                  onRemove={() => onRemove({
                    label: title,
                    entryId: entry.id,
                    apply: (current) => ({
                      ...current,
                      customSections: withCustomSectionPositions(
                        (current.customSections ?? []).filter(
                          (candidate) => candidate.id !== entry.id,
                        ),
                      ),
                    }),
                    undo: (current) => ({
                      ...current,
                      customSections: withCustomSectionPositions(
                        restoreRemovedResumeEntry(
                          current.customSections ?? [],
                          entry,
                          index,
                        ),
                      ),
                    }),
                  })}
                >
                  <Field label="Section title">
                    <Input
                      maxLength={80}
                      value={entry.title}
                      onChange={(event) => update(
                        index,
                        { ...entry, title: event.target.value },
                      )}
                    />
                  </Field>
                  <Field
                    label="Content"
                    help="Use one item per line. Start a line with “-” for a bullet."
                  >
                    <Textarea
                      rows={6}
                      value={entry.items.map((item) => (
                        `${item.kind === "bullet" ? "- " : ""}${item.text}`
                      )).join("\n")}
                      onChange={(event) => update(index, {
                        ...entry,
                        items: parseStructuredCustomItems(
                          event.target.value,
                          entry.items,
                        ),
                      })}
                    />
                  </Field>
                </EntryShell>
              </div>
            );
          })}
        </div>
      )}
      <Button
        className="structured-add-entry"
        size="sm"
        variant="secondary"
        onClick={add}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add custom section
      </Button>
    </section>
  );
}
