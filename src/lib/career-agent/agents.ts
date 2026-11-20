import "server-only";

import { listApplications } from "../applications";
import { getStoredGithubPublicScan } from "../github-public-scan";
import { getInterviewWorkspace } from "../interview-intelligence-service";
import { getSkillDemandForUser } from "../job-demand";
import { getJobRecommendations } from "../job-recommendations";
import { recommendLearningForSkills } from "../learning-recommendations";
import { getLatestLinkedInAnalysis } from "../linkedin-repository";
import { isLinkedInProfileEvidenceSource } from "../linkedin-source-policy";
import type { AgentAction, AgentContext, AgentOutput, CareerAgent } from "./types";

function action(id: string, label: string, href: string, priority: number, requires: AgentAction["requires"] = null): AgentAction {
  return { id, label, href, priority, requires };
}

const needsResume = (agent: AgentOutput["agent"]): AgentOutput => ({
  agent,
  status: "needs_input",
  headline: "Upload your resume to start.",
  facts: {},
  actions: [action(`${agent}.upload`, "Upload your resume", "/dashboard/checker", 10)],
});

const resumeAgent: CareerAgent = {
  id: "resume",
  async run(context) {
    const career = await context.career();
    if (!career) return needsResume("resume");
    const ats = Math.round(career.profile.atsReadiness);
    const fix = career.recommendations.find((item) => item.kind === "resume");
    return {
      agent: "resume",
      status: "ready",
      headline: `Your resume is ${ats}/100 ATS-ready for ${career.targetRole}.`,
      facts: { atsReadiness: ats, careerScore: Math.round(career.profile.careerScore), targetRole: career.targetRole },
      actions: ats < 75
        ? [action("resume.fix", fix?.title ?? "Fix your top resume issues", "/dashboard/checker", 20)]
        : [],
    };
  },
};

const profileAgent: CareerAgent = {
  id: "profile",
  async run(context) {
    const [github, linkedin] = await Promise.all([
      getStoredGithubPublicScan(context.userId).catch(() => null),
      getLatestLinkedInAnalysis(context.userId).catch(() => null),
    ]);
    // A resume-derived planning draft is not LinkedIn evidence, so it never counts as checked.
    const linkedinChecked = Boolean(linkedin && isLinkedInProfileEvidenceSource(linkedin.source));
    const actions: AgentAction[] = [];
    if (!github) actions.push(action("profile.github", "Connect your GitHub", "/dashboard/github", 30));
    if (!linkedinChecked) actions.push(action("profile.linkedin", "Add your LinkedIn profile text", "/dashboard/linkedin", 35, "linkedin"));
    const parts = [
      github ? `GitHub: ${github.repoCount} public repositories scanned.` : "GitHub is not connected.",
      linkedinChecked ? "LinkedIn content was checked." : "LinkedIn has not been checked; paste or upload your profile to check it.",
    ];
    return {
      agent: "profile",
      status: "ready",
      headline: parts.join(" "),
      facts: { githubConnected: Boolean(github), githubRepos: github?.repoCount ?? null, linkedinChecked },
      actions,
    };
  },
};

const jobsAgent: CareerAgent = {
  id: "jobs",
  async run(context) {
    const result = await getJobRecommendations(context.userId);
    if (result.state === "no_resume") return needsResume("jobs");
    if (!result.items.length) {
      return { agent: "jobs", status: "ready", headline: "No open roles match yet. The feed refreshes daily.", facts: { matches: 0 }, actions: [] };
    }
    const strong = result.items.filter((item) => item.fitLabel === "Strong fit").length;
    const top = result.items[0];
    return {
      agent: "jobs",
      status: "ready",
      headline: `${result.items.length} open roles match your resume${strong ? `, ${strong} strongly` : ""}. Best: ${top.title} at ${top.company}.`,
      facts: { matches: result.items.length, strongFits: strong, topTitle: top.title, topCompany: top.company, topFit: top.fitScore },
      actions: [action("jobs.browse", "See your matched jobs", "/dashboard/jobs", 40)],
    };
  },
};

const applicationAgent: CareerAgent = {
  id: "application",
  async run(context) {
    const applications = await listApplications(context.userId);
    const saved = applications.filter((item) => item.status === "saved").length;
    if (!applications.length) {
      return {
        agent: "application",
        status: "ready",
        headline: "You have not saved any jobs yet.",
        facts: { total: 0, saved: 0 },
        actions: [action("application.save", "Save a job to start applying", "/dashboard/jobs", 41)],
      };
    }
    return {
      agent: "application",
      status: "ready",
      headline: `${applications.length} jobs tracked${saved ? `, ${saved} saved and ready to prepare` : ""}.`,
      facts: { total: applications.length, saved },
      actions: saved ? [action("application.prepare", "Prepare your saved applications", "/dashboard/applications", 42)] : [],
    };
  },
};

const learningAgent: CareerAgent = {
  id: "learning",
  async run(context) {
    const [career, demand] = await Promise.all([context.career(), getSkillDemandForUser(context.userId)]);
    if (!career) return needsResume("learning");
    const demanded = Object.entries(demand).sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]));
    const skills = (demanded.length ? demanded.map(([skill]) => skill) : career.gaps.map((gap) => gap.skill)).slice(0, 3);
    if (!skills.length) {
      return { agent: "learning", status: "ready", headline: "No skill gaps stand out right now.", facts: { gaps: 0 }, actions: [] };
    }
    const picks = await recommendLearningForSkills(skills, { demand });
    const first = demanded[0];
    const resources = picks.reduce((total, item) => total + item.picks.length, 0);
    const headline = first
      ? `${first[0]} is asked for by ${first[1].count} of your top ${first[1].total} jobs and is not yet visible on your resume.`
      : `${skills[0]} is your biggest skill gap for ${career.targetRole}.`;
    return {
      agent: "learning",
      status: "ready",
      headline,
      facts: { topSkill: skills[0], skillsToBuild: skills.length, resources, demandCount: first?.[1].count ?? null, demandTotal: first?.[1].total ?? null },
      actions: [action("learning.start", `Start learning ${skills[0]}`, "/dashboard/career", 50)],
    };
  },
};

const interviewAgent: CareerAgent = {
  id: "interview",
  async run(context): Promise<AgentOutput> {
    const workspace = await getInterviewWorkspace(context.userId);
    const completed = workspace.analytics.completed;
    if (!completed) {
      return {
        agent: "interview",
        status: "ready",
        headline: "You have not practised an interview yet.",
        facts: { completed: 0, readiness: workspace.readiness ? Math.round(workspace.readiness.overallScore) : null },
        actions: [action("interview.first", "Practise your first interview", "/dashboard/interviews", 55, "interview_prep")],
      };
    }
    const weak = workspace.analytics.weakTopics[0] ?? null;
    return {
      agent: "interview",
      status: "ready",
      headline: `${completed} practice rounds, average ${Math.round(workspace.analytics.averageScore)}/100${weak ? `. Weakest topic: ${weak}.` : "."}`,
      facts: { completed, averageScore: Math.round(workspace.analytics.averageScore), weakTopic: weak },
      actions: [action("interview.next", weak ? `Practise ${weak}` : "Practise another round", "/dashboard/interviews", 56, "interview_prep")],
    };
  },
};

/** Specialists in journey order. Each one reads existing services and reports facts and next actions. */
export const CAREER_AGENTS: readonly CareerAgent[] = [resumeAgent, profileAgent, jobsAgent, applicationAgent, learningAgent, interviewAgent];

export type { AgentContext };
