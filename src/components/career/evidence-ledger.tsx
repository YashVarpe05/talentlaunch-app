import { BadgeCheck, CircleAlert, CircleHelp, ShieldCheck } from "lucide-react";
import type { CareerEvidenceClaim, CareerEvidenceGraph, EvidenceClaimStatus } from "@/lib/career-evidence";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";

// The evidence graph has always been computed and never shown. Every competitor
// can display a score; almost none can say which of a candidate's claims are
// actually provable and from what. That distinction is the product, so it
// belongs at the top of the page rather than inside a suggestion panel.
//
// The counts are read straight from CareerEvidenceGraph. Nothing is recomputed
// here, so this view cannot disagree with the analysis that produced it.

const STATUS_ORDER: EvidenceClaimStatus[] = ["verified", "supported", "needs_evidence", "conflict"];

const STATUS_COPY: Record<EvidenceClaimStatus, { label: string; meaning: string; tone: string; Icon: typeof BadgeCheck }> = {
  verified: {
    label: "Verified",
    meaning: "Two or more inspectable sources agree.",
    tone: "text-success-light",
    Icon: BadgeCheck,
  },
  supported: {
    label: "Supported",
    meaning: "One inspectable source backs this up.",
    tone: "text-brand-light",
    Icon: ShieldCheck,
  },
  needs_evidence: {
    label: "Needs evidence",
    meaning: "Claimed on your Resume, but nothing independent proves it yet.",
    tone: "text-warning-light",
    Icon: CircleHelp,
  },
  conflict: {
    label: "Conflict",
    meaning: "Your sources disagree with each other. Resolve before applying.",
    tone: "text-danger-light",
    Icon: CircleAlert,
  },
};

const KIND_LABEL: Record<CareerEvidenceClaim["kind"], string> = {
  skill: "Skills",
  experience: "Experience",
  project: "Projects",
};

function countByStatus(claims: readonly CareerEvidenceClaim[], status: EvidenceClaimStatus): number {
  return claims.filter((claim) => claim.status === status).length;
}

export function EvidenceLedger({ graph, className }: { graph: CareerEvidenceGraph; className?: string }) {
  const { claims, summary } = graph;
  if (!claims.length) return null;

  // "Provable" is deliberately verified + supported only. A claim with no
  // inspectable source is not provable no matter how confidently it is written,
  // which is the whole point of showing this.
  const provable = summary.verifiedClaims + summary.supportedClaims;
  const unproven = claims.filter((claim) => claim.status === "needs_evidence" || claim.status === "conflict");
  const kinds = (Object.keys(KIND_LABEL) as CareerEvidenceClaim["kind"][])
    .map((kind) => ({ kind, items: claims.filter((claim) => claim.kind === kind) }))
    .filter((group) => group.items.length > 0);

  return (
    <Card as="section" className={cn("overflow-hidden", className)} aria-labelledby="evidence-ledger-heading">
      <div className="border-b border-ui px-5 py-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">Evidence ledger</p>
        <h2 id="evidence-ledger-heading" className="mt-1 text-lg font-semibold text-foreground">
          <span className="tabular-nums">{provable}</span> of{" "}
          <span className="tabular-nums">{summary.totalClaims}</span> claims on your profile are provable
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          A recruiter can check anything here against a repository, a project record, or an analyzed portfolio.
          The rest is your word — which is not nothing, but it is not proof.
        </p>
      </div>

      <ul className="grid gap-px bg-ui sm:grid-cols-2 lg:grid-cols-4">
        {STATUS_ORDER.map((status) => {
          const { label, meaning, tone, Icon } = STATUS_COPY[status];
          const count = countByStatus(claims, status);
          return (
            <li key={status} className="bg-surface px-5 py-4">
              <div className="flex items-center gap-2">
                <Icon className={cn("h-4 w-4 shrink-0", count > 0 ? tone : "text-subtle")} aria-hidden="true" />
                <span className={cn("text-2xl font-semibold tabular-nums", count > 0 ? "text-foreground" : "text-subtle")}>
                  {count}
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-foreground">{label}</p>
              <p className="mt-0.5 text-[11px] leading-4 text-subtle">{meaning}</p>
            </li>
          );
        })}
      </ul>

      <div className="grid gap-px border-t border-ui bg-ui sm:grid-cols-3">
        {kinds.map(({ kind, items }) => {
          const kindProvable = countByStatus(items, "verified") + countByStatus(items, "supported");
          return (
            <div key={kind} className="bg-surface px-5 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">{KIND_LABEL[kind]}</p>
              <p className="mt-1 text-sm text-foreground">
                <span className="font-semibold tabular-nums">{kindProvable}</span>
                <span className="text-muted"> of </span>
                <span className="tabular-nums">{items.length}</span>
                <span className="text-muted"> provable</span>
              </p>
              <div className="mt-2 h-1 overflow-hidden rounded bg-control">
                <span
                  className="block h-full w-full origin-left rounded bg-brand transition-transform duration-300 motion-reduce:transition-none"
                  style={{ transform: `scaleX(${items.length ? kindProvable / items.length : 0})` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {unproven.length > 0 && (
        <div className="border-t border-ui px-5 py-4">
          <p className="text-xs font-semibold text-foreground">What would make the rest provable</p>
          <ul className="mt-2 space-y-2.5">
            {/* Bounded: this is a summary, and the full list lives in the detail
                views. A wall of every unproven claim reads as a scolding. */}
            {unproven.slice(0, 5).map((claim) => {
              const { tone, Icon } = STATUS_COPY[claim.status];
              return (
                <li key={claim.id} className="flex items-start gap-2.5">
                  <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", tone)} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-foreground" title={claim.claim}>{claim.claim}</p>
                    <p className="mt-0.5 text-[11px] leading-4 text-muted">
                      {claim.nextAction ?? claim.explanation}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
          {unproven.length > 5 && (
            <p className="mt-2.5 text-[11px] text-subtle">
              {unproven.length - 5} more not shown.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
