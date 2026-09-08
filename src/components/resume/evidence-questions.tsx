"use client";

import { useState } from "react";
import { CircleHelp, Send } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
// Type-only, so nothing from the server chain survives into the client bundle.
// A value import here reaches resume-intelligence and node:crypto, and the
// production build fails — which the unit suite cannot catch, because it never
// runs next build.
import type { EvidenceQuestion } from "@/lib/resume-checker";

// Impact and Evidence is the heaviest scoring category and the one most resumes
// lose most points to. Not because the analysis is weak — because the numbers
// are not in the document. No model can recover a metric nobody wrote down, so
// the only honest way to get one is to ask the person who has it.
//
// Answers are captured, not applied. Turning an answer into a rewritten bullet
// runs through the improve endpoint, where the response is checked against what
// the candidate actually said before anything reaches their resume.

export type EvidenceAnswer = { bulletId: string; question: string; answer: string };

export function EvidenceQuestions({
  questions,
  onAnswer,
  className,
}: {
  questions: readonly EvidenceQuestion[];
  onAnswer?: (answer: EvidenceAnswer) => void;
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState("");
  const [captured, setCaptured] = useState<EvidenceAnswer[]>([]);

  const question = questions[index];

  if (!questions.length) return null;

  const advance = (answer: string) => {
    if (question && answer.trim()) {
      const entry = { bulletId: question.bulletId, question: question.question, answer: answer.trim() };
      setCaptured((prior) => [...prior, entry]);
      onAnswer?.(entry);
    }
    setDraft("");
    setIndex((prior) => prior + 1);
  };

  if (!question) {
    return (
      <Card as="section" className={className}>
        <div className="px-5 py-4">
          <p className="text-sm font-semibold text-foreground">
            {captured.length > 0
              ? `Thanks — ${captured.length} answer${captured.length === 1 ? "" : "s"} captured.`
              : "No questions this time."}
          </p>
          <p className="mt-1 text-sm leading-6 text-muted">
            {captured.length > 0
              ? "These go into your next rewrite as your own words. Nothing is added to your resume until you approve it."
              : "Every bullet we could check already carries a measurable outcome."}
          </p>
        </div>
      </Card>
    );
  }

  return (
    <Card as="section" className={className} aria-labelledby="evidence-questions-heading">
      <div className="border-b border-ui px-5 py-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">
          Question {index + 1} of {questions.length}
        </p>
        <h2 id="evidence-questions-heading" className="mt-1 text-base font-semibold text-foreground">
          The fastest way to raise your score is a number only you have
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted">{question.reason}</p>
      </div>

      <div className="px-5 py-4">
        <div className="flex items-start gap-2.5">
          <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" aria-hidden="true" />
          <p className="text-sm leading-6 text-foreground">{question.question}</p>
        </div>

        <ul className="mt-3 flex flex-wrap gap-1.5">
          {question.examples.map((example) => (
            <li
              key={example}
              className="rounded-full border border-ui bg-surface-raised px-2.5 py-1 text-[11px] text-muted"
            >
              {example}
            </li>
          ))}
        </ul>

        <label htmlFor="evidence-answer" className="mt-4 block text-xs font-medium text-foreground">
          Your answer
        </label>
        <textarea
          id="evidence-answer"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={2}
          placeholder="e.g. it went from 1200ms to 400ms"
          className="mt-1.5 w-full rounded-md border border-ui bg-surface-raised px-3 py-2 text-sm text-foreground outline-none placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-brand/65"
        />

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button onClick={() => advance(draft)} disabled={!draft.trim()}>
            <Send className="h-4 w-4" aria-hidden="true" />
            Save answer
          </Button>
          {/* Always present, and never penalised. A candidate who does not know
              the number must have an exit that is not a guess — that exit is the
              difference between eliciting evidence and manufacturing it. */}
          <Button variant="ghost" onClick={() => advance("")}>
            I don&apos;t know this one
          </Button>
        </div>

        <p className="mt-3 text-[11px] leading-4 text-subtle">{question.escapeHatch}</p>
      </div>
    </Card>
  );
}
