"use client";

import {
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Trash2,
} from "lucide-react";
import { FormField, Input } from "@/components/ui/form";
import { parseStructuredDateRange } from "@/lib/resume-structured-editor";
import type { CanonicalDateRange } from "@/lib/resume-foundation";

export type EntryEditorProps = {
  expandedEntryId: string | null;
  focusEntryId: string | null;
  onExpand: (entryId: string | null, focus?: boolean) => void;
  onFocusHandled: () => void;
};

export function entryCountLabel(count: number, noun = "entry"): string {
  const plural = noun === "entry" ? "entries" : `${noun}s`;
  return `${count} ${count === 1 ? noun : plural}`;
}

export function Field({
  label,
  error,
  help,
  children,
}: {
  label: ReactNode;
  error?: ReactNode;
  help?: ReactNode;
  children: ReactNode;
}) {
  return <FormField label={label} error={error} help={help}>{children}</FormField>;
}

export function EntryShell({
  id,
  title,
  subtitle,
  expanded,
  index,
  count,
  focusFirstField,
  onFocusHandled,
  onToggle,
  onMove,
  onDuplicate,
  onRemove,
  children,
}: {
  id: string;
  title: string;
  subtitle: string;
  expanded: boolean;
  index: number;
  count: number;
  focusFirstField: boolean;
  onFocusHandled: () => void;
  onToggle: () => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const bodyId = `structured-entry-${id}`;
  const titleId = `${bodyId}-title`;

  useEffect(() => {
    if (!expanded || !focusFirstField) return;
    const frame = window.requestAnimationFrame(() => {
      bodyRef.current?.querySelector<HTMLElement>("input, textarea, select, button")?.focus();
      onFocusHandled();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [expanded, focusFirstField, onFocusHandled]);

  return (
    <article
      className="structured-entry"
      data-entry-id={id}
      data-expanded={expanded}
      aria-labelledby={titleId}
    >
      <header className="structured-entry-header">
        <button
          type="button"
          className="structured-entry-summary"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={bodyId}
        >
          {expanded
            ? <ChevronDown aria-hidden="true" />
            : <ChevronRight aria-hidden="true" />}
          <span>
            <strong id={titleId}>{title}</strong>
            <small>{subtitle}</small>
          </span>
        </button>
        <div
          className="structured-entry-actions"
          role="group"
          aria-label={`Actions for ${title}`}
        >
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label={`Move ${title} up`}
            title="Move up"
          >
            <ArrowUp aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === count - 1}
            aria-label={`Move ${title} down`}
            title="Move down"
          >
            <ArrowDown aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            aria-label={`Duplicate ${title}`}
            title="Duplicate"
          >
            <Copy aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="structured-entry-remove"
            aria-label={`Remove ${title}`}
            title="Remove"
          >
            <Trash2 aria-hidden="true" />
          </button>
        </div>
      </header>
      <div
        ref={bodyRef}
        id={bodyId}
        className="structured-entry-body"
        hidden={!expanded}
      >
        {children}
      </div>
    </article>
  );
}

export function DateFields({
  value,
  onChange,
  currentLabel = "Current position",
}: {
  value: CanonicalDateRange | null;
  onChange: (value: CanonicalDateRange | null) => void;
  currentLabel?: string;
}) {
  const start = value?.start?.value ?? "";
  const end = value?.end?.value ?? "";
  const validDate = (date: string) => !date || /^(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2]))?$/.test(date);
  const startError = validDate(start) ? null : "Use YYYY or YYYY-MM.";
  const endError = validDate(end) ? null : "Use YYYY or YYYY-MM.";
  const rangeError = !startError && !endError && start && end && !value?.isCurrent && end < start
    ? "End date must not precede start date."
    : null;
  return (
    <div className="structured-date-fields">
      <Field label="Start" error={startError}>
        <Input
          aria-invalid={Boolean(startError)}
          placeholder="YYYY or YYYY-MM"
          value={start}
          onChange={(event) => onChange(parseStructuredDateRange(
            event.target.value,
            end,
            Boolean(value?.isCurrent),
          ))}
        />
      </Field>
      <Field label="End" error={endError ?? rangeError}>
        <Input
          aria-invalid={Boolean(endError ?? rangeError)}
          disabled={value?.isCurrent}
          placeholder="YYYY or YYYY-MM"
          value={end}
          onChange={(event) => onChange(parseStructuredDateRange(
            start,
            event.target.value,
            Boolean(value?.isCurrent),
          ))}
        />
      </Field>
      <label className="structured-current-role">
        <input
          type="checkbox"
          checked={Boolean(value?.isCurrent)}
          onChange={(event) => onChange(parseStructuredDateRange(
            start,
            end,
            event.target.checked,
          ))}
        />
        {currentLabel}
      </label>
    </div>
  );
}

export function OptionalFields({ children }: { children: ReactNode }) {
  return (
    <details className="structured-optional-fields">
      <summary>Additional details</summary>
      <div>{children}</div>
    </details>
  );
}
