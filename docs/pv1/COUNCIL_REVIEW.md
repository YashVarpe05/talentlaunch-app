# PV-1 Product Council Review Kit

**Use with:** `docs/PRODUCT_INSIGHTS.md`  
**Authority:** Council records decisions; this blank template authorizes nothing

## 1. Evidence Packet Checklist

- [ ] Round scope, participant count, segments, and known confounds are stated.
- [ ] Completion, assistance, timing, score distributions, and abandonment are calculated.
- [ ] Every candidate pattern links to participant IDs and source timestamps.
- [ ] Quotes and artifacts are redacted and covered by consent.
- [ ] Alternative explanations and disconfirming evidence are included.
- [ ] Severity and evidence confidence are assessed separately.
- [ ] One-off preferences are retained as observations, not promoted as insights.
- [ ] Operational exceptions are separated from product-evolution proposals.
- [ ] Expert findings are distinguished from participant behavior.
- [ ] Raw recordings and identity maps are not attached to the general Council packet.
- [ ] The reviewed packet has a stable version and manifest; amendments do not overwrite evidence.

## 2. Round Review Template

```text
PV-1 Round:
Evidence snapshot ID:
Evidence manifest location:
Evidence frozen at:
Review date:
Council attendees and roles:
Evidence owner:

Participants scheduled:
Participants completed:
Independent completion:
Completion with help:
Abandoned:

Median Time to First Value:
Median Time to First Improvement:
Median Time to Application Ready:
Trust distribution:
Recommendation-clarity distribution:
Professional-feel distribution:
Functional-confidence distribution:

Top repeated observations:
Blockers and operational incidents:
Expert findings:
Segment differences:
Known confounds:

Candidate PI records reviewed:
Decisions accepted:
Decisions rejected:
Decisions deferred:
Additional evidence required:
Round 2 validation plan:
Launch Gate A status:
```

## 3. Candidate PI Worksheet

This is a staging worksheet, not an actual Product Insight. Create the canonical record in
`docs/PRODUCT_INSIGHTS.md` only after Council accepts that the evidence supports an insight.

```text
Candidate ID: CPI-R1-01
Title:

Mission and journey step:
Participant IDs:
Users affected: 0 / 0
Severity: Blocker / High / Medium / Low
Evidence confidence: Low / Medium / High

Observed behavior:
Source timestamps:
Short redacted quotes:
Quantitative signal:
Segment or context:
Alternative explanation:
Disconfirming evidence:

Root-cause hypothesis:
Affected Product Principle:
Affected KPI:
Smallest proposed response:
Expected outcome:
Trade-offs and risks:
Revalidation method:

Council decision: Observe / Fix / Experiment / Reject / Defer
Decision rationale:
Decision owner:
Decision date:
Engineering or Design Lab authorization: none / bounded scope
```

Do not assign a `PI-*` ID merely because a worksheet exists. Use the next sequential `PI-*` ID only
when the evidence is entered into the canonical Product Insights Log.

## 4. Decision Review Questions

1. What did participants do, independent of what they said they preferred?
2. Is the pattern repeated across independent sessions or supported by a safety exception?
3. What is the most plausible root cause, and what evidence could disprove it?
4. Which Product Principle and KPI are affected?
5. Is the smallest response observation, an operational fix, a bounded experiment, or no action?
6. Would the response alter the Alpha baseline, and is that authorization explicit?
7. How will a new participant demonstrate that the problem is resolved?
8. What should remain frozen even if the response is approved?

## 5. Decision Record

Keep the decision inside the accepted insight record rather than creating a second Decision Register.

```text
Related PI:
Decision: Observe / Fix / Experiment / Reject / Defer
Rationale:
Evidence reviewed:
Product Principle:
KPI:
Authorized scope:
Explicit exclusions:
Owner:
Target validation round:
Decision date:
Result after revalidation:
```

## 6. Meeting Agenda

1. Confirm consent, privacy, and evidence-packet integrity.
2. Review mission outcomes and operational incidents.
3. Review patterns before proposed solutions.
4. Challenge root-cause hypotheses and inspect disconfirming evidence.
5. Decide each candidate PI record.
6. Record bounded authorization and explicit exclusions.
7. Confirm Round 2 or follow-up expert validation.
8. Update Launch Gate status.

The meeting ends without engineering authorization unless an accepted record names the evidence,
principle, KPI, bounded scope, owner, and revalidation method.
