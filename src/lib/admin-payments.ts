import "server-only";
import { PLAN_LABEL, type Plan } from "./plans";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export const SUCCESSFUL_PAYMENT_STATUSES = new Set(["paid", "captured", "completed", "success", "successful"]);
const PENDING_PAYMENT_STATUSES = new Set(["created", "pending", "authorized", "attempted"]);
const FAILED_PAYMENT_STATUSES = new Set(["failed", "expired"]);
const CANCELLED_PAYMENT_STATUSES = new Set(["cancelled", "canceled"]);

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const FETCH_PAGE_SIZE = 1000;
const PAYMENT_BASE_SELECT = "id, user_id, plan_id, item_type, item_id, template_ref, admin_template_id, provider, razorpay_order_id, razorpay_payment_id, amount, currency, status, refund_id, refunded_at, metadata, created_at";
const PAYMENT_OPERATIONS_SELECT = "id, invoice_number, payment_method, billing_cycle, auto_renew, tax_amount, discount_amount, coupon_code, final_amount, proof_path, receipt_url, verification_status, verification_notes, internal_notes, gateway_response, verified_by, verified_at";

export type PaymentLifecycleStatus = "successful" | "pending" | "failed" | "cancelled" | "refunded";

export type AdminPaymentSourceRow = {
  id?: unknown;
  user_id?: unknown;
  plan_id?: unknown;
  item_type?: unknown;
  item_id?: unknown;
  template_ref?: unknown;
  admin_template_id?: unknown;
  provider?: unknown;
  razorpay_order_id?: unknown;
  razorpay_payment_id?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
  refund_id?: unknown;
  refunded_at?: unknown;
  invoice_number?: unknown;
  payment_method?: unknown;
  billing_cycle?: unknown;
  auto_renew?: unknown;
  tax_amount?: unknown;
  discount_amount?: unknown;
  coupon_code?: unknown;
  final_amount?: unknown;
  proof_path?: unknown;
  receipt_url?: unknown;
  verification_status?: unknown;
  verification_notes?: unknown;
  internal_notes?: unknown;
  gateway_response?: unknown;
  verified_by?: unknown;
  verified_at?: unknown;
  metadata?: unknown;
  created_at?: unknown;
  phone?: unknown;
  account_status?: unknown;
  subscription_status?: unknown;
  plan_started_at?: unknown;
  plan_expires_at?: unknown;
  plan_renewal_at?: unknown;
  subscription_metadata?: unknown;
};

export type AdminPaymentUserSourceRow = {
  id?: unknown;
  email?: unknown;
  name?: unknown;
  phone?: unknown;
  current_plan?: unknown;
  account_status?: unknown;
  subscription_status?: unknown;
  plan_started_at?: unknown;
  plan_expires_at?: unknown;
  plan_renewal_at?: unknown;
  subscription_metadata?: unknown;
  is_admin?: unknown;
  created_at?: unknown;
};

export type AdminPaymentRow = {
  id: string;
  userId: string;
  userEmail: string | null;
  userName: string | null;
  userCurrentPlan: string;
  userPhone: string | null;
  userAccountStatus: string;
  userSubscriptionStatus: string;
  planStartedAt: string | null;
  planExpiresAt: string | null;
  planRenewalAt: string | null;
  planId: string | null;
  planLabel: string;
  itemType: string;
  itemId: string | null;
  itemLabel: string;
  templateRef: string | null;
  adminTemplateId: string | null;
  amount: number;
  taxAmount: number;
  discountAmount: number;
  finalAmount: number;
  couponCode: string | null;
  currency: string;
  status: string;
  lifecycleStatus: PaymentLifecycleStatus;
  successful: boolean;
  provider: string;
  paymentMethod: string;
  invoiceNumber: string;
  billingCycle: string;
  autoRenew: boolean;
  transactionId: string;
  orderId: string | null;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  refundId: string | null;
  refundedAt: string | null;
  proofPath: string | null;
  proofUrl: string | null;
  receiptUrl: string | null;
  verificationStatus: string;
  verificationNotes: string | null;
  internalNotes: string | null;
  gatewayResponse: Record<string, unknown>;
  verifiedBy: string | null;
  verifiedAt: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type AdminPaymentSummary = {
  totalPayments: number;
  successfulPayments: number;
  pendingPayments: number;
  failedPayments: number;
  cancelledPayments: number;
  refundedPayments: number;
  totalRevenuePaise: number;
  todayRevenuePaise: number;
  monthlyRevenuePaise: number;
  annualRevenuePaise: number;
  averageOrderValuePaise: number;
  paymentSuccessRate: number;
  activeSubscriptions: number;
  expiringSubscriptions: number;
  renewalsDueToday: number;
  trialSubscriptions: number;
  pastDueSubscriptions: number;
  cancelledSubscriptions: number;
  expiredSubscriptions: number;
  subscriptionChurnRate: number;
  averageRevenuePerUserPaise: number;
  newPayingUsers: number;
};

export type PaymentTrendPoint = {
  date: string;
  amount: number;
  count: number;
};

export type PlanRevenue = {
  planId: string;
  label: string;
  amount: number;
  count: number;
};

export type SubscriptionCount = {
  planId: string;
  label: string;
  count: number;
};

export type GatewayRevenue = {
  gateway: string;
  amount: number;
  count: number;
};

export type AdminPaymentAnalytics = {
  payments: AdminPaymentRow[];
  summary: AdminPaymentSummary;
  revenueByDay: PaymentTrendPoint[];
  revenueByWeek: PaymentTrendPoint[];
  revenueByMonth: PaymentTrendPoint[];
  revenueByYear: PaymentTrendPoint[];
  newPayingUsersByDay: PaymentTrendPoint[];
  revenueByPlan: PlanRevenue[];
  revenueByGateway: GatewayRevenue[];
  subscriptionCounts: SubscriptionCount[];
};

export type AdminPaymentListFilters = {
  q?: string;
  status?: string;
  plan?: string;
  itemType?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
};

export type AdminPaymentListResult = {
  rows: AdminPaymentRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  summary: AdminPaymentSummary;
  analytics: Omit<AdminPaymentAnalytics, "payments">;
  generatedAt: string;
};

type UserLookup = Map<string, AdminPaymentUserSourceRow>;

export async function getAdminPaymentAnalytics(): Promise<AdminPaymentAnalytics> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return emptyAnalytics();

  const [paymentRows, userRows] = await Promise.all([
    fetchAllPaymentRows(),
    fetchAllUserRows(),
  ]);

  return buildAdminPaymentAnalytics(paymentRows, userRows);
}

export async function getAdminPaymentById(paymentId: string): Promise<AdminPaymentRow | null> {
  if (!/^[a-f0-9-]{20,50}$/i.test(paymentId)) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase.from("payments").select(PAYMENT_BASE_SELECT).eq("id", paymentId).maybeSingle();
  if (error || !data) return null;
  const { data: user } = await supabase.from("app_users").select("id, email, name, current_plan, is_admin, created_at").eq("id", data.user_id).maybeSingle();
  const normalized = normalizeAdminPaymentRows([data], new Map(user ? [[String(user.id), user]] : []));
  return (await enrichPaymentRows(normalized))[0] ?? null;
}

export async function listAdminPayments(filters: AdminPaymentListFilters = {}): Promise<AdminPaymentListResult> {
  const analytics = await getAdminPaymentAnalytics();
  const q = (filters.q ?? "").trim().toLowerCase();
  const status = (filters.status ?? "all").trim().toLowerCase();
  const plan = (filters.plan ?? "all").trim().toLowerCase();
  const itemType = (filters.itemType ?? "all").trim().toLowerCase();
  const sort = (filters.sort ?? "created_desc").trim().toLowerCase();
  const pageSize = clampPositiveInteger(filters.pageSize, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  const page = clampPositiveInteger(filters.page, 1, 100000);

  let rows = analytics.payments.filter((payment) => {
    if (status !== "all" && payment.lifecycleStatus !== status) return false;
    if (itemType !== "all" && payment.itemType.toLowerCase() !== itemType) return false;
    if (plan !== "all") {
      const planValue = payment.planId ?? payment.itemType;
      if (planValue.toLowerCase() !== plan) return false;
    }
    if (q && !paymentSearchText(payment).includes(q)) return false;
    return true;
  });

  rows = sortPayments(rows, sort);
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * pageSize;

  const pageRows = await enrichPaymentRows(rows.slice(start, start + pageSize));
  return {
    rows: pageRows,
    total,
    page: safePage,
    pageSize,
    pageCount,
    summary: analytics.summary,
    analytics: {
      summary: analytics.summary,
      revenueByDay: analytics.revenueByDay,
      revenueByWeek: analytics.revenueByWeek,
      revenueByMonth: analytics.revenueByMonth,
      revenueByYear: analytics.revenueByYear,
      newPayingUsersByDay: analytics.newPayingUsersByDay,
      revenueByPlan: analytics.revenueByPlan,
      revenueByGateway: analytics.revenueByGateway,
      subscriptionCounts: analytics.subscriptionCounts,
    },
    generatedAt: new Date().toISOString(),
  };
}

export function buildAdminPaymentAnalytics(
  paymentRows: AdminPaymentSourceRow[],
  userRows: AdminPaymentUserSourceRow[],
): AdminPaymentAnalytics {
  const userLookup = new Map(userRows.map((row) => [String(row.id), row]));
  const payments = normalizeAdminPaymentRows(paymentRows, userLookup);
  const successful = payments.filter((payment) => payment.successful);
  const totalUsers = userRows.length;
  const now = new Date();
  const startToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).getTime();
  const startMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const startYear = Date.UTC(now.getUTCFullYear(), 0, 1);
  const endToday = startToday + 86_400_000;
  const activeSubscriptions = userRows.filter((row) => isActiveSubscription(row, now.getTime()));
  const paidSubscriptionUsers = userRows.filter((row) => String(row.current_plan ?? "free") !== "free");
  const subscriptionStatusCount = (status: string) => userRows.filter((row) => String(row.subscription_status ?? "inactive") === status).length;
  const cancelledSubscriptions = subscriptionStatusCount("cancelled");
  const expiredSubscriptions = subscriptionStatusCount("expired");
  const firstSuccessfulPaymentByUser = new Map<string, AdminPaymentRow>();

  for (const payment of successful) {
    const existing = firstSuccessfulPaymentByUser.get(payment.userId);
    if (!existing || dateMs(payment.createdAt) < dateMs(existing.createdAt)) {
      firstSuccessfulPaymentByUser.set(payment.userId, payment);
    }
  }

  return {
    payments,
    summary: {
      totalPayments: payments.length,
      successfulPayments: successful.length,
      pendingPayments: payments.filter((payment) => payment.lifecycleStatus === "pending").length,
      failedPayments: payments.filter((payment) => payment.lifecycleStatus === "failed").length,
      cancelledPayments: payments.filter((payment) => payment.lifecycleStatus === "cancelled").length,
      refundedPayments: payments.filter((payment) => payment.lifecycleStatus === "refunded").length,
      totalRevenuePaise: successful.reduce((sum, payment) => sum + payment.finalAmount, 0),
      todayRevenuePaise: sumPaymentsSince(successful, startToday),
      monthlyRevenuePaise: sumPaymentsSince(successful, startMonth),
      annualRevenuePaise: sumPaymentsSince(successful, startYear),
      averageOrderValuePaise: successful.length
        ? Math.round(successful.reduce((sum, payment) => sum + payment.finalAmount, 0) / successful.length)
        : 0,
      paymentSuccessRate: payments.length ? (successful.length / payments.length) * 100 : 0,
      activeSubscriptions: activeSubscriptions.length,
      expiringSubscriptions: activeSubscriptions.filter((row) => {
        const expiry = dateMs(String(row.plan_expires_at ?? ""));
        return expiry >= now.getTime() && expiry <= now.getTime() + 30 * 86_400_000;
      }).length,
      renewalsDueToday: userRows.filter((row) => {
        const renewal = dateMs(String(row.plan_renewal_at ?? ""));
        return renewal >= startToday && renewal < endToday;
      }).length,
      trialSubscriptions: subscriptionStatusCount("trial"),
      pastDueSubscriptions: subscriptionStatusCount("past_due"),
      cancelledSubscriptions,
      expiredSubscriptions,
      subscriptionChurnRate: paidSubscriptionUsers.length
        ? ((cancelledSubscriptions + expiredSubscriptions) / paidSubscriptionUsers.length) * 100
        : 0,
      averageRevenuePerUserPaise: totalUsers > 0
        ? Math.round(successful.reduce((sum, payment) => sum + payment.finalAmount, 0) / totalUsers)
        : 0,
      newPayingUsers: firstSuccessfulPaymentByUser.size,
    },
    revenueByDay: buildRevenueTrend(successful, "day", 14),
    revenueByWeek: buildRevenueTrend(successful, "week", 12),
    revenueByMonth: buildRevenueTrend(successful, "month", 12),
    revenueByYear: buildRevenueTrend(successful, "year", 5),
    newPayingUsersByDay: buildNewPayingUsersTrend([...firstSuccessfulPaymentByUser.values()], 14),
    revenueByPlan: buildRevenueByPlan(successful),
    revenueByGateway: buildRevenueByGateway(successful),
    subscriptionCounts: buildSubscriptionCounts(userRows),
  };
}

export function normalizeAdminPaymentRows(
  rows: AdminPaymentSourceRow[],
  users: UserLookup,
): AdminPaymentRow[] {
  return rows.map((row) => {
    const userId = String(row.user_id ?? "");
    const user = users.get(userId);
    const metadata = normalizeMetadata(row.metadata);
    const status = String(row.status ?? "created").toLowerCase();
    const refundId = row.refund_id ? String(row.refund_id) : null;
    const refundedAt = row.refunded_at ? String(row.refunded_at) : null;
    const lifecycleStatus = classifyPaymentStatus(status, refundId, refundedAt);
    const itemType = String(row.item_type ?? "plan");
    const planId = row.plan_id ? String(row.plan_id) : itemType === "plan" && row.item_id ? String(row.item_id) : null;
    const provider = String(row.provider ?? "razorpay");
    const razorpayOrderId = row.razorpay_order_id ? String(row.razorpay_order_id) : null;
    const razorpayPaymentId = row.razorpay_payment_id ? String(row.razorpay_payment_id) : null;

    return {
      id: String(row.id ?? ""),
      userId,
      userEmail: user?.email ? String(user.email) : null,
      userName: user?.name ? String(user.name) : null,
      userCurrentPlan: user?.current_plan ? String(user.current_plan) : "free",
      userPhone: user?.phone ? String(user.phone) : null,
      userAccountStatus: String(user?.account_status ?? "active"),
      userSubscriptionStatus: String(user?.subscription_status ?? (user?.current_plan && user.current_plan !== "free" ? "active" : "inactive")),
      planStartedAt: user?.plan_started_at ? String(user.plan_started_at) : null,
      planExpiresAt: user?.plan_expires_at ? String(user.plan_expires_at) : null,
      planRenewalAt: user?.plan_renewal_at ? String(user.plan_renewal_at) : null,
      planId,
      planLabel: readMetadataString(metadata, ["planLabel"]) ?? getPlanLabel(planId, itemType),
      itemType,
      itemId: row.item_id ? String(row.item_id) : null,
      itemLabel: getItemLabel(itemType, planId, metadata),
      templateRef: row.template_ref ? String(row.template_ref) : null,
      adminTemplateId: row.admin_template_id ? String(row.admin_template_id) : null,
      amount: Number(row.amount ?? 0) || 0,
      taxAmount: Number(row.tax_amount ?? metadata.taxAmount ?? 0) || 0,
      discountAmount: Number(row.discount_amount ?? metadata.discountAmount ?? 0) || 0,
      finalAmount: Number(row.final_amount ?? row.amount ?? 0) || 0,
      couponCode: row.coupon_code ? String(row.coupon_code) : readMetadataString(metadata, ["couponCode", "coupon"]),
      currency: String(row.currency ?? "INR").toUpperCase(),
      status,
      lifecycleStatus,
      successful: lifecycleStatus === "successful",
      provider,
      paymentMethod: row.payment_method ? String(row.payment_method) : readMetadataString(metadata, ["payment_method", "method", "paymentMethod"]) ?? provider,
      invoiceNumber: row.invoice_number ? String(row.invoice_number) : `TL-${String(row.id ?? "").replaceAll("-", "").slice(0, 12).toUpperCase()}`,
      billingCycle: row.billing_cycle ? String(row.billing_cycle) : readMetadataString(metadata, ["billingPeriod", "billing_cycle"]) ?? "one_time",
      autoRenew: row.auto_renew === true || metadata.autoRenew === true,
      transactionId: razorpayPaymentId ?? readMetadataString(metadata, ["transaction_id", "transactionId"]) ?? String(row.id ?? ""),
      orderId: razorpayOrderId,
      razorpayOrderId,
      razorpayPaymentId,
      refundId,
      refundedAt,
      proofPath: row.proof_path ? String(row.proof_path) : null,
      proofUrl: null,
      receiptUrl: row.receipt_url ? String(row.receipt_url) : readMetadataString(metadata, ["receiptUrl", "receipt_url"]),
      verificationStatus: String(row.verification_status ?? "not_required"),
      verificationNotes: row.verification_notes ? String(row.verification_notes) : null,
      internalNotes: row.internal_notes ? String(row.internal_notes) : null,
      gatewayResponse: normalizeMetadata(row.gateway_response),
      verifiedBy: row.verified_by ? String(row.verified_by) : null,
      verifiedAt: row.verified_at ? String(row.verified_at) : null,
      metadata,
      createdAt: String(row.created_at ?? new Date(0).toISOString()),
    };
  });
}

export function classifyPaymentStatus(
  status: string,
  refundId?: string | null,
  refundedAt?: string | null,
): PaymentLifecycleStatus {
  const normalized = status.toLowerCase();
  if (refundId || refundedAt || normalized === "refunded") return "refunded";
  if (SUCCESSFUL_PAYMENT_STATUSES.has(normalized)) return "successful";
  if (CANCELLED_PAYMENT_STATUSES.has(normalized)) return "cancelled";
  if (FAILED_PAYMENT_STATUSES.has(normalized)) return "failed";
  if (PENDING_PAYMENT_STATUSES.has(normalized)) return "pending";
  return "pending";
}

export function moneyFromPaise(amount: number, currency: string): string {
  if (currency.toUpperCase() === "INR") return `Rs ${Math.round(amount / 100).toLocaleString("en-IN")}`;
  return `${currency.toUpperCase()} ${(amount / 100).toFixed(2)}`;
}

async function fetchAllPaymentRows(): Promise<AdminPaymentSourceRow[]> {
  const detailed = await fetchAllRows<AdminPaymentSourceRow>((from, to) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new Error("Supabase is not configured.");
    return supabase
      .from("payments")
      .select(`${PAYMENT_BASE_SELECT}, final_amount, tax_amount, discount_amount, invoice_number, payment_method, billing_cycle, auto_renew, coupon_code, receipt_url, verification_status`)
      .order("created_at", { ascending: false })
      .range(from, to);
  }, "payments");
  if (detailed.length) return detailed;
  return fetchAllRows<AdminPaymentSourceRow>((from, to) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new Error("Supabase is not configured.");
    return supabase.from("payments").select(PAYMENT_BASE_SELECT).order("created_at", { ascending: false }).range(from, to);
  }, "payments");
}

async function fetchAllUserRows(): Promise<AdminPaymentUserSourceRow[]> {
  const detailed = await fetchAllRows<AdminPaymentUserSourceRow>((from, to) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new Error("Supabase is not configured.");
    return supabase
      .from("app_users")
      .select("id, email, name, phone, current_plan, account_status, subscription_status, plan_started_at, plan_expires_at, plan_renewal_at, subscription_metadata, is_admin, created_at")
      .order("created_at", { ascending: false })
      .range(from, to);
  }, "app_users");
  if (detailed.length) return detailed;
  return fetchAllRows<AdminPaymentUserSourceRow>((from, to) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new Error("Supabase is not configured.");
    return supabase.from("app_users").select("id, email, name, current_plan, is_admin, created_at").order("created_at", { ascending: false }).range(from, to);
  }, "app_users");
}

async function enrichPaymentRows(rows: AdminPaymentRow[]): Promise<AdminPaymentRow[]> {
  if (!rows.length) return rows;
  const supabase = getSupabaseAdmin();
  if (!supabase) return rows;
  const paymentIds = rows.map((row) => row.id);
  const userIds = [...new Set(rows.map((row) => row.userId).filter(Boolean))];
  const [paymentResult, userResult] = await Promise.all([
    supabase.from("payments").select(PAYMENT_OPERATIONS_SELECT).in("id", paymentIds),
    userIds.length
      ? supabase.from("app_users").select("id, phone, account_status, subscription_status, plan_started_at, plan_expires_at, plan_renewal_at, subscription_metadata").in("id", userIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const paymentMap = new Map((paymentResult.data ?? []).map((row) => [String(row.id), row]));
  const userMap = new Map((userResult.data ?? []).map((row) => [String(row.id), row]));
  const proofPaths = [...new Set((paymentResult.data ?? []).map((row) => row.proof_path ? String(row.proof_path) : "").filter(Boolean))];
  const proofMap = new Map<string, string>();
  if (proofPaths.length) {
    const { data } = await supabase.storage.from("payment-proofs").createSignedUrls(proofPaths, 3600);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) proofMap.set(item.path, item.signedUrl);
    }
  }
  return rows.map((row) => {
    const payment = paymentMap.get(row.id);
    const user = userMap.get(row.userId);
    if (!payment && !user) return row;
    const proofPath = payment?.proof_path ? String(payment.proof_path) : row.proofPath;
    return {
      ...row,
      userPhone: user?.phone ? String(user.phone) : row.userPhone,
      userAccountStatus: String(user?.account_status ?? row.userAccountStatus),
      userSubscriptionStatus: String(user?.subscription_status ?? row.userSubscriptionStatus),
      planStartedAt: user?.plan_started_at ? String(user.plan_started_at) : row.planStartedAt,
      planExpiresAt: user?.plan_expires_at ? String(user.plan_expires_at) : row.planExpiresAt,
      planRenewalAt: user?.plan_renewal_at ? String(user.plan_renewal_at) : row.planRenewalAt,
      invoiceNumber: payment?.invoice_number ? String(payment.invoice_number) : row.invoiceNumber,
      paymentMethod: payment?.payment_method ? String(payment.payment_method) : row.paymentMethod,
      billingCycle: payment?.billing_cycle ? String(payment.billing_cycle) : row.billingCycle,
      autoRenew: payment?.auto_renew === true || row.autoRenew,
      taxAmount: Number(payment?.tax_amount ?? row.taxAmount) || 0,
      discountAmount: Number(payment?.discount_amount ?? row.discountAmount) || 0,
      finalAmount: Number(payment?.final_amount ?? row.finalAmount) || row.amount,
      couponCode: payment?.coupon_code ? String(payment.coupon_code) : row.couponCode,
      proofPath,
      proofUrl: proofPath ? proofMap.get(proofPath) ?? null : null,
      receiptUrl: payment?.receipt_url ? String(payment.receipt_url) : row.receiptUrl,
      verificationStatus: String(payment?.verification_status ?? row.verificationStatus),
      verificationNotes: payment?.verification_notes ? String(payment.verification_notes) : row.verificationNotes,
      internalNotes: payment?.internal_notes ? String(payment.internal_notes) : row.internalNotes,
      gatewayResponse: normalizeMetadata(payment?.gateway_response ?? row.gatewayResponse),
      verifiedBy: payment?.verified_by ? String(payment.verified_by) : row.verifiedBy,
      verifiedAt: payment?.verified_at ? String(payment.verified_at) : row.verifiedAt,
    };
  });
}

async function fetchAllRows<T>(
  query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message?: string } | null }>,
  label: string,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += FETCH_PAGE_SIZE) {
    const to = from + FETCH_PAGE_SIZE - 1;
    const { data, error } = await query(from, to);
    if (error || !data) {
      if (error && !isMissingSchemaError(error)) console.error(`[admin-payments] list ${label} failed:`, error.message);
      return rows;
    }
    rows.push(...(data as T[]));
    if (data.length < FETCH_PAGE_SIZE) break;
  }
  return rows;
}

function buildRevenueTrend(payments: AdminPaymentRow[], bucket: "day" | "week" | "month" | "year", buckets: number) {
  const keys = recentBucketKeys(bucket, buckets);
  const map = new Map(keys.map((key) => [key, { date: key, amount: 0, count: 0 }]));
  for (const payment of payments) {
    const key = bucketKey(payment.createdAt, bucket);
    const current = map.get(key);
    if (!current) continue;
    current.amount += payment.finalAmount;
    current.count += 1;
  }
  return keys.map((key) => map.get(key)!);
}

function buildNewPayingUsersTrend(payments: AdminPaymentRow[], buckets: number): PaymentTrendPoint[] {
  const keys = recentBucketKeys("day", buckets);
  const map = new Map(keys.map((key) => [key, { date: key, amount: 0, count: 0 }]));
  for (const payment of payments) {
    const key = bucketKey(payment.createdAt, "day");
    const current = map.get(key);
    if (current) current.count += 1;
  }
  return keys.map((key) => map.get(key)!);
}

function buildRevenueByPlan(payments: AdminPaymentRow[]): PlanRevenue[] {
  const map = new Map<string, PlanRevenue>();
  for (const payment of payments) {
    const key = payment.planId ?? payment.itemType;
    const current = map.get(key) ?? {
      planId: key,
      label: payment.planLabel,
      amount: 0,
      count: 0,
    };
    current.amount += payment.finalAmount;
    current.count += 1;
    map.set(key, current);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount || b.count - a.count);
}

function buildRevenueByGateway(payments: AdminPaymentRow[]): GatewayRevenue[] {
  const map = new Map<string, GatewayRevenue>();
  for (const payment of payments) {
    const current = map.get(payment.provider) ?? { gateway: payment.provider, amount: 0, count: 0 };
    current.amount += payment.finalAmount;
    current.count += 1;
    map.set(payment.provider, current);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount || b.count - a.count);
}

function sumPaymentsSince(payments: AdminPaymentRow[], start: number): number {
  return payments.reduce((sum, payment) => dateMs(payment.createdAt) >= start ? sum + payment.finalAmount : sum, 0);
}

function isActiveSubscription(user: AdminPaymentUserSourceRow, now: number): boolean {
  const plan = String(user.current_plan ?? "free");
  const status = String(user.subscription_status ?? (plan === "free" ? "inactive" : "active"));
  const expiry = user.plan_expires_at ? dateMs(String(user.plan_expires_at)) : null;
  return plan !== "free" && (status === "active" || status === "trial") && (!expiry || expiry > now);
}

function buildSubscriptionCounts(users: AdminPaymentUserSourceRow[]): SubscriptionCount[] {
  const map = new Map<string, SubscriptionCount>();
  for (const user of users) {
    const planId = String(user.current_plan ?? "free");
    const current = map.get(planId) ?? {
      planId,
      label: getPlanLabel(planId, "plan"),
      count: 0,
    };
    current.count += 1;
    map.set(planId, current);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function recentBucketKeys(bucket: "day" | "week" | "month" | "year", count: number): string[] {
  const now = new Date();
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(now);
    if (bucket === "day") date.setDate(date.getDate() - i);
    if (bucket === "week") date.setDate(date.getDate() - i * 7);
    if (bucket === "month") date.setMonth(date.getMonth() - i);
    if (bucket === "year") date.setFullYear(date.getFullYear() - i);
    keys.push(bucketKey(date.toISOString(), bucket));
  }
  return keys;
}

function bucketKey(value: string, bucket: "day" | "week" | "month" | "year"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown";
  if (bucket === "year") return String(date.getUTCFullYear());
  if (bucket === "month") return date.toISOString().slice(0, 7);
  if (bucket === "week") return `${date.getUTCFullYear()}-W${String(weekNumber(date)).padStart(2, "0")}`;
  return date.toISOString().slice(0, 10);
}

function weekNumber(date: Date): number {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNumber = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNumber);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function normalizeMetadata(metadata: unknown): Record<string, unknown> {
  return metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? (metadata as Record<string, unknown>)
    : {};
}

function getPlanLabel(planId: string | null, itemType: string): string {
  if (!planId) return itemType === "project_unlock" ? "Project unlock" : "Unassigned";
  return PLAN_LABEL[planId as Plan] ?? humanize(planId);
}

function getItemLabel(itemType: string, planId: string | null, metadata: Record<string, unknown>): string {
  const title = readMetadataString(metadata, ["title", "itemLabel", "planLabel"]);
  if (title) return title;
  if (itemType === "plan") return getPlanLabel(planId, itemType);
  return humanize(itemType);
}

function readMetadataString(metadata: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function sortPayments(rows: AdminPaymentRow[], sort: string): AdminPaymentRow[] {
  const sorted = [...rows];
  sorted.sort((a, b) => {
    if (sort === "created_asc") return dateMs(a.createdAt) - dateMs(b.createdAt);
    if (sort === "amount_desc") return b.amount - a.amount || dateMs(b.createdAt) - dateMs(a.createdAt);
    if (sort === "amount_asc") return a.amount - b.amount || dateMs(b.createdAt) - dateMs(a.createdAt);
    if (sort === "user_asc") return (a.userEmail ?? a.userName ?? a.userId).localeCompare(b.userEmail ?? b.userName ?? b.userId);
    return dateMs(b.createdAt) - dateMs(a.createdAt);
  });
  return sorted;
}

function paymentSearchText(payment: AdminPaymentRow): string {
  return [
    payment.id,
    payment.userName,
    payment.userEmail,
    payment.userId,
    payment.planLabel,
    payment.itemLabel,
    payment.itemId,
    payment.templateRef,
    payment.transactionId,
    payment.orderId,
    payment.invoiceNumber,
    payment.couponCode,
    payment.status,
    payment.provider,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function clampPositiveInteger(value: unknown, fallback: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(Math.floor(parsed), max);
}

function dateMs(value: string): number {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function humanize(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

function emptyAnalytics(): AdminPaymentAnalytics {
  return buildAdminPaymentAnalytics([], []);
}
