"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { buildResumeTemplateModel, type ResumeTemplateEntry } from "@/lib/resume-template-model";
import type { CanonicalResumeDocument } from "@/lib/resume-foundation";
import { getResumePrintLayout, getResumeTemplate, resumePointsToCssPixels, type ResumeBuilderSettings } from "@/lib/resume-templates";
import type { DocumentPageMetrics } from "./document-editor";

const PAGE_WIDTH = 794;
const PAGE_HEIGHT = PAGE_WIDTH * (297 / 210);

export function ResumeTemplatePreview({
  document,
  settings,
  canvasZoom,
  onPageMetrics,
}: {
  document: CanonicalResumeDocument;
  settings: ResumeBuilderSettings;
  canvasZoom: "fit" | "100";
  onPageMetrics?: (metrics: DocumentPageMetrics) => void;
}) {
  const model = useMemo(() => buildResumeTemplateModel(document), [document]);
  const template = getResumeTemplate(settings.templateId);
  const printLayout = getResumePrintLayout(settings);
  const modern = template.pdfTemplate === "modern";
  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ scale: 1, height: PAGE_HEIGHT, offset: 0 });

  useEffect(() => {
    const viewport = viewportRef.current;
    const page = pageRef.current;
    if (!viewport || !page || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const lastSection = page.lastElementChild as HTMLElement | null;
        const paddingBottom = Number.parseFloat(window.getComputedStyle(page).paddingBottom) || 0;
        const measuredHeight = Math.max(1, lastSection ? lastSection.offsetTop + lastSection.offsetHeight + paddingBottom : page.scrollHeight);
        const canvasHeight = Math.max(page.scrollHeight, PAGE_HEIGHT);
        const pages = Math.max(1, Math.ceil(measuredHeight / PAGE_HEIGHT - 0.01));
        const finalPageHeight = measuredHeight - (pages - 1) * PAGE_HEIGHT;
        onPageMetrics?.({ pages, utilization: Math.max(1, Math.min(100, Math.round((finalPageHeight / PAGE_HEIGHT) * 100))) });
        const scale = canvasZoom === "fit" ? Math.min(1, viewport.clientWidth / PAGE_WIDTH) : 1;
        const next = {
          scale,
          height: canvasHeight * scale,
          offset: canvasZoom === "fit" ? Math.max(0, (viewport.clientWidth - PAGE_WIDTH * scale) / 2) : 0,
        };
        setLayout((current) => current.scale === next.scale && current.height === next.height && current.offset === next.offset ? current : next);
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(page);
    measure();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [canvasZoom, onPageMetrics]);

  const classes = [
    "resume-template-page",
    `resume-template-${settings.templateId}`,
    `resume-density-${settings.density}`,
    `resume-font-${settings.font}`,
    `resume-margin-${settings.margin}`,
    `resume-size-${settings.fontSize}`,
    `resume-line-${settings.lineHeight}`,
    `resume-bullets-${settings.bulletStyle}`,
    `resume-heading-case-${settings.headingCase}`,
    `resume-heading-style-${settings.headingStyle}`,
    `resume-rule-${settings.rulePosition}`,
    `resume-contact-${settings.contactAlignment}`,
  ].join(" ");

  return (
    <div className="w-full max-w-full overflow-hidden rounded-lg border border-white/10 bg-[#f4f7fb] p-3" data-testid="resume-template-preview">
      <div ref={viewportRef} className={canvasZoom === "100" ? "overflow-x-auto pb-2" : "overflow-hidden"} style={canvasZoom === "fit" ? { height: layout.height } : undefined}>
        <article
          ref={pageRef}
          className={classes}
          data-testid="resume-document-page"
          data-template-id={settings.templateId}
          style={{
            marginLeft: canvasZoom === "fit" ? layout.offset : "auto",
            transform: canvasZoom === "fit" ? `scale(${layout.scale})` : undefined,
            transformOrigin: "top left",
            "--resume-accent": settings.accentColor,
            "--resume-padding-v": `${resumePointsToCssPixels(printLayout.paddingVertical)}px`,
            "--resume-padding-h": `${resumePointsToCssPixels(printLayout.paddingHorizontal)}px`,
            "--resume-body-size": `${resumePointsToCssPixels(printLayout.bodyFontSize)}px`,
            "--resume-line-height": printLayout.lineHeight,
            "--resume-section-gap": `${resumePointsToCssPixels(printLayout.sectionGap)}px`,
            "--resume-entry-gap": `${resumePointsToCssPixels(printLayout.entryGap)}px`,
            "--resume-name-size": `${resumePointsToCssPixels(printLayout.bodyFontSize + (modern ? 10 : 8))}px`,
            "--resume-headline-size": `${resumePointsToCssPixels(printLayout.bodyFontSize + 1)}px`,
            "--resume-contact-size": `${resumePointsToCssPixels(Math.max(8.2, printLayout.bodyFontSize - 1))}px`,
            "--resume-section-size": `${resumePointsToCssPixels(printLayout.bodyFontSize + 0.5)}px`,
          } as CSSProperties}
          aria-label={`${model.name} resume preview using the ${settings.templateId} template`}
        >
          <header className="resume-template-header">
            <h1>{model.name}</h1>
            {model.headline && <p className="resume-template-headline">{model.headline}</p>}
            {model.contact.length > 0 && <p className="resume-template-contact">{model.contact.join(" | ")}</p>}
          </header>
          {model.sections.map((section) => (
            <section key={section.id} className="resume-template-section" data-section-type={section.type}>
              <h2>{section.heading}</h2>
              <div className="resume-template-section-content">
                {section.entries.map((entry) => <TemplateEntry key={entry.id} entry={entry} />)}
              </div>
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}

function TemplateEntry({ entry }: { entry: ResumeTemplateEntry }) {
  return (
    <div className="resume-template-entry">
      {(entry.primary || entry.secondary || entry.meta) && (
        <div className="resume-template-entry-heading">
          <div className="resume-template-entry-title">
            {entry.primary && <strong>{entry.primary}</strong>}
            {entry.secondary && <span>{entry.secondary}</span>}
          </div>
          {entry.meta && <span className="resume-template-entry-meta">{entry.meta}</span>}
        </div>
      )}
      {entry.detail && <p className="resume-template-entry-detail">{entry.detail}</p>}
      {entry.tags.length > 0 && <p className="resume-template-entry-tags"><strong>Technologies:</strong> {entry.tags.join(", ")}</p>}
      {entry.links.length > 0 && <p className="resume-template-entry-links">{entry.links.map((link, index) => <span key={`${entry.id}-link-${index}`}>{index > 0 ? " | " : ""}<a href={link} target="_blank" rel="noreferrer">{link}</a></span>)}</p>}
      {entry.bullets.length > 0 && <ul>{entry.bullets.map((bullet, index) => <li key={`${entry.id}-${index}`}>{bullet}</li>)}</ul>}
    </div>
  );
}
