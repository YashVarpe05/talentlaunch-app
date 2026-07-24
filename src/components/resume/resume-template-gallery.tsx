"use client";

import { useEffect, useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import type { CanonicalResumeDocument } from "@/lib/resume-foundation";
import { buildResumeTemplateModel, type ResumeTemplateModel } from "@/lib/resume-template-model";
import {
  getResumePrintLayout,
  type ResumeTemplateConfig,
  type ResumeTemplateId,
} from "@/lib/resume-templates";

type ResumeTemplateGalleryProps = {
  document: CanonicalResumeDocument;
  templates: ResumeTemplateConfig[];
  selectedTemplateId: ResumeTemplateId;
  recommendedTemplateId: ResumeTemplateId;
  onSelect: (templateId: ResumeTemplateId) => void;
};

export function ResumeTemplateGallery({
  document,
  templates,
  selectedTemplateId,
  recommendedTemplateId,
  onSelect,
}: ResumeTemplateGalleryProps) {
  const model = useMemo(() => buildResumeTemplateModel(document), [document]);
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<ResumeTemplateId, HTMLButtonElement>());
  const selectedIndex = templates.findIndex((template) => template.templateId === selectedTemplateId);
  const activeIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const templateKey = templates.map((template) => template.templateId).join("|");

  useEffect(() => {
    const track = trackRef.current;
    const selectedCard = cardRefs.current.get(selectedTemplateId);
    if (!track || !selectedCard) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({
      behavior: reducedMotion ? "auto" : "smooth",
      left: Math.max(0, selectedCard.offsetLeft - ((track.clientWidth - selectedCard.clientWidth) / 2)),
    });
  }, [selectedTemplateId, templateKey]);

  function selectAt(index: number) {
    const template = templates[index];
    if (!template) return;
    onSelect(template.templateId);
    window.requestAnimationFrame(() => cardRefs.current.get(template.templateId)?.focus());
  }

  function handleCardKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const nextIndex = event.key === "ArrowLeft" || event.key === "ArrowUp"
      ? Math.max(0, index - 1)
      : event.key === "ArrowRight" || event.key === "ArrowDown"
        ? Math.min(templates.length - 1, index + 1)
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? templates.length - 1
            : null;
    if (nextIndex == null) return;
    event.preventDefault();
    selectAt(nextIndex);
  }

  return (
    <section className="resume-template-gallery" aria-labelledby="resume-template-gallery-title" data-testid="template-gallery">
      <div className="resume-template-gallery-heading">
        <div>
          <h3 id="resume-template-gallery-title">Choose a resume template</h3>
          <p>{templates.length} resume design{templates.length === 1 ? "" : "s"} shown</p>
        </div>
        <div className="resume-template-gallery-controls" aria-label="Browse resume templates">
          <button
            type="button"
            onClick={() => selectAt(activeIndex - 1)}
            disabled={activeIndex <= 0}
            aria-label="Previous resume template"
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <span aria-live="polite">{templates.length ? `${activeIndex + 1} / ${templates.length}` : "0 / 0"}</span>
          <button
            type="button"
            onClick={() => selectAt(activeIndex + 1)}
            disabled={activeIndex >= templates.length - 1}
            aria-label="Next resume template"
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className="resume-template-gallery-track"
        role="radiogroup"
        aria-label="Resume templates"
        aria-orientation="horizontal"
        data-testid="resume-template-picker"
      >
        {templates.map((template, index) => {
          const selected = template.templateId === selectedTemplateId;
          const recommended = template.templateId === recommendedTemplateId;
          const accessibleLabel = [
            template.label,
            template.atsProfile === "strict" ? "Strict ATS" : "Standard ATS",
            `best for ${template.bestFor}`,
            recommended ? "best match" : "",
            selected ? "selected" : "",
          ].filter(Boolean).join(", ");
          return (
            <button
              key={template.templateId}
              ref={(node) => {
                if (node) cardRefs.current.set(template.templateId, node);
                else cardRefs.current.delete(template.templateId);
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={accessibleLabel}
              aria-posinset={index + 1}
              aria-setsize={templates.length}
              tabIndex={selected || (selectedIndex < 0 && index === 0) ? 0 : -1}
              data-selected={selected}
              data-recommended={recommended}
              data-testid={`template-card-${template.templateId}`}
              className="resume-template-card"
              onClick={() => onSelect(template.templateId)}
              onKeyDown={(event) => handleCardKeyDown(event, index)}
            >
              <TemplateThumbnail template={template} model={model} />
              <span className="resume-template-card-copy">
                <span className="resume-template-card-title">
                  <span>{template.label}</span>
                  {selected
                    ? <CheckCircle2 aria-hidden="true" />
                    : recommended
                      ? <span className="resume-template-best-match">Best match</span>
                      : null}
                </span>
                <span className="resume-template-card-meta">
                  <span>{template.group}</span>
                  <span className={template.atsProfile === "strict" ? "resume-template-strict" : ""}>
                    <ShieldCheck aria-hidden="true" />
                    {template.atsProfile === "strict" ? "Strict ATS" : "Standard ATS"}
                  </span>
                </span>
                <span className="resume-template-card-best-for"><strong>Best for:</strong> {template.bestFor}</span>
                <span className="resume-template-card-description">{template.description}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="resume-template-gallery-help">Use Arrow keys to compare templates. Selecting one updates only presentation and opens the live export preview.</p>
    </section>
  );
}

function TemplateThumbnail({
  template,
  model,
}: {
  template: ResumeTemplateConfig;
  model: ResumeTemplateModel;
}) {
  const textAlign = template.contactAlignment;
  const fontFamily = template.font === "verdanaSerif"
    ? "Georgia, serif"
    : template.font === "roboto"
      ? "Roboto, Arial, sans-serif"
      : template.font === "droid"
        ? "Droid Sans, Arial, sans-serif"
        : "Verdana, Arial, sans-serif";
  const printLayout = getResumePrintLayout(template);
  const prioritizedSections = [...model.sections].sort((left, right) => {
    const rank = (heading: string) => {
      const normalized = heading.toLowerCase();
      const index = template.previewSections.findIndex((label) => normalized.includes(label.toLowerCase()));
      return index < 0 ? template.previewSections.length : index;
    };
    return rank(left.heading) - rank(right.heading);
  });

  return (
    <span
      aria-hidden="true"
      className="resume-template-thumbnail"
      style={{
        fontFamily,
        padding: `${Math.max(8, printLayout.paddingVertical / 5)}px ${Math.max(9, printLayout.paddingHorizontal / 5)}px`,
      }}
    >
      <span
        className="resume-template-thumbnail-header"
        style={{
          borderColor: template.pdfTemplate === "modern" ? template.accent : "#475569",
          borderBottomWidth: template.pdfTemplate === "modern" ? "2px" : "1px",
          textAlign,
        }}
      >
        <span className="resume-template-thumbnail-name" style={{ color: template.pdfTemplate === "modern" ? template.accent : "#111827" }}>{model.name}</span>
        {model.headline && <span className="resume-template-thumbnail-headline">{model.headline}</span>}
        <span className="resume-template-thumbnail-contact">{model.contact.slice(0, 3).join(" | ")}</span>
      </span>
      <span className="resume-template-thumbnail-sections">
        {prioritizedSections.slice(0, 4).map((section) => (
          <span key={section.id} className="resume-template-thumbnail-section">
            <span
              className="resume-template-thumbnail-section-title"
              data-style={template.headingStyle}
              style={template.headingStyle === "shaded"
                ? { backgroundColor: "#e9edf2" }
                : { borderColor: template.accent, color: template.accent }}
            >
              {template.headingCase === "uppercase" ? section.heading.toUpperCase() : section.heading}
            </span>
            {section.entries.slice(0, 2).map((entry) => (
              <span key={entry.id} className="resume-template-thumbnail-entry">
                <span className="resume-template-thumbnail-entry-title">{entry.primary ?? entry.detail}</span>
                {entry.bullets.slice(0, 2).map((bullet, bulletIndex) => (
                  <span key={`${entry.id}-${bulletIndex}`} className="resume-template-thumbnail-bullet">
                    {template.bulletStyle === "dash" ? "—" : "•"} {bullet}
                  </span>
                ))}
              </span>
            ))}
          </span>
        ))}
      </span>
    </span>
  );
}
