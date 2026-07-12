import "server-only";

import { getCurrentBaseResume } from "./base-resume";
import { getLatestLinkedInAnalysis } from "./linkedin-repository";
import { listCheckerReports } from "./resume-checker-history";
import { getSupabaseAdmin } from "./supabase/admin";

export type CareerLaunchState = {
  resume: {
    ready: boolean;
    version: number | null;
    score: number | null;
    reportId: string | null;
    updatedAt: string | null;
  };
  linkedin: {
    ready: boolean;
    score: number | null;
  };
  github: {
    connected: boolean;
    score: number | null;
  };
};

export type CareerPriority = {
  id: "resume_upload" | "resume_check" | "resume_fix" | "linkedin_check" | "linkedin_fix" | "github_connect" | "github_fix";
  title: string;
  why: string;
  action: string;
  href: string;
  impact: "High" | "Medium";
};

export async function getCareerLaunchState(userId: string): Promise<CareerLaunchState> {
  const supabase = getSupabaseAdmin();
  const [baseResume, reports, linkedin, githubResult] = await Promise.all([
    getCurrentBaseResume(userId),
    listCheckerReports(userId, 1),
    getLatestLinkedInAnalysis(userId),
    supabase
      ? supabase
          .from("github_integrations")
          .select("profile_score")
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const report = reports[0] ?? null;
  const github = githubResult.data as { profile_score?: number | null } | null;

  return {
    resume: {
      ready: Boolean(baseResume),
      version: baseResume?.version ?? null,
      score: finiteScore(report?.overallScore),
      reportId: report?.id ?? null,
      updatedAt: report?.updatedAt ?? baseResume?.uploaded_at ?? null,
    },
    linkedin: {
      ready: Boolean(linkedin),
      score: finiteScore(linkedin?.score),
    },
    github: {
      connected: Boolean(github),
      score: finiteScore(github?.profile_score),
    },
  };
}

export function buildCareerPriorities(state: CareerLaunchState): CareerPriority[] {
  if (!state.resume.ready) {
    return [
      priority("resume_upload", "Create your career foundation", "Your Resume becomes the source for profile checks, role matching, and personalized guidance.", "Upload Resume", "/dashboard/checker", "High"),
      priority("linkedin_check", "Establish your professional story", "A clear LinkedIn profile helps recruiters understand your direction even before you have a finished Resume.", "Improve LinkedIn", "/dashboard/linkedin", "High"),
      priority("github_connect", "Show evidence of your skills", "GitHub can verify projects and technical skills that are not yet documented in a Resume.", "Review GitHub", "/dashboard/github", "Medium"),
    ];
  }

  const items: CareerPriority[] = [];
  if (state.resume.score == null) {
    items.push(priority("resume_check", "Measure your Base Resume", "Run the full check before editing so you can work on the issues with the highest score impact.", "Analyze Resume", "/dashboard/checker", "High"));
  } else if (state.resume.score < 80) {
    items.push(priority("resume_fix", "Fix the highest-impact Resume issues", `Your latest Resume score is ${state.resume.score}/100. Prioritize evidence, clarity, and ATS blockers before visual polish.`, "Open Report", `/dashboard/checker${state.resume.reportId ? `?reportId=${encodeURIComponent(state.resume.reportId)}` : ""}`, "High"));
  }

  if (!state.linkedin.ready) {
    items.push(priority("linkedin_check", "Check your LinkedIn positioning", "Compare your public professional story with your Base Resume and verified skills.", "Analyze LinkedIn", "/dashboard/linkedin", "High"));
  } else if ((state.linkedin.score ?? 0) < 75) {
    items.push(priority("linkedin_fix", "Strengthen recruiter visibility", `Your LinkedIn score is ${state.linkedin.score}/100. Improve the headline, About section, evidence, and search keywords.`, "View LinkedIn Fixes", "/dashboard/linkedin", "High"));
  }

  if (!state.github.connected) {
    items.push(priority("github_connect", "Connect your technical proof", "A GitHub review verifies project depth and gives recruiters evidence behind your listed skills.", "Review GitHub", "/dashboard/github", "Medium"));
  } else if (state.github.score != null && state.github.score < 75) {
    items.push(priority("github_fix", "Improve your GitHub proof", `Your GitHub profile score is ${state.github.score}/100. Focus on project quality, documentation, and visible technical depth.`, "Open GitHub Report", "/dashboard/github", "Medium"));
  }

  return items.slice(0, 3);
}

function priority(
  id: CareerPriority["id"],
  title: string,
  why: string,
  action: string,
  href: string,
  impact: CareerPriority["impact"],
): CareerPriority {
  return { id, title, why, action, href, impact };
}

function finiteScore(value: unknown): number | null {
  const score = Number(value);
  return Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : null;
}
