# Differentiating Features

**Status:** Proposal for decision
**Owner:** Product
**Question it answers:** Every student can generate a resume with a chat model for free. What can TalentLaunch do that they cannot?
**Method:** Three independent proposal passes over this codebase, then an adversarial review that killed 7 of 12 candidates. Claims below were re-verified against the repository.

## 1. The asset is already written down

`docs/PRODUCT_PRINCIPLES.md` names four constraints a chat tab structurally cannot honour:

| Principle | Why a chat model cannot satisfy it |
| --- | --- |
| Evidence Before Claims | It has no evidence pipeline and no incentive to say "you cannot back this up" |
| AI Proposes, Humans Decide | It rewrites your history in place, with no record of what you authored |
| Deterministic Before Generative | It generates where this product verifies |
| One Career Truth | It has no yesterday; every session starts from nothing |

A free chat tab produces a better paragraph. It cannot produce a record that says *this claim is proven, that one is only asserted, and here is who confirmed it on which date*. Every feature below widens that specific gap. None of them is a new generator, a new editor, or a new score — the product already has more surfaces than it has memory.

## 2. What not to build

The review killed seven candidates. Three reasons recur, and they are worth keeping as filters.

**The institutional surface is scaffolding, not product.** `dashboard/organization` and `dashboard/sharing` are both 7-line redirects, and `components/enterprise/enterprise-workspace.tsx` is referenced by no page. Four placement-cell features were ranking value on top of a product that has no users. The honest next step there is deciding whether to build that surface at all, not adding a feature to it.

**Correct is not the same as hard.** A drive eligibility gate over CGPA cutoffs, backlog rules and branch codes is a twenty-line boolean. Any clone writes it in an afternoon. Being honest about eligibility is good product; it is not a moat.

**One premise was simply false.** A proposal to persist the evidence graph was killed because it is already persisted — `profile-sync.ts` writes the whole graph into `unified_career_profile_versions.profile_json`, and the repository already selects it with `version_number` and `source_fingerprint`. The dated history exists today and nothing reads it.

## 3. The four worth building

### 3.1 Live Role Demand Index — build first

**Objective.** Compare a student against what companies actually asked for this season, instead of against ten skills someone typed once.

**Why it cannot be copied.** The corpus is private and already mandatory: `applications.jd_text` is `text not null`, so every application in the product carries its full job description. A general model can describe what a backend job description usually says. It cannot say what campus recruiters asked for this quarter, because that text exists only here.

**Why it is urgent anyway.** This fixes a live honesty problem rather than adding a surface. `peer-benchmark.ts` benchmarks every student against one of three hand-written arrays of ten skills — `web_dev`, `dsa`, `ai_ml`. A student doing VLSI or accounting is measured against a guess presented as a standard. That is the quiet form of what Principle 2 forbids.

**First step.** Nightly extraction into one counts table, reusing the shipped skill taxonomy and `textHasSkill` so no new language processing enters the codebase, with job descriptions deduplicated by text hash so one drive pasted by forty students counts once. Ships nothing visible and starts accumulating immediately. Step two makes the benchmark read it where the sample is large enough, state which baseline it used, and publish the sample size.

**Kill it if** measured top skills differ from the hand-written list by fewer than two entries after a quarter. Then the guess was right, and only the honesty label is worth keeping.

### 3.2 Claim Transition Timeline and Staleness — smallest diff in the set

**Objective.** Show what a student actually proved and when: the dated moment a claim moved from unsupported to verified, and the claims whose only proof has gone stale.

**Why it cannot be copied.** A chat session has no yesterday. It cannot know a Docker claim was unsupported in January, became verified in March when a specific repository appeared, and decayed when that repository went untouched for a year.

**First step.** A pure diff over two profile versions the repository already fetches. No migration, no new query, no new table — the history is in `profile_json` today. It renders into the panel that already exists. Staleness then generalises the decay rule already shipped for LinkedIn to GitHub-backed claims, presented as stale and never as a score change.

**Kill it if** median transitions per active user stays below one after a month. Keep the staleness list, which stands alone.

### 3.3 Referee Attestation — the strongest moat, second to build

**Objective.** Let one named human confirm one specific claim.

**Why it cannot be copied.** All six existing evidence sources are things the student wrote or published themselves. This is the first signal in the product authored by someone who is not the account holder. A chat model can draft a reference letter. It cannot make a second person accountable for a sentence.

**Mechanism.** A seventh evidence source, so attestations move claim status through the logic that already exists rather than a parallel system. The referee receives a scoped, expiring, single-claim link and answers one closed question: did this person do X on artifact Y between these dates. The answer may move claim status or raise a conflict. It may never write resume prose.

**The risk is gaming, not emptiness.** It works on day one with one student and one mentor. But the student picks the referee, so a friend's free-mail address could confirm anything. Verification level has to be load-bearing in the interface, and an attestation must read as a named person's answer on a date, never as proof of fact. A "no" answer must be able to raise a conflict — an attestation system that can only help is not evidence.

**Kill it if** fewer than one in ten answers come from a domain the student does not control.

### 3.4 Submission Outcome Ledger — one step cannot wait

**Objective.** Replace projected impact estimates with measured interview rates per evidence shape.

**Why it cannot be copied.** A chat model never learns whether the resume it wrote got a callback. The signal exists only where the submitted artifact and the later pipeline events sit in one record, which they already do here.

**The deadline.** Migration `20260713120708` calls variants mutable application state, and the artifact snapshot stores scores but no claim identifiers. So the evidence shape at submission is not reconstructible afterwards. Writing it is a four-field addition to an event the product already emits, and every week it is deferred is a week of data no later sprint can backfill. This is the only item in the set with a real deadline.

**The honest caveat.** A measured rate needs a placement season of terminal outcomes, and students log offers more readily than rejections. Logging coverage has to be published beside every rate, or the number is unusable.

**Kill it if** fewer than a third of applications that leave the applied stage ever receive a terminal event. Keep the single-user history view, which is honest at seven applications.

A fifth candidate survived: a **Bullet Collision Detector**, telling a student their bullet is near-identical to many others' and whether they are among the few with an artifact behind it. A generator is structurally blind to this and is rewarded for producing the very sentence that causes the collision. It needs a cross-user aggregation consent flag that does not exist yet, which it shares with 3.4.

## 4. Recommended order

1. **Demand Index steps 1 and 2**, plus **Outcome Ledger step 1** in the same sprint. The first fixes a live honesty gap for low effort. The second is four fields against an unrecoverable deadline.
2. **Transition Timeline.** Smallest diff in the set, no migration, uses data already fetched.
3. **Referee Attestation**, once the gaming design is settled before any code.
4. **Outcome Ledger** aggregation, and the collision detector, after the consent flag exists.

## 5. Caveat on this analysis

The proposal passes read `C:/Project/talentlaunch-app`, which currently sits on `feat/linkedin-evidence-coach` with uncommitted changes, not on `master`. Architecture observations hold, but anything quoting `plans.ts` entitlements is stale — the tier feature lists were corrected on master in #48.
