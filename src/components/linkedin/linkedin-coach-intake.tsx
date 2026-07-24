"use client";

import { useState } from "react";
import { ArrowRight, Check, Link2, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/form";
import { cn } from "@/lib/cn";

type IntakeStep = 0 | 1 | 2;

export function LinkedInCoachIntake({
  profileUrl,
  targetPosition,
  competencies,
  initialProfileUrl,
  disabled,
  onProfileUrlChange,
  onTargetPositionChange,
  onCompetenciesChange,
  onComplete,
}: {
  profileUrl: string;
  targetPosition: string;
  competencies: string;
  initialProfileUrl?: string;
  disabled?: boolean;
  onProfileUrlChange: (value: string) => void;
  onTargetPositionChange: (value: string) => void;
  onCompetenciesChange: (value: string) => void;
  onComplete: () => void;
}) {
  const [step, setStep] = useState<IntakeStep>(0);
  const profileUrlValid = isLinkedInProfileUrl(profileUrl);
  const targetValid = targetPosition.trim().length >= 2;
  const competencyList = parseCompetencies(competencies);
  const competenciesValid = competencyList.length >= 1
    && competencyList.length <= 12
    && competencyList.every((item) => item.length <= 60);
  const steps = [
    { label: "LinkedIn URL", complete: step > 0 && profileUrlValid },
    { label: "Target position", complete: step > 1 && targetValid },
    { label: "Competencies", complete: false },
  ];

  function continueFromCurrentStep() {
    if (step === 0 && profileUrlValid) setStep(1);
    else if (step === 1 && targetValid) setStep(2);
    else if (step === 2 && competenciesValid) onComplete();
  }

  return (
    <Card
      as="section"
      data-testid="linkedin-coach-intake"
      className="grid overflow-hidden lg:grid-cols-[15rem_minmax(0,1fr)]"
      aria-labelledby="linkedin-coach-intake-heading"
    >
      <aside className="border-b border-ui bg-surface-raised p-5 lg:border-b-0 lg:border-r">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-light">LinkedIn coach</p>
        <h2 id="linkedin-coach-intake-heading" className="mt-2 text-base font-semibold text-foreground">
          Build your review context
        </h2>
        <ol className="mt-5 flex gap-2 overflow-x-auto lg:block lg:space-y-1" aria-label="LinkedIn coach questions">
          {steps.map((item, index) => {
            const active = step === index;
            const complete = item.complete;
            return (
              <li key={item.label} className="min-w-48 lg:min-w-0">
                <button
                  type="button"
                  disabled={disabled || index > step}
                  aria-current={active ? "step" : undefined}
                  onClick={() => setStep(index as IntakeStep)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand/55",
                    active ? "bg-brand/10 text-foreground" : "text-muted",
                    index <= step ? "hover:bg-surface-hover" : "cursor-not-allowed opacity-55",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-medium",
                      active
                        ? "border-brand/55 bg-brand/12 text-brand-light"
                        : complete
                          ? "border-success/35 bg-success/8 text-success-light"
                          : "border-ui bg-surface text-subtle",
                    )}
                    aria-hidden="true"
                  >
                    {complete ? <Check className="h-3.5 w-3.5" /> : index + 1}
                  </span>
                  {item.label}
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-5 hidden text-xs leading-5 text-subtle lg:block">
          The URL identifies the profile. It does not grant access to private LinkedIn data or silently scrape the page.
        </p>
      </aside>

      <div className="p-5 sm:p-7">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-brand/35 bg-brand/10 text-brand-light" aria-hidden="true">
            {step === 0 ? <Link2 className="h-4 w-4" /> : <Target className="h-4 w-4" />}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-brand-light">TalentLaunch Coach</p>
            <h3 className="mt-1 text-lg font-semibold text-foreground">
              {step === 0
                ? "What is your LinkedIn profile?"
                : step === 1
                  ? "What position are you targeting?"
                  : "Which competencies should your profile emphasize?"}
            </h3>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
              {step === 0
                ? "Paste your public profile URL. We validate the address and use it to keep your review tied to the right profile."
                : step === 1
                  ? "Choose the role recruiters should understand first. This guides relevance and is never treated as a role you already hold."
                  : "Add 3–8 role-relevant competencies. TalentLaunch will recommend a competency only when your Resume, profile evidence, or GitHub supports it."}
            </p>
          </div>
        </div>

        <div className="mt-6 max-w-2xl border border-ui bg-surface-raised p-4">
          {step === 0 && (
            <>
              <Label htmlFor="linkedin-profile-url">LinkedIn profile URL</Label>
              <Input
                id="linkedin-profile-url"
                value={profileUrl}
                onChange={(event) => onProfileUrlChange(event.target.value)}
                disabled={disabled}
                placeholder="linkedin.com/in/your-name"
                autoComplete="url"
                aria-invalid={profileUrl.length > 0 && !profileUrlValid}
              />
              <p className={cn("mt-1.5 text-xs leading-5", profileUrl.length > 0 && !profileUrlValid ? "text-danger-light" : "text-subtle")}>
                {profileUrl.length > 0 && !profileUrlValid
                  ? "Use a public linkedin.com/in/... profile URL."
                  : initialProfileUrl && profileUrl === initialProfileUrl
                    ? "Detected from your Base Resume. Confirm that this is still your profile."
                    : "Only the normalized profile URL is saved at this step."}
              </p>
            </>
          )}
          {step === 1 && (
            <>
              <Label htmlFor="linkedin-target-position">Target position</Label>
              <Input
                id="linkedin-target-position"
                value={targetPosition}
                onChange={(event) => onTargetPositionChange(event.target.value)}
                disabled={disabled}
                maxLength={120}
                placeholder="Full-Stack Developer"
                autoComplete="off"
              />
              <p className="mt-1.5 text-xs leading-5 text-subtle">
                Example: Full-Stack Developer — React/Node.js or Frontend Engineer — React/Next.js.
              </p>
            </>
          )}
          {step === 2 && (
            <>
              <Label htmlFor="linkedin-target-competencies">Priority competencies</Label>
              <Input
                id="linkedin-target-competencies"
                value={competencies}
                onChange={(event) => onCompetenciesChange(event.target.value)}
                disabled={disabled}
                maxLength={1_000}
                placeholder="React/Next.js architecture, SaaS delivery, responsive UI engineering"
                autoComplete="off"
                aria-invalid={competencies.length > 0 && !competenciesValid}
              />
              <p className={cn("mt-1.5 text-xs leading-5", competencies.length > 0 && !competenciesValid ? "text-danger-light" : "text-subtle")}>
                {competencies.length > 0 && !competenciesValid
                  ? "Add 1–12 comma-separated competencies, each 60 characters or fewer."
                  : "Separate competencies with commas. Desired competencies remain context until evidence supports them."}
              </p>
            </>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="primary"
            disabled={
              disabled
              || (step === 0 && !profileUrlValid)
              || (step === 1 && !targetValid)
              || (step === 2 && !competenciesValid)
            }
            onClick={continueFromCurrentStep}
          >
            {step === 2 ? "Use these priorities" : "Continue"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          {step > 0 && (
            <Button type="button" variant="ghost" disabled={disabled} onClick={() => setStep((step - 1) as IntakeStep)}>
              Back
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function isLinkedInProfileUrl(value: string): boolean {
  const normalized = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  return /^linkedin\.com\/in\/[a-z0-9][a-z0-9_%.-]{1,99}\/?(?:[?#].*)?$/.test(normalized);
}

function parseCompetencies(value: string): string[] {
  return value
    .split(/[,\n;]+/)
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}
