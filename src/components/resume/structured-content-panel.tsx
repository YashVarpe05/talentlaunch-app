"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/form";
import { synchronizeBuilderSections, validateBuilderDocument } from "@/lib/resume-builder-document";
import { normalizeGithubUrl, normalizeLinkedInUrl } from "@/lib/resume-links";
import type {
  CanonicalBullet,
  CanonicalCustomSection,
  CanonicalDateRange,
  CanonicalEducation,
  CanonicalExperience,
  CanonicalLink,
  CanonicalNamedEntry,
  CanonicalProject,
  CanonicalResumeDocument,
  CanonicalSkill,
} from "@/lib/resume-foundation";

export type StructuredContentSection = "basics" | "summary" | "experience" | "projects" | "education" | "skills" | "credentials";

const SECTIONS: Array<{ id: StructuredContentSection; label: string }> = [
  { id: "basics", label: "Contact" },
  { id: "summary", label: "Summary" },
  { id: "experience", label: "Experience" },
  { id: "projects", label: "Projects" },
  { id: "education", label: "Education" },
  { id: "skills", label: "Skills" },
  { id: "credentials", label: "More" },
];

const newId = () => globalThis.crypto.randomUUID();
const text = (value: string | null | undefined) => value ?? "";

function dateRange(start: string, end: string, isCurrent: boolean): CanonicalDateRange | null {
  if (!start && !end && !isCurrent) return null;
  const point = (value: string) => value ? { value, precision: value.length > 4 ? "month" as const : "year" as const } : null;
  return { start: point(start), end: isCurrent ? null : point(end), isCurrent, display: null };
}

function bulletsFromText(value: string, previous: CanonicalBullet[]): CanonicalBullet[] {
  return value.split(/\r?\n/).map((entry) => entry.replace(/^[-*]\s*/, "").trim()).filter(Boolean).map((entry, index) => ({
    id: previous[index]?.id ?? newId(), text: entry,
    evidenceRefs: previous[index]?.text === entry ? previous[index].evidenceRefs : [],
    sourceRefs: previous[index]?.text === entry ? previous[index].sourceRefs : [],
  }));
}

function customItemsFromText(value: string, previous: CanonicalCustomSection["items"]): CanonicalCustomSection["items"] {
  return value.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean).map((entry, index) => {
    const bullet = /^[-*]\s+/.test(entry);
    return {
      id: previous[index]?.id ?? newId(),
      kind: bullet ? "bullet" : "line",
      text: entry.replace(/^[-*]\s+/, ""),
      position: index,
    };
  });
}

function linkType(url: string): CanonicalLink["type"] {
  if (/linkedin\.com/i.test(url)) return "linkedin";
  if (/github\.com/i.test(url)) return "github";
  return "website";
}

function linksFromText(value: string, previous: CanonicalLink[]): CanonicalLink[] {
  return value.split(/[\n,]+/).map((entry) => entry.trim()).filter(Boolean).map((url, index) => {
    const before = previous.find((entry) => entry.url === url) ?? previous[index];
    return { id: before?.id ?? newId(), type: linkType(url), url, label: before?.label || linkType(url), verificationStatus: before?.url === url ? before.verificationStatus : "user_confirmed", sourceRefs: before?.url === url ? before.sourceRefs : [] };
  });
}

function blankExperience(): CanonicalExperience {
  return { id: newId(), organization: null, role: null, employmentType: "", location: null, dateRange: null, summary: null, bullets: [], skills: [], links: [], sourceRefs: [] };
}

function blankProject(): CanonicalProject {
  return { id: newId(), name: "", role: null, organization: null, dateRange: null, description: null, bullets: [], technologies: [], links: [], sourceRefs: [] };
}

function blankEducation(): CanonicalEducation {
  return { id: newId(), institution: null, credential: null, fieldOfStudy: null, location: null, dateRange: null, grade: null, honors: [], coursework: [], bullets: [], sourceRefs: [] };
}

function blankNamed(): CanonicalNamedEntry {
  return { id: newId(), name: "", issuer: null, date: null, description: null, links: [], sourceRefs: [] };
}

export function StructuredContentPanel({ document, syncing, selectedSection, onChange }: {
  document: CanonicalResumeDocument;
  syncing: boolean;
  selectedSection?: StructuredContentSection;
  onChange: (document: CanonicalResumeDocument) => void;
}) {
  const [section, setSection] = useState<StructuredContentSection>(selectedSection ?? "basics");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<{ label: string; apply: () => CanonicalResumeDocument } | null>(null);
  const [undoDocument, setUndoDocument] = useState<CanonicalResumeDocument | null>(null);
  const errors = useMemo(() => validateBuilderDocument(document), [document]);

  function commit(next: CanonicalResumeDocument) {
    onChange(synchronizeBuilderSections(next));
  }

  function remove(label: string, apply: () => CanonicalResumeDocument) {
    setPendingDelete({ label, apply });
  }

  function confirmDelete() {
    if (!pendingDelete) return;
    setUndoDocument(document);
    commit(pendingDelete.apply());
    setPendingDelete(null);
  }

  const toggle = (key: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  return (
    <div className="py-4" data-testid="builder-structured-content" aria-busy={syncing}>
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">Resume content</h2><p className="mt-1 text-[11px] text-muted">Structured fields and canvas stay synchronized.</p></div>{syncing && <span className="text-[10px] text-brand-light">Syncing</span>}</div>
      <div className="mt-3 grid grid-cols-4 gap-1 border-b border-ui pb-2">
        {SECTIONS.map((item) => <button type="button" key={item.id} onClick={() => setSection(item.id)} aria-pressed={section === item.id} className={`min-w-0 rounded-md px-1 py-1.5 text-[10px] ${section === item.id ? "bg-brand/15 text-brand-light" : "text-muted hover:bg-surface-hover"}`}>{item.label}</button>)}
      </div>
      {errors.length > 0 && <div className="mt-3 rounded-md border border-warning/30 bg-warning/10 p-2 text-[10px] leading-4 text-warning-light">{errors[0]}{errors.length > 1 ? ` +${errors.length - 1} more` : ""}</div>}
      {undoDocument && <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-ui p-2 text-[10px]"><span>Entry removed.</span><Button size="sm" variant="ghost" onClick={() => { commit(undoDocument); setUndoDocument(null); }}><RotateCcw className="h-3.5 w-3.5" />Undo</Button></div>}

      <fieldset className="mt-4" disabled={syncing}>
        {section === "basics" && <BasicsEditor document={document} onChange={commit} />}
        {section === "summary" && <SummaryEditor document={document} onChange={commit} />}
        {section === "experience" && <ExperienceEditor entries={document.experience ?? []} collapsed={collapsed} toggle={toggle} onChange={(entries) => commit({ ...document, experience: entries })} onRemove={(index, label) => remove(label, () => ({ ...document, experience: (document.experience ?? []).filter((_, item) => item !== index) }))} />}
        {section === "projects" && <ProjectEditor entries={document.projects ?? []} collapsed={collapsed} toggle={toggle} onChange={(entries) => commit({ ...document, projects: entries })} onRemove={(index, label) => remove(label, () => ({ ...document, projects: (document.projects ?? []).filter((_, item) => item !== index) }))} />}
        {section === "education" && <EducationEditor entries={document.education ?? []} collapsed={collapsed} toggle={toggle} onChange={(entries) => commit({ ...document, education: entries })} onRemove={(index, label) => remove(label, () => ({ ...document, education: (document.education ?? []).filter((_, item) => item !== index) }))} />}
        {section === "skills" && <SkillsEditor entries={document.skills ?? []} onChange={(skills) => commit({ ...document, skills })} />}
        {section === "credentials" && <CredentialsEditor document={document} collapsed={collapsed} toggle={toggle} onChange={commit} onRemove={remove} />}
      </fieldset>

      <Dialog open={Boolean(pendingDelete)} onClose={() => setPendingDelete(null)} title="Remove resume entry" description={`Remove ${pendingDelete?.label ?? "this entry"} from the working draft?`} footer={<><Button variant="ghost" onClick={() => setPendingDelete(null)}>Cancel</Button><Button variant="danger" onClick={confirmDelete}><Trash2 className="h-4 w-4" />Remove</Button></>}><p className="text-sm leading-6 text-muted">You can undo this change until another entry is removed or the page reloads.</p></Dialog>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string | null; children: React.ReactNode }) {
  return <div><Label>{label}</Label>{children}{error && <p role="alert" className="mt-1 text-[10px] leading-4 text-danger-light">{error}</p>}</div>;
}

function BasicsEditor({ document, onChange }: { document: CanonicalResumeDocument; onChange: (value: CanonicalResumeDocument) => void }) {
  const update = (key: keyof CanonicalResumeDocument["basics"], value: unknown) => onChange({ ...document, basics: { ...document.basics, [key]: value } });
  const email = text(document.basics.email).trim();
  const phone = text(document.basics.phone).trim();
  const profileError = (value: string, kind: "linkedin" | "github") => {
    if (!value) return null;
    const normalized = kind === "linkedin" ? normalizeLinkedInUrl(value) : normalizeGithubUrl(value);
    return normalized ? null : kind === "linkedin" ? "Use linkedin.com/in/username." : "Use github.com/username.";
  };
  const emailError = email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "Enter a valid email address." : null;
  const phoneError = phone && !/^[+()\d\s.-]{7,40}$/.test(phone) ? "Use 7-40 digits and standard phone punctuation." : null;
  const linkedinError = profileError(text(document.basics.linkedin), "linkedin");
  const githubError = profileError(text(document.basics.github), "github");
  return <div className="space-y-3">
    <Field label="Full name"><Input value={text(document.basics.name)} maxLength={120} onChange={(event) => update("name", event.target.value || null)} /></Field>
    <Field label="Professional headline"><Input value={text(document.basics.headline)} maxLength={160} onChange={(event) => update("headline", event.target.value || null)} /></Field>
    <Field label="Email" error={emailError}><Input type="email" aria-invalid={Boolean(emailError)} value={email} maxLength={254} onChange={(event) => update("email", event.target.value || null)} /></Field>
    <Field label="Phone" error={phoneError}><Input type="tel" aria-invalid={Boolean(phoneError)} value={phone} maxLength={40} onChange={(event) => update("phone", event.target.value || null)} /></Field>
    <Field label="Location"><Input value={text(document.basics.location?.display)} maxLength={160} onChange={(event) => update("location", event.target.value ? { ...document.basics.location, display: event.target.value } : null)} /></Field>
    <Field label="LinkedIn URL" error={linkedinError}><Input type="url" aria-invalid={Boolean(linkedinError)} value={text(document.basics.linkedin)} onChange={(event) => update("linkedin", event.target.value || null)} /></Field>
    <Field label="GitHub URL" error={githubError}><Input type="url" aria-invalid={Boolean(githubError)} value={text(document.basics.github)} onChange={(event) => update("github", event.target.value || null)} /></Field>
  </div>;
}

function SummaryEditor({ document, onChange }: { document: CanonicalResumeDocument; onChange: (value: CanonicalResumeDocument) => void }) {
  return <Field label="Professional summary"><Textarea rows={8} maxLength={2_000} value={text(document.summary?.text)} onChange={(event) => onChange({ ...document, summary: event.target.value ? { id: document.summary?.id ?? newId(), text: event.target.value, evidenceRefs: document.summary?.text === event.target.value ? document.summary.evidenceRefs : [], sourceRefs: document.summary?.text === event.target.value ? document.summary.sourceRefs : [] } : null })} /></Field>;
}

function EntryShell({ id, title, collapsed, onToggle, onRemove, children }: { id: string; title: string; collapsed: boolean; onToggle: () => void; onRemove: () => void; children: React.ReactNode }) {
  return <div className="border-b border-ui py-3" data-entry-id={id}><div className="flex items-center gap-2"><button type="button" onClick={onToggle} className="icon-command h-7 w-7" aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}>{collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</button><span className="min-w-0 flex-1 truncate text-xs font-medium">{title}</span><button type="button" onClick={onRemove} className="icon-command h-7 w-7 text-danger-light" aria-label={`Remove ${title}`}><Trash2 className="h-3.5 w-3.5" /></button></div>{!collapsed && <div className="mt-3 space-y-3 pl-1">{children}</div>}</div>;
}

function DateFields({ value, onChange }: { value: CanonicalDateRange | null; onChange: (value: CanonicalDateRange | null) => void }) {
  const start = value?.start?.value ?? "";
  const end = value?.end?.value ?? "";
  const validDate = (date: string) => !date || /^(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2]))?$/.test(date);
  const startError = validDate(start) ? null : "Use YYYY or YYYY-MM.";
  const endError = validDate(end) ? null : "Use YYYY or YYYY-MM.";
  const rangeError = !startError && !endError && start && end && !value?.isCurrent && end < start ? "End date must not precede start date." : null;
  return <div className="grid grid-cols-2 gap-2"><Field label="Start" error={startError}><Input aria-invalid={Boolean(startError)} placeholder="YYYY or YYYY-MM" value={start} onChange={(event) => onChange(dateRange(event.target.value, end, Boolean(value?.isCurrent)))} /></Field><Field label="End" error={endError ?? rangeError}><Input aria-invalid={Boolean(endError ?? rangeError)} disabled={value?.isCurrent} placeholder="YYYY or YYYY-MM" value={end} onChange={(event) => onChange(dateRange(start, event.target.value, Boolean(value?.isCurrent)))} /></Field><label className="col-span-2 flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={Boolean(value?.isCurrent)} onChange={(event) => onChange(dateRange(start, end, event.target.checked))} />Current position</label></div>;
}

function ExperienceEditor({ entries, collapsed, toggle, onChange, onRemove, entryLabel = "Experience", addLabel = "Add experience" }: { entries: CanonicalExperience[]; collapsed: Set<string>; toggle: (id: string) => void; onChange: (entries: CanonicalExperience[]) => void; onRemove: (index: number, label: string) => void; entryLabel?: string; addLabel?: string }) {
  const update = (index: number, value: CanonicalExperience) => onChange(entries.map((entry, item) => item === index ? value : entry));
  return <div>{entries.map((entry, index) => <EntryShell key={entry.id} id={entry.id} title={entry.role || entry.organization || `${entryLabel} ${index + 1}`} collapsed={collapsed.has(entry.id)} onToggle={() => toggle(entry.id)} onRemove={() => onRemove(index, entry.role || entry.organization || `${entryLabel} ${index + 1}`)}><Field label="Role"><Input value={text(entry.role)} onChange={(event) => update(index, { ...entry, role: event.target.value || null })} /></Field><Field label="Organization"><Input value={text(entry.organization)} onChange={(event) => update(index, { ...entry, organization: event.target.value || null })} /></Field><Field label="Employment type"><Input value={text(entry.employmentType)} onChange={(event) => update(index, { ...entry, employmentType: event.target.value })} /></Field><Field label="Location"><Input value={text(entry.location)} onChange={(event) => update(index, { ...entry, location: event.target.value || null })} /></Field><DateFields value={entry.dateRange} onChange={(value) => update(index, { ...entry, dateRange: value })} /><Field label="Summary"><Textarea rows={3} value={text(entry.summary)} onChange={(event) => update(index, { ...entry, summary: event.target.value || null })} /></Field><Field label="Skills (comma-separated)"><Input value={entry.skills.join(", ")} onChange={(event) => update(index, { ...entry, skills: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} /></Field><Field label="Links"><Textarea rows={2} value={entry.links.map((value) => value.url).join("\n")} onChange={(event) => update(index, { ...entry, links: linksFromText(event.target.value, entry.links) })} /></Field><Field label="Bullets (one per line)"><Textarea rows={7} value={entry.bullets.map((value) => value.text).join("\n")} onChange={(event) => update(index, { ...entry, bullets: bulletsFromText(event.target.value, entry.bullets) })} /></Field></EntryShell>)}<Button className="mt-3 w-full" variant="secondary" onClick={() => onChange([...entries, blankExperience()])}><Plus className="h-4 w-4" />{addLabel}</Button></div>;
}

function ProjectEditor({ entries, collapsed, toggle, onChange, onRemove }: { entries: CanonicalProject[]; collapsed: Set<string>; toggle: (id: string) => void; onChange: (entries: CanonicalProject[]) => void; onRemove: (index: number, label: string) => void }) {
  const update = (index: number, value: CanonicalProject) => onChange(entries.map((entry, item) => item === index ? value : entry));
  return <div>{entries.map((entry, index) => <EntryShell key={entry.id} id={entry.id} title={entry.name || `Project ${index + 1}`} collapsed={collapsed.has(entry.id)} onToggle={() => toggle(entry.id)} onRemove={() => onRemove(index, entry.name || `Project ${index + 1}`)}><Field label="Project name"><Input value={entry.name} onChange={(event) => update(index, { ...entry, name: event.target.value })} /></Field><Field label="Role"><Input value={text(entry.role)} onChange={(event) => update(index, { ...entry, role: event.target.value || null })} /></Field><Field label="Organization"><Input value={text(entry.organization)} onChange={(event) => update(index, { ...entry, organization: event.target.value || null })} /></Field><DateFields value={entry.dateRange} onChange={(value) => update(index, { ...entry, dateRange: value })} /><Field label="Description"><Textarea rows={3} value={text(entry.description)} onChange={(event) => update(index, { ...entry, description: event.target.value || null })} /></Field><Field label="Technologies"><Input value={entry.technologies.join(", ")} onChange={(event) => update(index, { ...entry, technologies: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} /></Field><Field label="Links"><Textarea rows={2} value={entry.links.map((value) => value.url).join("\n")} onChange={(event) => update(index, { ...entry, links: linksFromText(event.target.value, entry.links) })} /></Field><Field label="Bullets"><Textarea rows={6} value={entry.bullets.map((value) => value.text).join("\n")} onChange={(event) => update(index, { ...entry, bullets: bulletsFromText(event.target.value, entry.bullets) })} /></Field></EntryShell>)}<Button className="mt-3 w-full" variant="secondary" onClick={() => onChange([...entries, blankProject()])}><Plus className="h-4 w-4" />Add project</Button></div>;
}

function EducationEditor({ entries, collapsed, toggle, onChange, onRemove }: { entries: CanonicalEducation[]; collapsed: Set<string>; toggle: (id: string) => void; onChange: (entries: CanonicalEducation[]) => void; onRemove: (index: number, label: string) => void }) {
  const update = (index: number, value: CanonicalEducation) => onChange(entries.map((entry, item) => item === index ? value : entry));
  return <div>{entries.map((entry, index) => <EntryShell key={entry.id} id={entry.id} title={entry.credential || entry.institution || `Education ${index + 1}`} collapsed={collapsed.has(entry.id)} onToggle={() => toggle(entry.id)} onRemove={() => onRemove(index, entry.credential || entry.institution || `Education ${index + 1}`)}><Field label="Institution"><Input value={text(entry.institution)} onChange={(event) => update(index, { ...entry, institution: event.target.value || null })} /></Field><Field label="Credential"><Input value={text(entry.credential)} onChange={(event) => update(index, { ...entry, credential: event.target.value || null })} /></Field><Field label="Field of study"><Input value={text(entry.fieldOfStudy)} onChange={(event) => update(index, { ...entry, fieldOfStudy: event.target.value || null })} /></Field><Field label="Location"><Input value={text(entry.location)} onChange={(event) => update(index, { ...entry, location: event.target.value || null })} /></Field><DateFields value={entry.dateRange} onChange={(value) => update(index, { ...entry, dateRange: value })} /><Field label="Grade"><Input value={text(entry.grade)} onChange={(event) => update(index, { ...entry, grade: event.target.value || null })} /></Field><Field label="Honors"><Input value={entry.honors.join(", ")} onChange={(event) => update(index, { ...entry, honors: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} /></Field><Field label="Coursework"><Input value={entry.coursework.join(", ")} onChange={(event) => update(index, { ...entry, coursework: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} /></Field><Field label="Bullets"><Textarea rows={5} value={entry.bullets.map((value) => value.text).join("\n")} onChange={(event) => update(index, { ...entry, bullets: bulletsFromText(event.target.value, entry.bullets) })} /></Field></EntryShell>)}<Button className="mt-3 w-full" variant="secondary" onClick={() => onChange([...entries, blankEducation()])}><Plus className="h-4 w-4" />Add education</Button></div>;
}

function SkillsEditor({ entries, onChange }: { entries: CanonicalSkill[]; onChange: (entries: CanonicalSkill[]) => void }) {
  const duplicates = entries.map((entry) => entry.displayName.trim().toLowerCase()).filter((value, index, values) => value && values.indexOf(value) !== index);
  return <div><Field label="One skill per line" error={duplicates.length ? `Remove duplicate skill: ${duplicates[0]}.` : null}><Textarea aria-invalid={duplicates.length > 0} rows={14} value={entries.map((entry) => entry.category && entry.category !== "Technical" ? `${entry.category} | ${entry.displayName}` : entry.displayName).join("\n")} onChange={(event) => { const previous = new Map(entries.map((entry) => [entry.displayName.toLowerCase(), entry])); const next = event.target.value.split(/\r?\n/).map((value) => value.trim()).filter(Boolean).map((value) => { const [maybeCategory, ...parts] = value.split("|").map((part) => part.trim()); const displayName = parts.length ? parts.join(" | ") : maybeCategory; const category = parts.length ? maybeCategory : "Technical"; const before = previous.get(displayName.toLowerCase()); return { id: before?.id ?? newId(), canonicalName: displayName.toLowerCase(), displayName, category, evidenceRefs: before?.evidenceRefs ?? [], sourceRefs: before?.sourceRefs ?? [], verificationStatus: before?.verificationStatus ?? "user_confirmed" } satisfies CanonicalSkill; }); onChange(next); }} /></Field><p className="mt-2 text-[10px] leading-4 text-subtle">Use Category | Skill to preserve skill groups. Reorder the lines to change the displayed order.</p></div>;
}

function CredentialsEditor({ document, collapsed, toggle, onChange, onRemove }: { document: CanonicalResumeDocument; collapsed: Set<string>; toggle: (id: string) => void; onChange: (document: CanonicalResumeDocument) => void; onRemove: (label: string, apply: () => CanonicalResumeDocument) => void }) {
  const groups: Array<{ key: "certifications" | "awards" | "publications" | "languages"; label: string }> = [{ key: "certifications", label: "Certification" }, { key: "awards", label: "Award" }, { key: "publications", label: "Publication" }, { key: "languages", label: "Language" }];
  return <div className="space-y-5">
    <section>
      <h3 className="text-xs font-semibold">Volunteering</h3>
      <ExperienceEditor entries={document.volunteering ?? []} collapsed={collapsed} toggle={toggle} entryLabel="Volunteer role" addLabel="Add volunteer role" onChange={(volunteering) => onChange({ ...document, volunteering })} onRemove={(index, label) => onRemove(label, () => ({ ...document, volunteering: (document.volunteering ?? []).filter((_, item) => item !== index) }))} />
    </section>
    {groups.map((group) => { const entries = document[group.key] ?? []; return <section key={group.key}><h3 className="text-xs font-semibold">{group.label}s</h3>{entries.map((entry, index) => <EntryShell key={entry.id} id={entry.id} title={entry.name || `${group.label} ${index + 1}`} collapsed={collapsed.has(entry.id)} onToggle={() => toggle(entry.id)} onRemove={() => onRemove(entry.name || group.label, () => ({ ...document, [group.key]: entries.filter((_, item) => item !== index) }))}><Field label="Name"><Input value={entry.name} onChange={(event) => onChange({ ...document, [group.key]: entries.map((value, item) => item === index ? { ...value, name: event.target.value } : value) })} /></Field><Field label="Issuer"><Input value={text(entry.issuer)} onChange={(event) => onChange({ ...document, [group.key]: entries.map((value, item) => item === index ? { ...value, issuer: event.target.value || null } : value) })} /></Field><Field label="Date"><Input placeholder="YYYY or YYYY-MM" value={entry.date?.value ?? ""} onChange={(event) => onChange({ ...document, [group.key]: entries.map((value, item) => item === index ? { ...value, date: event.target.value ? { value: event.target.value, precision: event.target.value.length > 4 ? "month" : "year" } : null } : value) })} /></Field><Field label="Description"><Textarea rows={3} value={text(entry.description)} onChange={(event) => onChange({ ...document, [group.key]: entries.map((value, item) => item === index ? { ...value, description: event.target.value || null } : value) })} /></Field></EntryShell>)}<Button className="mt-2 w-full" size="sm" variant="secondary" onClick={() => onChange({ ...document, [group.key]: [...entries, blankNamed()] })}><Plus className="h-3.5 w-3.5" />Add {group.label.toLowerCase()}</Button></section>; })}
    <CustomSectionsEditor document={document} collapsed={collapsed} toggle={toggle} onChange={onChange} onRemove={onRemove} />
  </div>;
}

function CustomSectionsEditor({ document, collapsed, toggle, onChange, onRemove }: { document: CanonicalResumeDocument; collapsed: Set<string>; toggle: (id: string) => void; onChange: (document: CanonicalResumeDocument) => void; onRemove: (label: string, apply: () => CanonicalResumeDocument) => void }) {
  const entries = document.customSections ?? [];
  return <section><h3 className="text-xs font-semibold">Custom sections</h3>{entries.map((entry, index) => <EntryShell key={entry.id} id={entry.id} title={entry.title || `Custom section ${index + 1}`} collapsed={collapsed.has(entry.id)} onToggle={() => toggle(entry.id)} onRemove={() => onRemove(entry.title || "custom section", () => ({ ...document, customSections: entries.filter((_, item) => item !== index) }))}><Field label="Section title"><Input maxLength={80} value={entry.title} onChange={(event) => onChange({ ...document, customSections: entries.map((value, item) => item === index ? { ...value, title: event.target.value } : value) })} /></Field><Field label="Content (one item per line)"><Textarea rows={6} value={entry.items.map((item) => `${item.kind === "bullet" ? "- " : ""}${item.text}`).join("\n")} onChange={(event) => onChange({ ...document, customSections: entries.map((value, item) => item === index ? { ...value, items: customItemsFromText(event.target.value, value.items) } : value) })} /></Field></EntryShell>)}<Button className="mt-2 w-full" size="sm" variant="secondary" onClick={() => onChange({ ...document, customSections: [...entries, { id: newId(), title: "Additional Information", position: entries.length, items: [{ id: newId(), kind: "line", text: "Add details here.", position: 0 }], sourceRefs: [] }] })}><Plus className="h-3.5 w-3.5" />Add custom section</Button></section>;
}
