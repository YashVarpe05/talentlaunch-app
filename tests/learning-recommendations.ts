import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeMicrosoftLearnCatalog } from "../src/lib/learning-catalog/microsoft-learn";
import { OFFICIAL_DOCS, SEED_LEARNING_RESOURCES } from "../src/lib/learning-catalog/seed";
import { learningSkillName, type LearningResource } from "../src/lib/learning-catalog/types";
import {
  buildYouTubeSearchUrl,
  normalizeYouTubeVideos,
  parseIsoDurationMinutes,
  planYouTubeSearches,
  YOUTUBE_DAILY_SEARCH_CAP,
  youtubeQueryKey,
  youtubeSearchVideoIds,
} from "../src/lib/learning-catalog/youtube";
import { inDemandLearningSkills } from "../src/lib/learning-catalog/sync";
import {
  demandReason,
  learningResourceScore,
  mergeLearningCatalogs,
  recommendLearningFromCatalog,
} from "../src/lib/learning-recommendations";

const now = new Date("2026-11-08T00:00:00.000Z");

function resource(overrides: Partial<LearningResource> & Pick<LearningResource, "externalId" | "kind">): LearningResource {
  return {
    provider: "test",
    title: overrides.externalId,
    url: `https://example.com/${overrides.externalId}`,
    skills: ["React"],
    level: null,
    isFree: true,
    hasCertificate: false,
    durationMinutes: null,
    publishedAt: null,
    lastVerifiedAt: null,
    metadata: {},
    ...overrides,
  };
}

// ── Seed and the Career Intelligence docs map ──
{
  assert.equal(OFFICIAL_DOCS.React, "https://react.dev/learn", "moving DOCS must not change Career Intelligence links");
  assert.equal(Object.keys(OFFICIAL_DOCS).length, 13);
  const careerSource = readFileSync("src/lib/career-intelligence.ts", "utf8");
  assert.match(careerSource, /OFFICIAL_DOCS\[gap\.skill\]/, "Career Intelligence links learning recommendations to the shared docs map");
  assert.doesNotMatch(careerSource, /const DOCS:/, "the docs map has one home");
  const keys = SEED_LEARNING_RESOURCES.map((item) => `${item.provider}:${item.externalId}`);
  assert.equal(new Set(keys).size, keys.length, "seed keys are unique (provider, external_id)");
  for (const item of SEED_LEARNING_RESOURCES) {
    assert.match(item.url, /^https:\/\//, `${item.title} uses HTTPS`);
    assert.ok(item.skills.length > 0, `${item.title} is tagged with a skill`);
    assert.ok(item.lastVerifiedAt, `${item.title} records when it was verified`);
  }
  assert.ok(SEED_LEARNING_RESOURCES.some((item) => item.provider === "nptel" && item.hasCertificate), "NPTEL courses are part of the seed");
}

// ── Ranking: free first, then certificate, then recency ──
{
  const paidCertificate = resource({ externalId: "paid-cert", kind: "course", isFree: false, hasCertificate: true, publishedAt: "2026-10-01T00:00:00.000Z" });
  const freeOld = resource({ externalId: "free-old", kind: "course", isFree: true, hasCertificate: false });
  const freeCertificate = resource({ externalId: "free-cert", kind: "course", isFree: true, hasCertificate: true });
  const freeCertificateRecent = resource({ externalId: "free-cert-recent", kind: "path", isFree: true, hasCertificate: true, publishedAt: "2026-09-01T00:00:00.000Z" });
  assert.ok(learningResourceScore(freeOld, "React", now) > learningResourceScore(paidCertificate, "React", now), "free beats paid even with a certificate");
  assert.ok(learningResourceScore(freeCertificate, "React", now) > learningResourceScore(freeOld, "React", now), "a certificate breaks the tie between free courses");
  assert.ok(learningResourceScore(freeCertificateRecent, "React", now) > learningResourceScore(freeCertificate, "React", now), "recent beats undated");

  const [react] = recommendLearningFromCatalog(["React"], [paidCertificate, freeOld, freeCertificate, freeCertificateRecent], { now });
  assert.equal(react.picks.length, 1, "one pick per slot, only for slots with a match");
  assert.equal(react.picks[0].slot, "course");
  assert.equal(react.picks[0].resource.externalId, "free-cert-recent");
  assert.match(react.picks[0].reason, /^Free learning path with a certificate/);
}

// ── Slots: course, recent video, certification, docs; deterministic ──
{
  const catalog = [
    resource({ externalId: "course", kind: "course", skills: ["SQL"] }),
    resource({ externalId: "old-video", kind: "video", skills: ["SQL"], publishedAt: "2023-01-01T00:00:00.000Z", durationMinutes: 40 }),
    resource({ externalId: "new-video", kind: "video", skills: ["SQL"], publishedAt: "2026-06-01T00:00:00.000Z", durationMinutes: 40, metadata: { channelTitle: "Example Channel", viewCount: 1000 } }),
    resource({ externalId: "cert", kind: "certification", skills: ["SQL"], isFree: false, hasCertificate: true }),
    resource({ externalId: "docs", kind: "docs", skills: ["SQL"] }),
    resource({ externalId: "other-skill", kind: "course", skills: ["Python"] }),
  ];
  const [sql] = recommendLearningFromCatalog(["sql"], catalog, { now });
  assert.equal(sql.skill, "SQL", "skills resolve to their canonical name");
  assert.deepEqual(sql.picks.map((pick) => [pick.slot, pick.resource.externalId]), [
    ["course", "course"], ["video", "new-video"], ["certification", "cert"], ["docs", "docs"],
  ]);
  assert.match(sql.picks[1].reason, /by Example Channel/);
  assert.match(sql.picks[2].reason, /exam is paid/);
  assert.deepEqual(recommendLearningFromCatalog(["SQL"], [...catalog].reverse(), { now }), [sql], "catalog order does not change the result");
  const [stale] = recommendLearningFromCatalog(["SQL"], catalog.filter((item) => item.externalId !== "new-video"), { now });
  assert.ok(!stale.picks.some((pick) => pick.slot === "video"), "videos older than 24 months are never picked");
  const [unknown] = recommendLearningFromCatalog(["Underwater Basket Weaving"], catalog, { now });
  assert.deepEqual(unknown.picks, [], "no match means no picks, and the UI falls back to the learning path text");
}

// ── Demand reason ──
{
  assert.equal(demandReason({ count: 7, total: 10 }), "Required by 7 of your top 10 jobs.");
  assert.equal(demandReason({ count: 0, total: 10 }), null);
  const [react] = recommendLearningFromCatalog(["React"], [resource({ externalId: "c", kind: "course" })], { now, demand: { react: { count: 7, total: 10 } } });
  assert.equal(react.demandReason, "Required by 7 of your top 10 jobs.");
  assert.match(react.picks[0].reason, /^Required by 7 of your top 10 jobs\. /, "each pick carries the demand reason");
}

// ── Seed fallback covers the role baselines ──
{
  const merged = mergeLearningCatalogs([{ ...SEED_LEARNING_RESOURCES.find((item) => item.provider === "nptel")!, title: "Stored title" }]);
  assert.equal(merged.length, SEED_LEARNING_RESOURCES.length, "a stored row replaces its seed row instead of duplicating it");
  assert.ok(merged.some((item) => item.title === "Stored title"), "stored rows win over the seed");
  const recommendations = recommendLearningFromCatalog(["Python", "SQL", "Security", "Machine Learning", "AWS"], SEED_LEARNING_RESOURCES, { now });
  for (const item of recommendations.filter((entry) => entry.skill !== "AWS")) {
    const course = item.picks.find((pick) => pick.slot === "course");
    assert.ok(course, `${item.skill} has a seed course`);
    assert.ok(course.resource.isFree, `${item.skill} seed course is free`);
  }
  const aws = recommendations.find((item) => item.skill === "AWS")!;
  assert.equal(aws.picks.find((pick) => pick.slot === "certification")?.resource.externalId, "certified-cloud-practitioner");
}

// ── YouTube quota guard ──
{
  assert.equal(YOUTUBE_DAILY_SEARCH_CAP, 80);
  const skills = Array.from({ length: 60 }, (_, index) => `Skill ${index}`);
  const full = planYouTubeSearches({ skills, lastSearchedAt: new Map(), searchesInLast24Hours: 0, now });
  assert.equal(full.length, 80, "never plans more than the daily cap");
  assert.deepEqual(full.slice(0, 2).map((item) => item.duration), ["medium", "long"], "each skill gets a medium and a long search");
  assert.equal(planYouTubeSearches({ skills, lastSearchedAt: new Map(), searchesInLast24Hours: 75, now }).length, 5, "earlier searches today count against the cap");
  assert.equal(planYouTubeSearches({ skills, lastSearchedAt: new Map(), searchesInLast24Hours: 120, now }).length, 0);

  const cached = new Map([
    [youtubeQueryKey("React", "medium"), "2026-11-01T00:00:00.000Z"],
    [youtubeQueryKey("React", "long"), "2026-10-01T00:00:00.000Z"],
  ]);
  const plan = planYouTubeSearches({ skills: ["React", "react"], lastSearchedAt: cached, searchesInLast24Hours: 0, now });
  assert.deepEqual(plan.map((item) => item.queryKey), ["react:long"], "searches inside the 14-day cache are skipped; duplicates collapse");

  const url = new URL(buildYouTubeSearchUrl({ skill: "react", duration: "medium" }, "test-key", now));
  assert.equal(url.searchParams.get("q"), "React tutorial");
  assert.equal(url.searchParams.get("videoDuration"), "medium");
  assert.equal(url.searchParams.get("safeSearch"), "strict");
  assert.equal(url.searchParams.get("type"), "video");
  assert.equal(url.searchParams.get("publishedAfter"), "2024-11-08T00:00:00Z", "only the last 24 months");
}

// ── YouTube normalization from fixtures ──
{
  assert.equal(parseIsoDurationMinutes("PT1H2M30S"), 63);
  assert.equal(parseIsoDurationMinutes("PT45S"), 1);
  assert.equal(parseIsoDurationMinutes("P1DT1H"), 1500);
  assert.equal(parseIsoDurationMinutes("P0D"), 0);
  assert.equal(parseIsoDurationMinutes("garbage"), null);

  const search = { items: [{ id: { kind: "youtube#video", videoId: "abcdefghijk" } }, { id: { kind: "youtube#channel", channelId: "UC1" } }, { id: { videoId: "bad id" } }] };
  assert.deepEqual(youtubeSearchVideoIds(search), ["abcdefghijk"]);

  const videos = { items: [
    { id: "abcdefghijk", snippet: { title: "React Full Course with TypeScript", channelTitle: "Teacher", publishedAt: "2026-05-01T10:00:00Z" }, contentDetails: { duration: "PT2H10M" }, statistics: { viewCount: "120000" } },
    { id: "shortshort1", snippet: { title: "React in 60 seconds", publishedAt: "2026-05-01T10:00:00Z" }, contentDetails: { duration: "PT59S" } },
    { id: "oldvideo001", snippet: { title: "React 2019", publishedAt: "2019-01-01T00:00:00Z" }, contentDetails: { duration: "PT30M" } },
    { id: "restricted1", snippet: { title: "React", publishedAt: "2026-05-01T10:00:00Z" }, contentDetails: { duration: "PT30M", contentRating: { ytRating: "ytAgeRestricted" } } },
    { id: "goodvideo02", snippet: { title: "React hooks explained", publishedAt: "2026-01-01T00:00:00Z" }, contentDetails: { duration: "PT18M" } },
  ] };
  const normalized = normalizeYouTubeVideos(videos, "react", now);
  assert.deepEqual(normalized.map((item) => item.externalId), ["abcdefghijk", "goodvideo02"], "shorts, stale, and age-restricted videos are dropped");
  const [first] = normalized;
  assert.equal(first.url, "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(first.kind, "video");
  assert.equal(first.durationMinutes, 130);
  assert.equal(first.isFree, true);
  assert.equal(first.hasCertificate, false);
  assert.deepEqual(first.skills, ["React", "TypeScript"], "the searched skill comes first, title skills follow");
  assert.equal(first.metadata.viewCount, 120000);
  assert.deepEqual(normalizeYouTubeVideos({}, "React", now), []);
}

// ── Microsoft Learn normalization from fixtures ──
{
  const payload = {
    certifications: [
      { uid: "certification.azure-fundamentals", title: "Microsoft Certified: Azure Fundamentals", subtitle: "<p>Foundational knowledge of cloud services.</p>", url: "https://learn.microsoft.com/en-us/credentials/certifications/azure-fundamentals/?WT.mc_id=api_CatalogApi", last_modified: "2026-07-20T21:35:00+00:00", type: "cert", certification_type: "fundamentals", levels: ["beginner"] },
      { uid: "certification.mcsa-windows-server", title: "MCSA: Windows Server 2012", subtitle: "", url: "https://learn.microsoft.com/en-us/credentials/certifications/mcsa/", levels: [] },
      { uid: "certification.dynamics", title: "Dynamics 365 Sales Functional Consultant", subtitle: "Sales processes.", url: "https://learn.microsoft.com/en-us/credentials/certifications/dynamics/", levels: [] },
    ],
    learningPaths: [
      { uid: "learn.python-first-steps", title: "Take your first steps with Python", summary: "Learn Python basics.", levels: ["beginner"], products: ["vs-code"], subjects: ["app-development"], duration_in_minutes: 102, last_modified: "2026-10-28T17:12:00+00:00", url: "https://learn.microsoft.com/en-us/training/paths/python-first-steps/?WT.mc_id=api_CatalogApi", number_of_children: 5 },
      { uid: "learn.evil", title: "Off-site", summary: "Python", url: "https://evil.example/path", levels: [] },
    ],
  };
  const normalized = normalizeMicrosoftLearnCatalog(payload, now);
  assert.deepEqual(normalized.map((item) => item.externalId), ["certification.azure-fundamentals", "learn.python-first-steps"], "retired, unmapped, and off-site items are dropped");
  const [certification, path] = normalized;
  assert.equal(certification.url, "https://learn.microsoft.com/en-us/credentials/certifications/azure-fundamentals/", "tracking parameters are removed");
  assert.equal(certification.kind, "certification");
  assert.equal(certification.isFree, false);
  assert.equal(certification.hasCertificate, true);
  assert.deepEqual(certification.skills, ["Azure", "Cloud"]);
  assert.equal(certification.level, "beginner");
  assert.equal(path.kind, "path");
  assert.equal(path.isFree, true);
  assert.equal(path.durationMinutes, 102);
  assert.ok(path.skills.includes("Python"));
  assert.equal(path.publishedAt, "2026-10-28T17:12:00.000Z");
  const seedAzure = SEED_LEARNING_RESOURCES.find((item) => item.externalId === "certification.azure-fundamentals");
  assert.equal(seedAzure?.provider, certification.provider, "the seed row and the synced row share a key");
}

// ── In-demand skills for the YouTube budget ──
{
  const skills = inDemandLearningSkills(["Rust"]);
  assert.equal(skills[0], "Rust", "caller-supplied demand comes first");
  assert.ok(skills.indexOf("Python") < skills.indexOf("Figma"), "skills shared by many roles rank before niche ones");
  assert.equal(new Set(skills.map((skill) => learningSkillName(skill).toLowerCase())).size, skills.length);
}

// Seed videos keep the video pick available without a YouTube key.
{
  const seedVideos = SEED_LEARNING_RESOURCES.filter((resource) => resource.kind === "video");
  assert.ok(seedVideos.length >= 6, "the seed carries evergreen beginner videos");
  assert.ok(seedVideos.every((video) => video.url.startsWith("https://www.youtube.com/watch?v=") && video.isFree && video.metadata.evergreen === true));
  const python = recommendLearningFromCatalog(["Python"], SEED_LEARNING_RESOURCES, { now: new Date("2026-11-12T00:00:00Z") })[0];
  assert.ok(python.picks.some((pick) => pick.slot === "video"), "an old evergreen video still fills the video slot");
  const unvetted = { ...seedVideos[0], externalId: "old", metadata: {}, publishedAt: "2020-01-01T00:00:00.000Z" };
  const stale = recommendLearningFromCatalog(["Python"], [unvetted], { now: new Date("2026-11-12T00:00:00Z") })[0];
  assert.ok(!stale.picks.some((pick) => pick.slot === "video"), "an old video without the evergreen flag is still rejected");
}

console.log("Learning recommendation tests passed.");
