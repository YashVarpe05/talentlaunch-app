import "server-only";
import { type AdminUser, hasBootstrapAdminAccess } from "./admin";
import {
  classifyPaymentStatus,
  getAdminPaymentAnalytics,
  type PaymentTrendPoint,
  type PlanRevenue,
  type SubscriptionCount,
} from "./admin-payments";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";
import { recordAdminAudit } from "./admin-config";
import { safePostgrestSearchTerm } from "./postgrest-search";

type RecentUnlock = {
  templateRef: string;
  amount: number;
  currency: string;
  source: string;
  createdAt: string;
};

type RecentProject = {
  repoName: string | null;
  repoUrl: string | null;
  templateRef: string | null;
  mock: boolean;
  createdAt: string;
};

type RecentPayment = {
  itemType: string;
  itemId: string | null;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
};

type RecentUsageEvent = {
  feature: string;
  createdAt: string;
};

type RecentAuditLog = {
  action: string;
  targetType: string;
  targetId: string | null;
  createdAt: string;
};

export type AdminUserRow = {
  id: string;
  email: string | null;
  name: string | null;
  currentPlan: string;
  isAdmin: boolean;
  role: string;
  accountStatus: string;
  createdAt: string;
  lastActiveAt: string | null;
  profilePictureUrl: string | null;
  githubUsername: string | null;
  projectUnlocks: number;
  generatedProjects: number;
  payments: number;
  usageEvents: number;
  recentUnlocks: RecentUnlock[];
  recentProjects: RecentProject[];
  recentPayments: RecentPayment[];
  recentUsageEvents: RecentUsageEvent[];
  recentAuditLogs: RecentAuditLog[];
};

export type AdminUserFilters = {
  q?: string;
  status?: string;
  role?: string;
  plan?: string;
  page?: number;
  pageSize?: number;
  sort?: "newest" | "oldest" | "active";
};

export type AdminUserList = {
  users: AdminUserRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type DailyTrend = {
  date: string;
  amount?: number;
  count?: number;
};

type RecentEvent = {
  id: string;
  type: "payment" | "user" | "push" | "unlock" | "audit";
  userEmail: string | null;
  message: string;
  createdAt: string;
  status?: string;
};

type DatedRow = { created_at?: string | null };
type UserLinkedRow = { user_id?: string | null };

export type AdminOverview = {
  users: number;
  activeUsers: number;
  admins: number;
  projectUnlocks: number;
  generatedProjects: number;
  totalPayments: number;
  successfulPayments: number;
  pendingPayments: number;
  failedPayments: number;
  refundedPayments: number;
  revenuePaise: number;
  averageRevenuePerUserPaise: number;
  newPayingUsers: number;
  auditEvents: number;
  revenueByDay: PaymentTrendPoint[];
  revenueByWeek: PaymentTrendPoint[];
  revenueByMonth: PaymentTrendPoint[];
  revenueByYear: PaymentTrendPoint[];
  newPayingUsersByDay: PaymentTrendPoint[];
  revenueByPlan: PlanRevenue[];
  subscriptionCounts: SubscriptionCount[];
  signupTrend: DailyTrend[];
  pushTrend: DailyTrend[];
  recentEvents: RecentEvent[];
};


export async function listAdminUsers(filters: AdminUserFilters = {}): Promise<AdminUserList> {
  const supabase = getSupabaseAdmin();
  const pageSize = Math.min(100, Math.max(10, filters.pageSize ?? 25));
  const page = Math.max(1, filters.page ?? 1);
  if (!supabase) return { users: [], total: 0, page, pageSize, totalPages: 1 };
  let query = supabase
    .from("app_users")
    .select("id, email, name, current_plan, is_admin, role, account_status, created_at, last_active_at, profile_picture_url", { count: "exact" });

  const term = safePostgrestSearchTerm(filters.q) ?? "";
  if (term) {
    query = query.or(`email.ilike.%${term}%,name.ilike.%${term}%,id.ilike.%${term}%`);
  }
  if (filters.status && ["active", "deactivated", "suspended", "banned"].includes(filters.status)) {
    query = query.eq("account_status", filters.status);
  }
  if (filters.role && ["user", "moderator", "admin"].includes(filters.role)) {
    query = query.eq("role", filters.role);
  }
  if (filters.plan && /^[a-z][a-z0-9_]{1,49}$/.test(filters.plan)) {
    query = query.eq("current_plan", filters.plan);
  }
  const sortColumn = filters.sort === "active" ? "last_active_at" : "created_at";
  query = query
    .order(sortColumn, { ascending: filters.sort === "oldest", nullsFirst: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  const primary = await query;
  let userRows = primary.data as Record<string, unknown>[] | null;
  let totalCount = primary.count;
  if (primary.error && isMissingSchemaError(primary.error)) {
    let fallbackQuery = supabase
      .from("app_users")
      .select("id, email, name, current_plan, is_admin, created_at", { count: "exact" });
    if (term) fallbackQuery = fallbackQuery.or(`email.ilike.%${term}%,name.ilike.%${term}%,id.ilike.%${term}%`);
    if (filters.plan && /^[a-z][a-z0-9_]{1,49}$/.test(filters.plan)) {
      fallbackQuery = fallbackQuery.eq("current_plan", filters.plan);
    }
    const fallback = await fallbackQuery
      .order("created_at", { ascending: filters.sort === "oldest" })
      .range((page - 1) * pageSize, page * pageSize - 1);
    userRows = fallback.data as Record<string, unknown>[] | null;
    totalCount = fallback.count;
    if (fallback.error) console.error("[admin-users] legacy list failed:", fallback.error.message);
  } else if (primary.error) {
    console.error("[admin-users] list failed:", primary.error.message);
  }
  if (!userRows) {
    return { users: [], total: 0, page, pageSize, totalPages: 1 };
  }
  const userIds = userRows.map((row) => String(row.id));
  const [github, unlocks, projects, payments, usage, details] = await Promise.all([
    countByUser("github_integrations", userIds, "github_username"),
    countByUser("project_unlocks", userIds),
    countByUser("generated_projects", userIds),
    countSuccessfulPaymentsByUser(userIds),
    countByUser("usage_events", userIds),
    listUserDetails(userIds),
  ]);

  const users = userRows.map((row) => {
    const userId = String(row.id);
    return {
      id: userId,
      email: row.email ? String(row.email) : null,
      name: row.name ? String(row.name) : null,
      currentPlan: String(row.current_plan ?? "free"),
      isAdmin: row.is_admin === true,
      role: String(row.role ?? (row.is_admin === true ? "admin" : "user")),
      accountStatus: String(row.account_status ?? "active"),
      createdAt: String(row.created_at),
      lastActiveAt: row.last_active_at ? String(row.last_active_at) : null,
      profilePictureUrl: row.profile_picture_url ? String(row.profile_picture_url) : null,
      githubUsername: github.get(userId)?.label ?? null,
      projectUnlocks: unlocks.get(userId)?.count ?? 0,
      generatedProjects: projects.get(userId)?.count ?? 0,
      payments: payments.get(userId)?.count ?? 0,
      usageEvents: usage.get(userId)?.count ?? 0,
      recentUnlocks: details.unlocks.get(userId) ?? [],
      recentProjects: details.projects.get(userId) ?? [],
      recentPayments: details.payments.get(userId) ?? [],
      recentUsageEvents: details.usage.get(userId) ?? [],
      recentAuditLogs: details.audit.get(userId) ?? [],
    };
  });
  const total = totalCount ?? users.length;
  return { users, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

async function listUserDetails(userIds: string[]): Promise<{
  unlocks: Map<string, RecentUnlock[]>;
  projects: Map<string, RecentProject[]>;
  payments: Map<string, RecentPayment[]>;
  usage: Map<string, RecentUsageEvent[]>;
  audit: Map<string, RecentAuditLog[]>;
}> {
  const supabase = getSupabaseAdmin();
  const empty = {
    unlocks: new Map<string, RecentUnlock[]>(),
    projects: new Map<string, RecentProject[]>(),
    payments: new Map<string, RecentPayment[]>(),
    usage: new Map<string, RecentUsageEvent[]>(),
    audit: new Map<string, RecentAuditLog[]>(),
  };
  if (!supabase || userIds.length === 0) return empty;

  const [unlockRows, projectRows, paymentRows, usageRows, auditRows] = await Promise.all([
    supabase
      .from("project_unlocks")
      .select("user_id, template_ref, amount, currency, source, created_at")
      .in("user_id", userIds)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("generated_projects")
      .select("user_id, template_ref, repo_name, repo_url, mock, created_at")
      .in("user_id", userIds)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("payments")
      .select("user_id, item_type, item_id, amount, currency, status, created_at")
      .in("user_id", userIds)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("usage_events")
      .select("user_id, feature, created_at")
      .in("user_id", userIds)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("admin_audit_logs")
      .select("admin_user_id, action, target_type, target_id, created_at")
      .in("target_id", userIds)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  if (unlockRows.error && !isMissingSchemaError(unlockRows.error)) {
    console.error("[admin-users] detail unlocks failed:", unlockRows.error.message);
  }
  if (projectRows.error && !isMissingSchemaError(projectRows.error)) {
    console.error("[admin-users] detail projects failed:", projectRows.error.message);
  }
  if (paymentRows.error && !isMissingSchemaError(paymentRows.error)) {
    console.error("[admin-users] detail payments failed:", paymentRows.error.message);
  }
  if (usageRows.error && !isMissingSchemaError(usageRows.error)) {
    console.error("[admin-users] detail usage failed:", usageRows.error.message);
  }
  if (auditRows.error && !isMissingSchemaError(auditRows.error)) {
    console.error("[admin-users] detail audit failed:", auditRows.error.message);
  }

  pushRecent(
    empty.unlocks,
    (unlockRows.data ?? []).map((row) => ({
      userId: String(row.user_id),
      value: {
        templateRef: String(row.template_ref),
        amount: Number(row.amount ?? 0),
        currency: String(row.currency ?? "INR"),
        source: String(row.source ?? "payment"),
        createdAt: String(row.created_at),
      },
    })),
  );
  pushRecent(
    empty.projects,
    (projectRows.data ?? []).map((row) => ({
      userId: String(row.user_id),
      value: {
        repoName: row.repo_name ? String(row.repo_name) : null,
        repoUrl: row.repo_url ? String(row.repo_url) : null,
        templateRef: row.template_ref ? String(row.template_ref) : null,
        mock: row.mock === true,
        createdAt: String(row.created_at),
      },
    })),
  );
  pushRecent(
    empty.payments,
    (paymentRows.data ?? []).map((row) => ({
      userId: String(row.user_id),
      value: {
        itemType: String(row.item_type ?? "plan"),
        itemId: row.item_id ? String(row.item_id) : null,
        amount: Number(row.amount ?? 0),
        currency: String(row.currency ?? "INR"),
        status: String(row.status ?? "created"),
        createdAt: String(row.created_at),
      },
    })),
  );
  pushRecent(
    empty.usage,
    (usageRows.data ?? []).map((row) => ({
      userId: String(row.user_id),
      value: {
        feature: String(row.feature),
        createdAt: String(row.created_at),
      },
    })),
  );
  pushRecent(
    empty.audit,
    (auditRows.data ?? []).map((row) => ({
      userId: String(row.target_id),
      value: {
        action: String(row.action),
        targetType: String(row.target_type),
        targetId: row.target_id ? String(row.target_id) : null,
        createdAt: String(row.created_at),
      },
    })),
  );

  return empty;
}

function pushRecent<T>(map: Map<string, T[]>, rows: { userId: string; value: T }[], limit = 5): void {
  for (const row of rows) {
    const current = map.get(row.userId) ?? [];
    if (current.length < limit) {
      current.push(row.value);
      map.set(row.userId, current);
    }
  }
}

async function countByUser(
  table: string,
  userIds: string[],
  labelColumn?: string,
): Promise<Map<string, { count: number; label: string | null }>> {
  const supabase = getSupabaseAdmin();
  const map = new Map<string, { count: number; label: string | null }>();
  if (!supabase || userIds.length === 0) return map;
  const columns = labelColumn ? `user_id, ${labelColumn}` : "user_id";
  const { data, error } = await supabase.from(table).select(columns).in("user_id", userIds).limit(5000);
  if (error || !data) {
    if (error && !isMissingSchemaError(error)) console.error(`[admin-users] count ${table} failed:`, error.message);
    return map;
  }
  const rows = data as unknown as Record<string, unknown>[];
  for (const row of rows) {
    const userId = String(row.user_id);
    const current = map.get(userId) ?? { count: 0, label: null };
    current.count += 1;
    if (labelColumn && row[labelColumn]) current.label = String(row[labelColumn]);
    map.set(userId, current);
  }
  return map;
}

export async function setUserAdminFlag(
  admin: AdminUser,
  targetUserId: string,
  isAdmin: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^[a-zA-Z0-9_:\-|]{3,200}$/.test(targetUserId)) {
    return { ok: false, error: "Target user id is not valid." };
  }
  if (admin.id === targetUserId && !isAdmin && !hasBootstrapAdminAccess(admin)) {
    return {
      ok: false,
      error: "You cannot remove your own admin access unless bootstrap env still grants you access.",
    };
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data: previous } = await supabase
    .from("app_users")
    .select("is_admin, role")
    .eq("id", targetUserId)
    .maybeSingle();
  const { error } = await supabase
    .from("app_users")
    .update({ is_admin: isAdmin, role: isAdmin ? "admin" : "user", updated_at: new Date().toISOString() })
    .eq("id", targetUserId);
  if (error) {
    console.error("[admin-users] admin flag update failed:", error.message);
    return { ok: false, error: "Could not update admin flag." };
  }
  await recordAdminAudit(admin.id, "user.admin_flag.updated", "user", targetUserId, {
    changes: {
      is_admin: { previous: previous?.is_admin ?? null, next: isAdmin },
      role: { previous: previous?.role ?? null, next: isAdmin ? "admin" : "user" },
    },
  });
  return { ok: true };
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const supabase = getSupabaseAdmin();
  const emptyTrend = (): DailyTrend[] => {
    const dates = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      dates.push({ date: d.toISOString().slice(0, 10), count: 0, amount: 0 });
    }
    return dates;
  };

  const fallback: AdminOverview = {
    users: 0,
    activeUsers: 0,
    admins: 0,
    projectUnlocks: 0,
    generatedProjects: 0,
    totalPayments: 0,
    successfulPayments: 0,
    pendingPayments: 0,
    failedPayments: 0,
    refundedPayments: 0,
    revenuePaise: 0,
    averageRevenuePerUserPaise: 0,
    newPayingUsers: 0,
    auditEvents: 0,
    revenueByDay: emptyTrend().map((row) => ({ date: row.date, count: 0, amount: 0 })),
    revenueByWeek: [],
    revenueByMonth: [],
    revenueByYear: [],
    newPayingUsersByDay: emptyTrend().map((row) => ({ date: row.date, count: 0, amount: 0 })),
    revenueByPlan: [],
    subscriptionCounts: [],
    signupTrend: emptyTrend(),
    pushTrend: emptyTrend(),
    recentEvents: [],
  };

  if (!supabase) return fallback;

  // Compute 14 days ago limit
  const fourteenDaysAgo = new Date();
  fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);
  const dateLimit = fourteenDaysAgo.toISOString();

  const [
    paymentAnalytics,
    users,
    admins,
    unlocks,
    projects,
    audit,
    recentUsers,
    recentProjects,
    recentUnlocks,
    recentAudits,
    trendUsers,
    trendPushes,
  ] = await Promise.all([
    getAdminPaymentAnalytics(),
    countTable("app_users"),
    countTable("app_users", "is_admin", true),
    countTable("project_unlocks"),
    countTable("generated_projects"),
    countTable("admin_audit_logs"),

    // Recent events for activity feed
    supabase.from("app_users").select("id, email, name, created_at").order("created_at", { ascending: false }).limit(10),
    supabase.from("generated_projects").select("id, user_id, repo_name, template_ref, created_at").order("created_at", { ascending: false }).limit(10),
    supabase.from("project_unlocks").select("id, user_id, template_ref, created_at").order("created_at", { ascending: false }).limit(10),
    supabase.from("admin_audit_logs").select("id, admin_user_id, action, target_type, created_at").order("created_at", { ascending: false }).limit(10),

    // Data for daily trends (since 14 days ago)
    supabase.from("app_users").select("created_at").gte("created_at", dateLimit).limit(5000),
    supabase.from("generated_projects").select("created_at").gte("created_at", dateLimit).limit(5000),
  ]);

  // 1. Build trend arrays
  const buildTrend = <T extends DatedRow>(
    rows: T[],
    getValue: (row: T) => { count?: number; amount?: number }
  ): DailyTrend[] => {
    const dates: string[] = [];
    const map = new Map<string, { count: number; amount: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const s = d.toISOString().slice(0, 10);
      dates.push(s);
      map.set(s, { count: 0, amount: 0 });
    }

    for (const r of rows) {
      const s = String(r.created_at || "").slice(0, 10);
      if (map.has(s)) {
        const curr = map.get(s)!;
        const v = getValue(r);
        if (v.count !== undefined) curr.count += v.count;
        if (v.amount !== undefined) curr.amount += v.amount;
      }
    }

    return dates.map((d) => ({
      date: d,
      count: map.get(d)!.count,
      amount: map.get(d)!.amount,
    }));
  };

  const signupTrend = buildTrend(trendUsers.data ?? [], () => ({ count: 1 }));
  const pushTrend = buildTrend(trendPushes.data ?? [], () => ({ count: 1 }));

  // 2. Fetch User Emails for the unified recent log to display friendly names
  const allUserIds = new Set<string>();
  const addIds = (list: UserLinkedRow[]) => list.forEach((r) => r.user_id && allUserIds.add(String(r.user_id)));
  addIds(recentProjects.data ?? []);
  addIds(recentUnlocks.data ?? []);

  const userIdList = [...allUserIds];
  const { data: usersInfo } = userIdList.length
    ? await supabase.from("app_users").select("id, email, name").in("id", userIdList)
    : { data: [] };

  const userMap = new Map<string, { email: string | null; name: string | null }>();
  (usersInfo ?? []).forEach((u) => {
    userMap.set(String(u.id), { email: u.email ? String(u.email) : null, name: u.name ? String(u.name) : null });
  });

  const getEmail = (userId: string) => userMap.get(userId)?.email ?? null;

  // 3. Combine and sort live feed events
  const combined: RecentEvent[] = [];

  for (const u of recentUsers.data ?? []) {
    combined.push({
      id: u.id,
      type: "user",
      userEmail: u.email,
      message: `User signed up: ${u.name || u.email || u.id}`,
      createdAt: u.created_at,
    });
  }

  for (const p of paymentAnalytics.payments.slice(0, 10)) {
    const amtStr = `Rs ${Math.round(p.amount / 100).toLocaleString("en-IN")}`;
    combined.push({
      id: p.id,
      type: "payment",
      userEmail: p.userEmail,
      message: `Payment ${p.lifecycleStatus}: ${amtStr} for ${p.itemLabel}`,
      createdAt: p.createdAt,
      status: p.lifecycleStatus,
    });
  }

  for (const gp of recentProjects.data ?? []) {
    const email = getEmail(String(gp.user_id));
    combined.push({
      id: gp.id,
      type: "push",
      userEmail: email,
      message: `Project pushed: ${gp.repo_name || gp.template_ref}`,
      createdAt: gp.created_at,
    });
  }

  for (const pu of recentUnlocks.data ?? []) {
    const email = getEmail(String(pu.user_id));
    combined.push({
      id: pu.id,
      type: "unlock",
      userEmail: email,
      message: `Project template unlocked: ${pu.template_ref}`,
      createdAt: pu.created_at,
    });
  }

  for (const al of recentAudits.data ?? []) {
    combined.push({
      id: al.id,
      type: "audit",
      userEmail: null,
      message: `Admin action: ${al.action} on ${al.target_type}`,
      createdAt: al.created_at,
    });
  }

  const recentEvents = combined
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 10);

  return {
    users,
    activeUsers: paymentAnalytics.subscriptionCounts
      .filter((plan) => plan.planId !== "free")
      .reduce((sum, plan) => sum + plan.count, 0),
    admins,
    projectUnlocks: unlocks,
    generatedProjects: projects,
    totalPayments: paymentAnalytics.summary.totalPayments,
    successfulPayments: paymentAnalytics.summary.successfulPayments,
    pendingPayments: paymentAnalytics.summary.pendingPayments,
    failedPayments: paymentAnalytics.summary.failedPayments,
    refundedPayments: paymentAnalytics.summary.refundedPayments,
    revenuePaise: paymentAnalytics.summary.totalRevenuePaise,
    averageRevenuePerUserPaise: paymentAnalytics.summary.averageRevenuePerUserPaise,
    newPayingUsers: paymentAnalytics.summary.newPayingUsers,
    auditEvents: audit,
    revenueByDay: paymentAnalytics.revenueByDay,
    revenueByWeek: paymentAnalytics.revenueByWeek,
    revenueByMonth: paymentAnalytics.revenueByMonth,
    revenueByYear: paymentAnalytics.revenueByYear,
    newPayingUsersByDay: paymentAnalytics.newPayingUsersByDay,
    revenueByPlan: paymentAnalytics.revenueByPlan,
    subscriptionCounts: paymentAnalytics.subscriptionCounts,
    signupTrend,
    pushTrend,
    recentEvents,
  };
}


async function countTable(table: string, eqColumn?: string, eqValue?: unknown): Promise<number> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return 0;
  let query = supabase.from(table).select("*", { count: "exact", head: true });
  if (eqColumn) query = query.eq(eqColumn, eqValue);
  const { count, error } = await query;
  if (error) {
    if (!isMissingSchemaError(error)) console.error(`[admin-users] count ${table} failed:`, error.message);
    return 0;
  }
  return count ?? 0;
}

async function countSuccessfulPaymentsByUser(
  userIds: string[],
): Promise<Map<string, { count: number; label: string | null }>> {
  const supabase = getSupabaseAdmin();
  const map = new Map<string, { count: number; label: string | null }>();
  if (!supabase || userIds.length === 0) return map;

  const { data, error } = await supabase
    .from("payments")
    .select("user_id, status, refund_id, refunded_at")
    .in("user_id", userIds)
    .limit(5000);

  if (error || !data) {
    if (error && !isMissingSchemaError(error)) {
      console.error("[admin-users] count successful payments failed:", error.message);
    }
    return map;
  }

  for (const row of data) {
    const status = classifyPaymentStatus(
      String(row.status ?? "created"),
      row.refund_id ? String(row.refund_id) : null,
      row.refunded_at ? String(row.refunded_at) : null,
    );
    if (status !== "successful") continue;

    const userId = String(row.user_id);
    const current = map.get(userId) ?? { count: 0, label: null };
    current.count += 1;
    map.set(userId, current);
  }

  return map;
}
