import Link from "next/link";
import { ProjectUploadPanel } from "@/components/admin/project-upload-panel";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { getCurrentAdmin } from "@/lib/admin";
import {
  CATEGORY_OPTIONS,
  buildProjectExportJson,
  categoryLabel,
  emptyFilesJson,
  listAdminProjectDashboard,
  listAssignableUsers,
  visibilityLabel,
} from "@/lib/admin-projects";
import { filesToJson } from "@/lib/project-files";
import {
  assignProjectAction,
  deleteProjectAction,
  duplicateProjectAction,
  setProjectStatusAction,
  unassignProjectAction,
  updateProjectAction,
} from "./actions";

const ADMIN_PROJECTS_PATH = "/dashboard/admin/projects";
const MESSAGE_PARAMS = new Set([
  "created",
  "updated",
  "assigned",
  "deleted",
  "unassigned",
  "duplicated",
  "projectStatus",
  "error",
]);

type PageProps = {
  searchParams: Promise<{
    q?: string;
    category?: string;
    visibility?: string;
    status?: string;
    creator?: string;
    tag?: string;
    sort?: string;
    page?: string;
    pageSize?: string;
    created?: string;
    updated?: string;
    assigned?: string;
    deleted?: string;
    unassigned?: string;
    duplicated?: string;
    projectStatus?: string;
    error?: string;
  }>;
};

export default async function AdminProjectsPage({ searchParams }: PageProps) {
  const admin = await getCurrentAdmin();
  const params = await searchParams;

  if (!admin) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-semibold tracking-tight">Admin projects</h1>
        <div className="mt-6 rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] p-6">
          <p className="text-sm text-amber-200">Admin access required.</p>
          <p className="mt-2 text-sm text-foreground/55">
            Add your Clerk user id to <code>TALENTLAUNCH_ADMIN_USER_IDS</code>, your email to{" "}
            <code>TALENTLAUNCH_ADMIN_EMAILS</code>, or set <code>app_users.is_admin</code> to true.
          </p>
          <Link
            href="/dashboard"
            className="mt-4 inline-block rounded-full border border-white/15 px-4 py-2 text-sm text-foreground/70 hover:bg-white/5"
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }

  const [dashboard, users] = await Promise.all([
    listAdminProjectDashboard(params),
    listAssignableUsers(admin.id),
  ]);
  const message =
    params.error ??
    params.created ??
    params.updated ??
    params.assigned ??
    params.deleted ??
    params.unassigned ??
    params.duplicated ??
    params.projectStatus;
  const isError = Boolean(params.error);
  const pageHref = (page: number) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (!value || MESSAGE_PARAMS.has(key)) continue;
      next.set(key, value);
    }
    next.set("page", String(page));
    return `${ADMIN_PROJECTS_PATH}?${next.toString()}`;
  };

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Project library</h1>
          <p className="mt-1 max-w-2xl text-sm text-foreground/55">
            Upload portfolio projects once, filter the central library, assign private projects, and track GitHub pushes.
          </p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-foreground/45">
          Central admin dashboard
        </span>
      </div>

      {message && (
        <p
          className={`mt-5 rounded-lg border px-4 py-2.5 text-sm ${
            isError
              ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
              : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-300"
          }`}
        >
          {message}
        </p>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Metric label="Projects" value={dashboard.summary.totalProjects} />
        <Metric label="Published" value={dashboard.summary.publishedProjects} />
        <Metric label="Draft" value={dashboard.summary.draftProjects} />
        <Metric label="Templates" value={dashboard.summary.totalTemplates} />
        <Metric label="Tracks" value={dashboard.summary.totalTracks} />
        <Metric label="Categories" value={dashboard.summary.totalCategories} />
        <Metric label="Tags" value={dashboard.summary.totalTags} />
        <Metric label="Files" value={dashboard.summary.totalFiles} />
        <Metric label="Public" value={dashboard.summary.publicProjects} />
        <Metric label="Assigned-only" value={dashboard.summary.assignedOnlyProjects} />
        <Metric label="Assignments" value={dashboard.summary.assignedUsers} />
        <Metric label="Unlocks" value={dashboard.summary.unlocks} />
        <Metric label="Unique users pushed" value={dashboard.summary.uniquePushUsers} />
        <Metric label="Total pushes" value={dashboard.summary.totalPushes} />
      </div>

      <form className="mt-6 grid gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4 lg:grid-cols-4 xl:grid-cols-[1.4fr_repeat(7,minmax(0,1fr))_auto]">
        <input type="hidden" name="page" value="1" />
        <input name="q" defaultValue={params.q ?? ""} placeholder="Search title, repo, skill, creator" className="field" />
        <select name="category" defaultValue={params.category ?? "all"} className="field">
          <option value="all">All tracks</option>
          {CATEGORY_OPTIONS.map((category) => (
            <option key={category.id} value={category.id}>
              {category.label}
            </option>
          ))}
        </select>
        <select name="visibility" defaultValue={params.visibility ?? "all"} className="field">
          <option value="all">All visibility</option>
          <option value="public">Public library</option>
          <option value="assigned">Assigned only</option>
        </select>
        <select name="status" defaultValue={params.status ?? "all"} className="field">
          <option value="all">All status</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
        </select>
        <select name="creator" defaultValue={params.creator ?? "all"} className="field">
          <option value="all">All creators</option>
          {dashboard.creators.map((creator) => (
            <option key={creator.id} value={creator.id}>
              {creator.label}
            </option>
          ))}
        </select>
        <select name="tag" defaultValue={params.tag ?? "all"} className="field">
          <option value="all">All tags</option>
          {dashboard.tags.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
        <select name="sort" defaultValue={params.sort ?? "newest"} className="field">
          <option value="newest">Newest</option>
          <option value="updated">Recently updated</option>
          <option value="pushes">Most pushes</option>
          <option value="unlocks">Most unlocks</option>
          <option value="title">Title A-Z</option>
          <option value="oldest">Oldest</option>
        </select>
        <select name="pageSize" defaultValue={params.pageSize ?? "10"} className="field">
          <option value="10">10 / page</option>
          <option value="20">20 / page</option>
          <option value="50">50 / page</option>
        </select>
        <button className="rounded-full bg-white px-4 py-2 text-sm font-medium text-black hover:bg-white/90">
          Filter
        </button>
      </form>

      <div className="mt-8 grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
        <ProjectUploadPanel categories={CATEGORY_OPTIONS} defaultFilesJson={emptyFilesJson()} />

        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Central project library</h2>
            <span className="text-xs text-foreground/40">
              {dashboard.pagination.totalItems} matching of {dashboard.summary.totalProjects} project
              {dashboard.summary.totalProjects === 1 ? "" : "s"}
            </span>
          </div>

          <div className="mt-4 space-y-4">
            {dashboard.templates.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/12 p-6 text-sm text-foreground/50">
                No projects match these filters. Upload a ZIP or folder to seed the library.
              </div>
            ) : (
              dashboard.templates.map((template) => (
                <article key={template.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{template.title}</p>
                        <Badge>{categoryLabel(template.category)}</Badge>
                        <Badge>{visibilityLabel(template.visibility)}</Badge>
                        <Badge>{template.requires_unlock ? "Unlock required" : "No unlock"}</Badge>
                        <Badge>{template.is_active ? "Published" : "Draft"}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-foreground/55">{template.description}</p>
                      <p className="mt-2 text-xs text-foreground/35">
                        Repo: <code>{template.name}</code> | Creator:{" "}
                        {template.owner_email ?? template.owner_name ?? template.owner_user_id}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <form action={setProjectStatusAction}>
                        <input type="hidden" name="templateId" value={template.id} />
                        <input type="hidden" name="isActive" value={String(!template.is_active)} />
                        <ConfirmSubmitButton
                          message={`${template.is_active ? "Move" : "Publish"} ${template.title}?`}
                          className="rounded-full border border-white/10 px-3 py-1 text-xs text-foreground/60 hover:bg-white/5"
                        >
                          {template.is_active ? "Move to draft" : "Publish"}
                        </ConfirmSubmitButton>
                      </form>
                      <form action={duplicateProjectAction}>
                        <input type="hidden" name="templateId" value={template.id} />
                        <button className="rounded-full border border-white/10 px-3 py-1 text-xs text-foreground/60 hover:bg-white/5">
                          Duplicate
                        </button>
                      </form>
                      <form action={deleteProjectAction}>
                        <input type="hidden" name="templateId" value={template.id} />
                        <ConfirmSubmitButton
                          message={`Delete ${template.title}? This removes it from the admin library.`}
                          className="rounded-full border border-rose-400/25 px-3 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                        >
                          Delete
                        </ConfirmSubmitButton>
                      </form>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {template.skills.map((skill) => (
                      <span key={skill} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-foreground/60">
                        {skill}
                      </span>
                    ))}
                    {template.tags.map((tag) => (
                      <span key={tag} className="rounded-full border border-brand/20 bg-brand/5 px-2 py-0.5 text-[11px] text-brand-light/80">
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-4">
                    <MiniStat label="Files" value={template.files.length} />
                    <MiniStat label="Assigned" value={template.stats.assignedCount} />
                    <MiniStat label="Unlocks" value={template.stats.unlockCount} />
                    <MiniStat label="Paid unlocks" value={template.stats.paidUnlocks} />
                    <MiniStat label="Unique users" value={template.stats.uniquePushUsers} />
                    <MiniStat label="Pushes" value={template.stats.totalPushes} />
                  </div>

                  {template.stats.recentRepos.length > 0 && (
                    <div className="mt-4 rounded-xl border border-white/10 bg-black/15 p-3">
                      <p className="text-xs font-medium text-foreground/60">Recent GitHub pushes</p>
                      <div className="mt-2 space-y-1.5">
                        {template.stats.recentRepos.map((repo) => (
                          <a
                            key={`${repo.repoUrl}-${repo.createdAt}`}
                            href={repo.repoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate text-xs text-brand-light hover:underline"
                          >
                            {repo.repoName} | {new Date(repo.createdAt).toLocaleDateString()}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  <form action={assignProjectAction} className="mt-4 grid gap-3 rounded-xl border border-white/10 bg-black/15 p-3 sm:grid-cols-[1fr_1fr_auto]">
                    <input type="hidden" name="templateId" value={template.id} />
                    <select name="userId" className="field">
                      <option value="">Select signed-in user</option>
                      {users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.email ?? user.name ?? user.id} | {user.current_plan}
                        </option>
                      ))}
                    </select>
                    <input name="target" placeholder="or paste user id/email" className="field" />
                    <button className="rounded-full bg-white px-4 py-2 text-sm font-medium text-black hover:bg-white/90">
                      Assign
                    </button>
                    <input name="note" placeholder="Optional note for internal context" className="field sm:col-span-3" />
                  </form>

                  {template.assignments.length > 0 && (
                    <div className="mt-4 overflow-hidden rounded-xl border border-white/10">
                      {template.assignments.map((assignment) => (
                        <div
                          key={assignment.id}
                          className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-3 py-2 last:border-b-0"
                        >
                          <div>
                            <p className="text-sm">
                              {assignment.user_email ?? assignment.user_name ?? assignment.user_id}
                            </p>
                            {assignment.note && <p className="mt-0.5 text-xs text-foreground/45">{assignment.note}</p>}
                          </div>
                          <form action={unassignProjectAction}>
                            <input type="hidden" name="assignmentId" value={assignment.id} />
                            <button className="rounded-full border border-white/10 px-3 py-1 text-xs text-foreground/55 hover:bg-white/5">
                              Remove
                            </button>
                          </form>
                        </div>
                      ))}
                    </div>
                  )}

                  <details className="mt-4 rounded-xl border border-white/10 bg-black/15 p-3">
                    <summary className="cursor-pointer text-xs font-medium text-foreground/60">Edit project</summary>
                    <form action={updateProjectAction} className="mt-4 space-y-3">
                      <input type="hidden" name="templateId" value={template.id} />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Repo name">
                          <input name="name" defaultValue={template.name} required className="field" />
                        </Field>
                        <Field label="Project title">
                          <input name="title" defaultValue={template.title} required className="field" />
                        </Field>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Track">
                          <select name="category" defaultValue={template.category} className="field">
                            {CATEGORY_OPTIONS.map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.label}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="Visibility">
                          <select name="visibility" defaultValue={template.visibility} className="field">
                            <option value="public">Public library</option>
                            <option value="assigned">Assigned only</option>
                          </select>
                        </Field>
                      </div>
                      <input type="hidden" name="requiresUnlock" value="off" />
                      <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/15 px-3 py-2 text-xs text-foreground/60">
                        <input name="requiresUnlock" type="checkbox" defaultChecked={template.requires_unlock} className="h-4 w-4 accent-brand" />
                        Require project unlock before GitHub push
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Price override (paise)">
                          <input
                            name="priceAmount"
                            defaultValue={template.price_amount ?? ""}
                            inputMode="numeric"
                            placeholder="blank = global price"
                            className="field"
                          />
                        </Field>
                        <Field label="Currency override">
                          <input name="priceCurrency" defaultValue={template.price_currency ?? ""} placeholder="INR" className="field" />
                        </Field>
                      </div>
                      <Field label="Skills">
                        <input name="skills" defaultValue={template.skills.join(", ")} required className="field" />
                      </Field>
                      <Field label="Tags">
                        <input name="tags" defaultValue={template.tags.join(", ")} className="field" />
                      </Field>
                      <Field label="Description">
                        <textarea name="description" defaultValue={template.description} required rows={3} className="field resize-none" />
                      </Field>
                      <Field label="Project files JSON">
                        <textarea
                          name="filesJson"
                          defaultValue={filesToJson(template.files)}
                          rows={7}
                          className="field font-mono text-xs"
                        />
                      </Field>
                      <button className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90">
                        Save changes
                      </button>
                    </form>
                  </details>

                  <details className="mt-3 rounded-xl border border-white/10 bg-black/15 p-3">
                    <summary className="cursor-pointer text-xs font-medium text-foreground/60">
                      Preview / export project JSON
                    </summary>
                    <textarea
                      readOnly
                      value={JSON.stringify(buildProjectExportJson(template), null, 2)}
                      rows={10}
                      className="field mt-3 font-mono text-xs"
                    />
                  </details>
                </article>
              ))
            )}
          </div>

          {dashboard.pagination.totalPages > 1 && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <p className="text-xs text-foreground/45">
                Page {dashboard.pagination.page} of {dashboard.pagination.totalPages}
              </p>
              <div className="flex gap-2">
                {dashboard.pagination.page > 1 && (
                  <Link href={pageHref(dashboard.pagination.page - 1)} className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-foreground/60 hover:bg-white/5">
                    Previous
                  </Link>
                )}
                {dashboard.pagination.page < dashboard.pagination.totalPages && (
                  <Link href={pageHref(dashboard.pagination.page + 1)} className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-foreground/60 hover:bg-white/5">
                    Next
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <p className="text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-foreground/45">{label}</p>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.025] px-3 py-2">
      <p className="text-sm font-semibold">{value}</p>
      <p className="text-[11px] text-foreground/40">{label}</p>
    </div>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-foreground/55">
      {children}
    </span>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-foreground/55">{label}</span>
      {children}
    </label>
  );
}
