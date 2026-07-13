import Link from "next/link";
import { FileEdit } from "lucide-react";
import { BuilderWorkspace } from "@/components/resume/builder-workspace";
import { BuilderOnboarding } from "@/components/resume/builder-onboarding";
import { getResumeBuilderState, ResumeBuilderError } from "@/lib/resume-builder-repository";
import { getResumeBuilderSourceContext } from "@/lib/resume-builder-sources";
import { getAuthUserId } from "@/lib/server-auth";
import { appUserAllowsConfiguredFeature, ensureAppUser } from "@/lib/users";
import { isResumeUuid } from "@/lib/resume-api";

export const metadata = { title: "Resume Builder", description: "Edit, version, tailor, and export the Base Resume." };

export default async function BuilderPage({ searchParams }: { searchParams: Promise<{ variantId?: string | string[] }> }) {
  const requestedVariantId = (await searchParams).variantId;
  const focusedVariantId = typeof requestedVariantId === "string" && isResumeUuid(requestedVariantId) ? requestedVariantId : null;
  const [userId, user] = await Promise.all([getAuthUserId(), ensureAppUser()]);
  if (!userId) return null;
  const [canAi, canExport] = await Promise.all([appUserAllowsConfiguredFeature(user, "resume_optimize"), appUserAllowsConfiguredFeature(user, "resume_export")]);
  let state: Awaited<ReturnType<typeof getResumeBuilderState>> | null = null;
  let loadError: unknown = null;
  try { state = await getResumeBuilderState(userId); } catch (error) { loadError = error; }
  if (!state) {
    const needsResume = loadError instanceof ResumeBuilderError && loadError.code === "BASE_RESUME_REQUIRED";
    if (needsResume) {
      const sourceContext = await getResumeBuilderSourceContext(userId, user).catch(() => null);
      return <BuilderOnboarding defaultName={user?.name ?? ""} defaultEmail={user?.email ?? ""} initialSourceContext={sourceContext} />;
    }
    const detail = loadError instanceof ResumeBuilderError ? loadError.message : "Resume Builder storage is temporarily unavailable.";
    return <div className="mx-auto max-w-2xl py-16 text-center"><FileEdit className="mx-auto h-9 w-9 text-brand-light" /><h1 className="mt-4 text-2xl font-semibold">Resume Builder is unavailable</h1><p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-foreground/55">{detail}</p><Link href="/dashboard" className="mt-6 inline-flex h-10 items-center rounded-md bg-brand px-4 text-sm font-medium text-white">Back to dashboard</Link></div>;
  }
  return <div className="mx-auto w-full max-w-[1800px]"><div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">Resume Builder</h1><p className="mt-1 text-sm text-foreground/55">Visual editing, AI suggestions, variants, and exports layered over your Base Resume.</p></div><span className="rounded border border-white/10 px-2.5 py-1 text-xs text-foreground/45">Base Resume source</span></div><div className="mt-6"><BuilderWorkspace initialState={state} canAi={canAi} canExport={canExport} focusedVariantId={focusedVariantId} /></div></div>;
}
