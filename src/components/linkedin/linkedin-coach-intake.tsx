"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, BriefcaseBusiness, Check, Link2, ListChecks } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/form";
import {
  LinkedInCoachTurn,
  LinkedInMemberTurn,
} from "@/components/linkedin/linkedin-coach-conversation";
import { getCareerRoleProfile } from "@/lib/career-roles";
import { cn } from "@/lib/cn";

type IntakeStep = 0 | 1 | 2;

const intakeSteps = [
  { label: "Profile link", icon: Link2 },
  { label: "Job goal", icon: BriefcaseBusiness },
  { label: "Skills", icon: ListChecks },
] as const;

export function LinkedInCoachIntake({
  profileUrl,
  targetPosition,
  competencies,
  initialProfileUrl,
  targetPositionSuggestions = [],
  competencySuggestions = [],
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
  targetPositionSuggestions?: string[];
  competencySuggestions?: string[];
  disabled?: boolean;
  onProfileUrlChange: (value: string) => void;
  onTargetPositionChange: (value: string) => void;
  onCompetenciesChange: (value: string) => void;
  onComplete: () => void;
}) {
  const [step, setStep] = useState<IntakeStep>(0);
  const activeInputRef = useRef<HTMLInputElement>(null);
  const previousStepRef = useRef<IntakeStep>(step);
  const profileUrlValid = isLinkedInProfileUrl(profileUrl);
  const targetValid = targetPosition.trim().length >= 2;
  const competencyList = parseCompetencies(competencies);
  const roleCompetencySuggestions = getCareerRoleProfile(targetPosition)?.skills
    .map((skill) => skill.name) ?? [];
  const visibleCompetencySuggestions = uniqueSuggestions([
    ...competencySuggestions,
    ...roleCompetencySuggestions,
  ], 12);
  const competenciesValid = competencyList.length >= 1
    && competencyList.length <= 12
    && competencyList.every((item) => item.length <= 60);
  const canContinue = step === 0
    ? profileUrlValid
    : step === 1
      ? targetValid
      : competenciesValid;

  useEffect(() => {
    if (previousStepRef.current !== step) {
      activeInputRef.current?.focus();
      previousStepRef.current = step;
    }
  }, [step]);

  function continueFromCurrentStep() {
    if (step === 0 && profileUrlValid) setStep(1);
    else if (step === 1 && targetValid) setStep(2);
    else if (step === 2 && competenciesValid) onComplete();
  }

  function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    continueFromCurrentStep();
  }

  function toggleCompetency(value: string) {
    const selected = parseCompetencies(competencies);
    const selectedIndex = selected.findIndex((item) => item.toLowerCase() === value.toLowerCase());
    const next = selectedIndex >= 0
      ? selected.filter((_, index) => index !== selectedIndex)
      : [...selected, value].slice(0, 12);
    onCompetenciesChange(next.join(", "));
  }

  return (
    <Card
      as="section"
      data-testid="linkedin-coach-intake"
      className="grid overflow-hidden lg:grid-cols-[16rem_minmax(0,1fr)]"
      aria-labelledby="linkedin-coach-intake-heading"
    >
      <aside className="border-b border-ui bg-surface-raised p-5 lg:border-b-0 lg:border-r">
        <p className="text-xs font-medium text-brand-light">About 2 minutes</p>
        <h2 id="linkedin-coach-intake-heading" className="mt-2 text-base font-semibold text-foreground">
          Set up your profile review
        </h2>
        <p className="mt-2 text-xs leading-5 text-muted">
          Answer three simple questions. We will then show you the easiest way to check your current profile.
        </p>
        <ol className="mt-5 flex gap-2 overflow-x-auto lg:block lg:space-y-1" aria-label="LinkedIn coach questions">
          {intakeSteps.map((item, index) => {
            const active = step === index;
            const complete = index < step;
            const StepIcon = item.icon;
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
                    {complete ? <Check className="h-3.5 w-3.5" /> : <StepIcon className="h-3.5 w-3.5" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{item.label}</span>
                    <span className="mt-0.5 block text-[11px] text-subtle">
                      {complete ? "Answered" : active ? "Current question" : "Up next"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-5 hidden text-xs leading-5 text-subtle lg:block">
          Your link tells us which profile belongs to you. LinkedIn does not include the profile text with the link.
        </p>
      </aside>

      <div className="min-w-0 p-5 sm:p-7">
        <div className="flex items-center justify-between gap-4 border-b border-ui pb-4">
          <div>
            <p className="text-xs font-medium text-brand-light">Guided setup</p>
            <p className="mt-1 text-sm font-semibold text-foreground">Question {step + 1} of {intakeSteps.length}</p>
          </div>
          <div
            className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-raised sm:w-40"
            role="progressbar"
            aria-label="LinkedIn coach setup progress"
            aria-valuemin={1}
            aria-valuemax={intakeSteps.length}
            aria-valuenow={step + 1}
          >
            <span
              className="block h-full origin-left rounded-full bg-brand transition-transform duration-200 motion-reduce:transition-none"
              style={{ transform: `scaleX(${(step + 1) / intakeSteps.length})` }}
            />
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <LinkedInCoachTurn>
            <p className="text-sm font-semibold text-foreground">Let&apos;s make the suggestions useful for you.</p>
            <p className="mt-1 text-sm leading-6 text-muted">
              Add your profile link, the kind of job you want, and the skills you want recruiters to notice.
            </p>
          </LinkedInCoachTurn>

          <LinkedInCoachTurn live={step === 0}>
            <p data-testid={step === 0 ? "linkedin-coach-active-question" : undefined} className="text-sm font-semibold text-foreground">
              Paste your LinkedIn profile link
            </p>
            <p className="mt-1 text-sm leading-6 text-muted">
              It usually looks like linkedin.com/in/your-name. We use it to keep your review attached to the right profile.
            </p>
          </LinkedInCoachTurn>
          {step > 0 && (
            <LinkedInMemberTurn label="Profile URL supplied">{profileUrl}</LinkedInMemberTurn>
          )}

          {step > 0 && (
            <LinkedInCoachTurn live={step === 1}>
              <p data-testid={step === 1 ? "linkedin-coach-active-question" : undefined} className="text-sm font-semibold text-foreground">
                What kind of job do you want?
              </p>
              <p className="mt-1 text-sm leading-6 text-muted">
                Choose a suggestion or type a job title. This helps us make the wording relevant; it does not claim you already have that job.
              </p>
            </LinkedInCoachTurn>
          )}
          {step > 1 && (
            <LinkedInMemberTurn label="Target selected">{targetPosition.trim()}</LinkedInMemberTurn>
          )}

          {step > 1 && (
            <LinkedInCoachTurn live>
              <p data-testid="linkedin-coach-active-question" className="text-sm font-semibold text-foreground">
                Which skills should recruiters notice first?
              </p>
              <p className="mt-1 text-sm leading-6 text-muted">
                Pick a few suggestions or type your own. We will check whether your profile communicates them clearly without pretending they are proven.
              </p>
            </LinkedInCoachTurn>
          )}
        </div>

        <form onSubmit={submitAnswer} className="mt-5 border-l-2 border-brand/35 pl-4 sm:ml-11">
          <div className="max-w-2xl rounded-lg border border-brand/25 bg-brand/8 p-4">
            {step === 0 && (
              <>
                <Label htmlFor="linkedin-profile-url">LinkedIn profile link</Label>
                <Input
                  ref={activeInputRef}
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
                      ? "Found in your saved Resume. Confirm that this is still your profile."
                      : "We save the link now. We will ask for profile content only when it is needed."}
                </p>
              </>
            )}
            {step === 1 && (
              <>
                <Label htmlFor="linkedin-target-position">Job you want</Label>
                <Input
                  ref={activeInputRef}
                  id="linkedin-target-position"
                  value={targetPosition}
                  onChange={(event) => onTargetPositionChange(event.target.value)}
                  disabled={disabled}
                  maxLength={120}
                  placeholder="Full-Stack Developer"
                  autoComplete="off"
                />
                <p className="mt-1.5 text-xs leading-5 text-subtle">Example: Full-Stack Developer or Frontend Engineer.</p>
                {targetPositionSuggestions.length > 0 && (
                  <SuggestionGroup label="Suggested jobs for you">
                    {targetPositionSuggestions.map((suggestion) => {
                      const selected = targetPosition.trim().toLowerCase() === suggestion.toLowerCase();
                      return (
                        <button
                          key={suggestion}
                          type="button"
                          aria-pressed={selected}
                          disabled={disabled}
                          onClick={() => onTargetPositionChange(suggestion)}
                          className={suggestionStyles(selected)}
                        >
                          {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          {suggestion}
                        </button>
                      );
                    })}
                  </SuggestionGroup>
                )}
              </>
            )}
            {step === 2 && (
              <>
                <Label htmlFor="linkedin-target-competencies">Skills to highlight</Label>
                <Input
                  ref={activeInputRef}
                  id="linkedin-target-competencies"
                  value={competencies}
                  onChange={(event) => onCompetenciesChange(event.target.value)}
                  disabled={disabled}
                  maxLength={1_000}
                  placeholder="React, TypeScript, Next.js"
                  autoComplete="off"
                  aria-invalid={competencies.length > 0 && !competenciesValid}
                />
                <p className={cn("mt-1.5 text-xs leading-5", competencies.length > 0 && !competenciesValid ? "text-danger-light" : "text-subtle")}>
                  {competencies.length > 0 && !competenciesValid
                    ? "Add 1-12 comma-separated skills, each 60 characters or fewer."
                    : "Separate skills with commas. You can change these later."}
                </p>
                {visibleCompetencySuggestions.length > 0 && (
                  <>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-ui py-3">
                      <p className="text-xs leading-5 text-muted">Not sure which skills to choose?</p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={disabled}
                        onClick={() => onCompetenciesChange(visibleCompetencySuggestions.slice(0, 4).join(", "))}
                      >
                        Use recommended skills
                      </Button>
                    </div>
                    <SuggestionGroup label={`Suggested skills${targetPosition.trim() ? ` for ${targetPosition.trim()}` : ""}`}>
                      {visibleCompetencySuggestions.map((suggestion) => {
                        const selected = competencyList.some((item) => item.toLowerCase() === suggestion.toLowerCase());
                        return (
                          <button
                            key={suggestion}
                            type="button"
                            aria-pressed={selected}
                            disabled={disabled}
                            onClick={() => toggleCompetency(suggestion)}
                            className={suggestionStyles(selected)}
                          >
                            {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            {suggestion}
                          </button>
                        );
                      })}
                    </SuggestionGroup>
                  </>
                )}
              </>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={disabled || !canContinue}>
              {step === 2 ? "Continue to profile check" : "Continue"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {step > 0 && (
              <Button type="button" variant="ghost" disabled={disabled} onClick={() => setStep((step - 1) as IntakeStep)}>
                Back
              </Button>
            )}
            <p className="text-xs leading-5 text-subtle">
              You can change these answers later.
            </p>
          </div>
        </form>
      </div>
    </Card>
  );
}

function SuggestionGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

function suggestionStyles(selected: boolean): string {
  return cn(
    "inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 py-1.5 text-left text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand/55 disabled:cursor-not-allowed disabled:opacity-50",
    selected
      ? "border-brand/55 bg-brand/12 text-brand-light"
      : "border-ui bg-surface text-muted hover:border-brand/40 hover:bg-surface-hover hover:text-foreground",
  );
}

function uniqueSuggestions(values: string[], limit: number): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const normalized = value.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  }).slice(0, limit);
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
