import { auth } from "@clerk/nextjs/server";
import { RecruiterWorkspace } from "@/components/recruiter/recruiter-workspace";
import { getRecruiterWorkspaceState } from "@/lib/recruiter-workspace";

export const metadata = { title: "Recruiter Workspace", description: "Explainable, consent-based hiring intelligence for Talent Launch teams." };
export default async function RecruiterPage({ searchParams }: { searchParams: Promise<{ workspace?: string; view?: string }> }) { const { userId } = await auth(); if (!userId) return null; const { workspace, view } = await searchParams; return <RecruiterWorkspace initialState={await getRecruiterWorkspaceState(userId, workspace ?? null)} initialView={view} />; }
