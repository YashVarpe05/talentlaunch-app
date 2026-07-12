import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { Download, ExternalLink, FileCheck2, RefreshCw } from "lucide-react";
import { AdminCharts } from "@/components/admin/admin-charts";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { getCurrentAdmin } from "@/lib/admin";
import {
  getPaymentOperationsData,
  type NotificationTemplate,
  type PaymentOperationsData,
  type ReminderRule,
  type SubscriptionTimelineEvent,
} from "@/lib/admin-payment-operations";
import { type AdminPaymentRow, listAdminPayments, moneyFromPaise } from "@/lib/admin-payments";
import { listSubscriptionPlans } from "@/lib/pricing";
import {
  paymentOperationAction,
  refreshPaymentGatewayAction,
  refundPaymentAction,
  runRemindersAction,
  saveNotificationTemplateAction,
  saveReminderRuleAction,
  updatePaymentSubscriptionAction,
  uploadPaymentProofAction,
} from "./actions";

type PaymentSearchParams = {
  q?: string;
  status?: string;
  plan?: string;
  itemType?: string;
  sort?: string;
  page?: string;
  pageSize?: string;
  updated?: string;
  error?: string;
};

type Plans = Awaited<ReturnType<typeof listSubscriptionPlans>>;

export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<PaymentSearchParams> }) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;

  const params = await searchParams;
  const [paymentList, configuredPlans] = await Promise.all([
    listAdminPayments({
      q: params.q,
      status: params.status,
      plan: params.plan,
      itemType: params.itemType,
      sort: params.sort,
      page: Number(params.page ?? 1),
      pageSize: Number(params.pageSize ?? 25),
    }),
    listSubscriptionPlans({ includeInactive: true }),
  ]);
  const operations = await getPaymentOperationsData([...new Set(paymentList.rows.map((row) => row.userId))]);
  const summary = paymentList.summary;
  const message = params.error ?? params.updated;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Payments</h2>
          <p className="mt-1 text-sm text-foreground/50">Live revenue, subscriptions, payment verification, and renewal operations.</p>
        </div>
        <Link href="/dashboard/admin" className="rounded-lg border border-white/10 px-4 py-2 text-sm text-foreground/60 hover:bg-white/5">
          Back to overview
        </Link>
      </div>

      {message && (
        <p className={`mt-4 rounded-lg border px-4 py-2 text-sm ${params.error ? "border-rose-500/30 bg-rose-500/10 text-rose-300" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-300"}`}>
          {message}
        </p>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total revenue" value={moneyFromPaise(summary.totalRevenuePaise, "INR")} detail="Successful payments only" />
        <SummaryCard label="Revenue today" value={moneyFromPaise(summary.todayRevenuePaise, "INR")} detail="Current UTC day" />
        <SummaryCard label="Revenue this month" value={moneyFromPaise(summary.monthlyRevenuePaise, "INR")} detail="Current calendar month" />
        <SummaryCard label="Revenue this year" value={moneyFromPaise(summary.annualRevenuePaise, "INR")} detail="Current calendar year" />
        <SummaryCard label="Successful" value={summary.successfulPayments.toLocaleString("en-IN")} detail={`${summary.paymentSuccessRate.toFixed(1)}% success rate`} />
        <SummaryCard label="Pending" value={summary.pendingPayments.toLocaleString("en-IN")} detail={`${summary.failedPayments} failed, ${summary.cancelledPayments} cancelled`} />
        <SummaryCard label="Active subscriptions" value={summary.activeSubscriptions.toLocaleString("en-IN")} detail={`${summary.expiringSubscriptions} expire within 30 days`} />
        <SummaryCard label="Average order" value={moneyFromPaise(summary.averageOrderValuePaise, "INR")} detail={`${summary.renewalsDueToday} renewals due today`} />
      </div>

      <div className="mt-6">
        <AdminCharts
          revenueByDay={paymentList.analytics.revenueByDay}
          revenueByWeek={paymentList.analytics.revenueByWeek}
          revenueByMonth={paymentList.analytics.revenueByMonth}
          revenueByYear={paymentList.analytics.revenueByYear}
          newPayingUsersByDay={paymentList.analytics.newPayingUsersByDay}
          revenueByPlan={paymentList.analytics.revenueByPlan}
          subscriptionCounts={paymentList.analytics.subscriptionCounts}
          signupTrend={[]}
          pushTrend={[]}
          showOperationalTrends={false}
        />
      </div>

      <GatewayRevenue rows={paymentList.analytics.revenueByGateway} />
      <LifecycleAnalytics summary={summary} />

      <form className="mt-6 grid gap-3 rounded-lg border border-white/10 bg-white/[0.02] p-4 md:grid-cols-6">
        <input name="q" defaultValue={params.q ?? ""} placeholder="Search user, invoice, transaction, order" className="field md:col-span-2" />
        <Select name="status" defaultValue={params.status ?? "all"}>
          <option value="all">All statuses</option>
          <option value="successful">Successful only</option>
          <option value="pending">Pending only</option>
          <option value="failed">Failed only</option>
          <option value="cancelled">Cancelled only</option>
          <option value="refunded">Refunded only</option>
        </Select>
        <Select name="plan" defaultValue={params.plan ?? "all"}>
          <option value="all">All plans/items</option>
          {configuredPlans.filter((plan) => plan.id !== "free").map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
          <option value="project_unlock">Project unlock</option>
          <option value="career_call">Career guidance</option>
        </Select>
        <Select name="itemType" defaultValue={params.itemType ?? "all"}>
          <option value="all">All item types</option>
          <option value="plan">Plan purchases</option>
          <option value="project_unlock">Project unlocks</option>
          <option value="career_call">Career guidance</option>
        </Select>
        <Select name="sort" defaultValue={params.sort ?? "created_desc"}>
          <option value="created_desc">Newest first</option>
          <option value="created_asc">Oldest first</option>
          <option value="amount_desc">Amount high to low</option>
          <option value="amount_asc">Amount low to high</option>
          <option value="user_asc">User A-Z</option>
        </Select>
        <input type="hidden" name="pageSize" value={paymentList.pageSize} />
        <button className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black md:col-start-6">Apply filters</button>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-foreground/45">
        <p>Showing {paymentList.rows.length} of {paymentList.total.toLocaleString("en-IN")} matching records.</p>
        <Pagination params={params} page={paymentList.page} pageCount={paymentList.pageCount} />
      </div>

      <div className="mt-5 overflow-x-auto rounded-lg border border-white/10">
        <table className="w-full min-w-[1480px] text-left text-sm">
          <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-foreground/40">
            <tr>
              <th className="px-4 py-3">User</th><th className="px-4 py-3">Item</th><th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Status</th><th className="px-4 py-3">Method</th><th className="px-4 py-3">Transaction</th>
              <th className="px-4 py-3">Order</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Expiry</th>
            </tr>
          </thead>
          <tbody>
            {paymentList.rows.map((payment) => (
              <Fragment key={payment.id}>
                <tr className="border-t border-white/10">
                  <td className="px-4 py-3"><p className="font-medium">{payment.userName ?? payment.userEmail ?? "Unknown user"}</p><p className="text-xs text-foreground/45">{payment.userEmail ?? "No email"}</p><p className="font-mono text-[11px] text-foreground/35">{payment.userId}</p></td>
                  <td className="px-4 py-3"><p>{payment.itemLabel}</p><p className="font-mono text-[11px] text-foreground/35">{payment.planId ?? payment.itemId ?? payment.templateRef ?? payment.itemType}</p></td>
                  <td className="px-4 py-3"><p>{moneyFromPaise(payment.finalAmount, payment.currency)}</p>{(payment.taxAmount > 0 || payment.discountAmount > 0) && <p className="text-[11px] text-foreground/40">Tax {moneyFromPaise(payment.taxAmount, payment.currency)} / Discount {moneyFromPaise(payment.discountAmount, payment.currency)}</p>}</td>
                  <td className="px-4 py-3"><StatusBadge payment={payment} /></td>
                  <td className="px-4 py-3">{payment.paymentMethod}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-foreground/50">{payment.transactionId}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-foreground/45">{payment.orderId ?? "-"}</td>
                  <td className="px-4 py-3">{new Date(payment.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3"><ExpiryLabel value={payment.planExpiresAt} referenceTime={paymentList.generatedAt} /></td>
                </tr>
                <tr className="border-t border-white/5">
                  <td className="px-4 pb-4" colSpan={9}>
                    <PaymentDetail payment={payment} plans={configuredPlans} timeline={operations.timelines[payment.userId] ?? []} />
                  </td>
                </tr>
              </Fragment>
            ))}
            {paymentList.rows.length === 0 && <tr><td className="px-4 py-8 text-center text-foreground/45" colSpan={9}>No payments match the current filters.</td></tr>}
          </tbody>
        </table>
      </div>

      <ReminderConsole operations={operations} />
    </div>
  );
}

function PaymentDetail({ payment, plans, timeline }: { payment: AdminPaymentRow; plans: Plans; timeline: SubscriptionTimelineEvent[] }) {
  const exportBase = `/api/admin/payments/${payment.id}/export`;
  return (
    <details className="rounded-lg border border-white/10 bg-black/15 p-3">
      <summary className="cursor-pointer text-xs font-medium text-foreground/60">Open payment details and actions</summary>
      <div className="mt-4 grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-5">
          <section>
            <h3 className="text-sm font-medium">Payment record</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Detail label="Invoice" value={payment.invoiceNumber} /><Detail label="Payment row" value={payment.id} />
              <Detail label="User phone" value={payment.userPhone ?? "Not provided"} /><Detail label="Account" value={payment.userAccountStatus} />
              <Detail label="Subscription" value={payment.userSubscriptionStatus} /><Detail label="Billing cycle" value={payment.billingCycle} />
              <Detail label="Provider" value={payment.provider} /><Detail label="Payment ID" value={payment.razorpayPaymentId ?? "-"} />
              <Detail label="Refund ID" value={payment.refundId ?? "-"} /><Detail label="Verification" value={payment.verificationStatus} />
              <Detail label="Verified at" value={formatDate(payment.verifiedAt)} /><Detail label="Coupon" value={payment.couponCode ?? "-"} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <ExportLink href={`${exportBase}?format=invoice`} label="Invoice PDF" /><ExportLink href={`${exportBase}?format=receipt`} label="Receipt PDF" />
              <ExportLink href={`${exportBase}?format=csv`} label="CSV" /><ExportLink href={`${exportBase}?format=json`} label="JSON" />
              {payment.receiptUrl && <a href={payment.receiptUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-foreground/65 hover:bg-white/5">Gateway receipt <ExternalLink className="size-3" /></a>}
            </div>
          </section>

          <section className="border-t border-white/10 pt-4">
            <h3 className="text-sm font-medium">Proof and verification</h3>
            {payment.proofUrl ? (
              <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3">
                <div className="flex flex-wrap gap-3"><a href={payment.proofUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-xs text-sky-300 hover:underline"><FileCheck2 className="size-4" />Open submitted proof</a><a href={payment.proofUrl} download className="inline-flex items-center gap-2 text-xs text-foreground/60 hover:underline"><Download className="size-3.5" />Download proof</a></div>
                <object data={payment.proofUrl} className="mt-3 h-56 w-full rounded-lg bg-white" aria-label="Payment proof preview" />
              </div>
            ) : <p className="mt-2 text-xs text-foreground/40">No proof has been attached.</p>}
            <form action={uploadPaymentProofAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]" encType="multipart/form-data">
              <input type="hidden" name="paymentRowId" value={payment.id} /><input className="field" type="file" name="proof" accept="image/png,image/jpeg,image/webp,application/pdf" required />
              <input className="field" name="notes" placeholder="Proof note" maxLength={1000} />
              <button className="rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5">Upload proof</button>
            </form>
          </section>

          <section className="border-t border-white/10 pt-4">
            <h3 className="text-sm font-medium">Subscription timeline</h3>
            <div className="mt-3 space-y-2">
              {timeline.slice(0, 8).map((event) => <TimelineEvent key={event.id} event={event} />)}
              {timeline.length === 0 && <p className="text-xs text-foreground/40">No subscription changes recorded.</p>}
            </div>
          </section>

          <details className="border-t border-white/10 pt-4">
            <summary className="cursor-pointer text-xs text-foreground/55">Metadata and gateway response</summary>
            <pre className="mt-3 max-h-64 overflow-auto rounded-lg border border-white/10 bg-black/20 p-3 text-[11px] text-foreground/45">{JSON.stringify({ metadata: payment.metadata, gateway: payment.gatewayResponse }, null, 2)}</pre>
          </details>
        </div>

        <div className="space-y-4">
          <form action={paymentOperationAction} className="rounded-lg border border-white/10 p-4">
            <h3 className="text-sm font-medium">Payment operation</h3>
            <input type="hidden" name="paymentRowId" value={payment.id} />
            <select name="paymentAction" className="field mt-3" defaultValue="add_note"><option value="add_note">Add internal note</option><option value="verify">Verify payment</option><option value="reject">Reject proof</option><option value="mark_failed">Mark failed</option></select>
            <textarea name="notes" className="field mt-2 min-h-24" placeholder="Reason or internal note" maxLength={2000} required />
            <ConfirmSubmitButton message="Apply this payment operation? It will be written to the audit log." className="mt-3 rounded-lg bg-white px-3 py-2 text-xs font-medium text-black">Apply operation</ConfirmSubmitButton>
          </form>

          <form action={refreshPaymentGatewayAction} className="rounded-lg border border-white/10 p-4">
            <input type="hidden" name="paymentRowId" value={payment.id} />
            <h3 className="text-sm font-medium">Gateway status</h3><p className="mt-1 text-xs text-foreground/40">Refreshes the allowlisted Razorpay response fields.</p>
            <button disabled={!payment.razorpayPaymentId} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"><RefreshCw className="size-3.5" />Refresh gateway</button>
          </form>

          <form action={updatePaymentSubscriptionAction} className="rounded-lg border border-white/10 p-4">
            <h3 className="text-sm font-medium">Manage subscription</h3><input type="hidden" name="paymentRowId" value={payment.id} />
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <select className="field" name="plan" defaultValue={payment.userCurrentPlan}>{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select>
              <select className="field" name="subscriptionStatus" defaultValue={payment.userSubscriptionStatus}><option value="inactive">Inactive</option><option value="trial">Trial</option><option value="active">Active</option><option value="past_due">Past due</option><option value="suspended">Suspended</option><option value="cancelled">Cancelled</option><option value="expired">Expired</option></select>
              <DateField name="planStartedAt" label="Start" value={payment.planStartedAt} /><DateField name="planExpiresAt" label="Expiry" value={payment.planExpiresAt} /><DateField name="planRenewalAt" label="Renewal" value={payment.planRenewalAt} />
              <label className="text-xs text-foreground/45">Next billing (paise)<input className="field mt-1" name="nextBillingAmount" type="number" min="0" defaultValue={payment.finalAmount} /></label>
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-foreground/55"><label><input type="checkbox" name="autoRenew" value="true" defaultChecked={payment.autoRenew} className="mr-2" />Auto renew</label><label><input type="checkbox" name="complimentary" value="true" className="mr-2" />Complimentary</label></div>
            <input className="field mt-3" name="reason" placeholder="Required reason" maxLength={500} required />
            <ConfirmSubmitButton message={`Update the subscription for ${payment.userEmail ?? payment.userId}?`} className="mt-3 rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5">Save subscription</ConfirmSubmitButton>
          </form>

          {payment.successful && payment.razorpayPaymentId && (
            <form action={refundPaymentAction} className="rounded-lg border border-rose-400/20 bg-rose-500/[0.04] p-4">
              <input type="hidden" name="paymentRowId" value={payment.id} /><input type="hidden" name="razorpayPaymentId" value={payment.razorpayPaymentId} />
              <h3 className="text-sm font-medium text-rose-200">Refund payment</h3><input name="reason" className="field mt-3" placeholder="Refund reason" maxLength={1000} required />
              <ConfirmSubmitButton message={`Refund ${moneyFromPaise(payment.finalAmount, payment.currency)}? Project unlock refunds revoke access.`} className="mt-3 rounded-lg border border-rose-400/25 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/10">Issue refund</ConfirmSubmitButton>
            </form>
          )}
        </div>
      </div>
    </details>
  );
}

function ReminderConsole({ operations }: { operations: PaymentOperationsData }) {
  return (
    <section className="mt-8 border-t border-white/10 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-semibold">Renewal operations</h2><p className="mt-1 text-sm text-foreground/45">Subscription reminders, templates, and recent delivery results.</p></div><form action={runRemindersAction}><ConfirmSubmitButton message="Run all reminders due today now? Duplicate deliveries remain blocked." className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black">Run due reminders</ConfirmSubmitButton></form></div>
      {!operations.ready && <p className="mt-4 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] p-3 text-sm text-amber-200">Apply the latest Supabase migration to enable reminder templates and delivery logs.</p>}
      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        <details className="rounded-lg border border-white/10 p-4" open><summary className="cursor-pointer text-sm font-medium">Reminder rules ({operations.rules.length})</summary><div className="mt-4 space-y-3">{operations.rules.map((rule) => <ReminderRuleForm key={rule.id} rule={rule} templates={operations.templates} />)}{operations.rules.length === 0 && <p className="text-xs text-foreground/40">No rules found.</p>}</div></details>
        <details className="rounded-lg border border-white/10 p-4"><summary className="cursor-pointer text-sm font-medium">Notification templates ({operations.templates.length})</summary><div className="mt-4 space-y-3">{operations.templates.map((template) => <NotificationTemplateForm key={template.key} template={template} />)}{operations.templates.length === 0 && <p className="text-xs text-foreground/40">No templates found.</p>}</div></details>
      </div>
      <details className="mt-4 rounded-lg border border-white/10 p-4"><summary className="cursor-pointer text-sm font-medium">Recent deliveries ({operations.deliveries.length})</summary><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="text-foreground/40"><tr><th className="py-2">Scheduled</th><th>User</th><th>Channel</th><th>Recipient</th><th>Status</th><th>Result</th></tr></thead><tbody>{operations.deliveries.map((delivery) => <tr key={delivery.id} className="border-t border-white/10"><td className="py-2">{formatDate(delivery.scheduledFor)}</td><td className="font-mono">{delivery.userId}</td><td>{delivery.channel}</td><td>{delivery.recipient ?? "-"}</td><td>{delivery.status}</td><td className="max-w-72 truncate">{delivery.result ?? "-"}</td></tr>)}</tbody></table></div></details>
    </section>
  );
}

function ReminderRuleForm({ rule, templates }: { rule: ReminderRule; templates: NotificationTemplate[] }) {
  return <form action={saveReminderRuleAction} className="grid gap-2 rounded-lg border border-white/10 bg-black/15 p-3 sm:grid-cols-2"><input type="hidden" name="id" value={rule.id} /><input className="field" name="name" defaultValue={rule.name} aria-label="Rule name" /><input className="field" name="offsetDays" type="number" min="-365" max="365" defaultValue={rule.offsetDays} aria-label="Days before expiry" /><select className="field" name="templateKey" defaultValue={rule.templateKey}>{templates.map((template) => <option key={template.key} value={template.key}>{template.name}</option>)}</select><input className="field" name="channels" defaultValue={rule.channels.join(",")} placeholder="email,in_app" /><input className="field" name="deliveryTimeUtc" type="time" defaultValue={rule.deliveryTimeUtc} /><select className="field" name="isActive" defaultValue={String(rule.isActive)}><option value="true">Active</option><option value="false">Disabled</option></select><input className="field sm:col-span-2" name="reason" placeholder="Change reason" maxLength={500} /><button className="rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5 sm:col-span-2">Save rule</button></form>;
}

function NotificationTemplateForm({ template }: { template: NotificationTemplate }) {
  return <details className="rounded-lg border border-white/10 bg-black/15 p-3"><summary className="cursor-pointer text-xs font-medium">{template.name}</summary><form action={saveNotificationTemplateAction} className="mt-3 grid gap-2"><input type="hidden" name="key" value={template.key} /><input className="field" name="name" defaultValue={template.name} /><input className="field" name="eventType" defaultValue={template.eventType} /><input className="field" name="channels" defaultValue={template.channels.join(",")} /><select className="field" name="isActive" defaultValue={String(template.isActive)}><option value="true">Active</option><option value="false">Disabled</option></select><input className="field" name="subject" defaultValue={template.subject} /><textarea className="field min-h-28" name="body" defaultValue={template.body} /><input className="field" name="reason" placeholder="Change reason" maxLength={500} /><button className="rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5">Save template</button></form></details>;
}

function GatewayRevenue({ rows }: { rows: { gateway: string; amount: number; count: number }[] }) {
  const max = Math.max(...rows.map((row) => row.amount), 1);
  return <section className="mt-6 rounded-lg border border-white/10 bg-white/[0.02] p-5"><h3 className="text-sm font-semibold">Revenue by gateway</h3><div className="mt-4 grid gap-3 md:grid-cols-2">{rows.map((row) => <div key={row.gateway}><div className="flex justify-between text-xs"><span>{row.gateway}</span><span className="text-foreground/50">{moneyFromPaise(row.amount, "INR")} / {row.count}</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-sky-400" style={{ width: `${Math.max(4, row.amount / max * 100)}%` }} /></div></div>)}{rows.length === 0 && <p className="text-xs text-foreground/40">No successful gateway payments yet.</p>}</div></section>;
}

function LifecycleAnalytics({ summary }: { summary: Awaited<ReturnType<typeof listAdminPayments>>["summary"] }) {
  const payments = [
    { label: "Successful", value: summary.successfulPayments, color: "bg-emerald-400" },
    { label: "Pending", value: summary.pendingPayments, color: "bg-amber-300" },
    { label: "Failed", value: summary.failedPayments, color: "bg-rose-400" },
    { label: "Cancelled", value: summary.cancelledPayments, color: "bg-orange-300" },
    { label: "Refunded", value: summary.refundedPayments, color: "bg-sky-400" },
  ];
  const subscriptions = [
    { label: "Active", value: summary.activeSubscriptions, color: "bg-emerald-400" },
    { label: "Trial", value: summary.trialSubscriptions, color: "bg-sky-400" },
    { label: "Past due", value: summary.pastDueSubscriptions, color: "bg-amber-300" },
    { label: "Cancelled", value: summary.cancelledSubscriptions, color: "bg-orange-300" },
    { label: "Expired", value: summary.expiredSubscriptions, color: "bg-rose-400" },
  ];
  return <section className="mt-6 grid gap-4 lg:grid-cols-2"><Distribution title="Payment outcomes" rows={payments} detail={`${summary.paymentSuccessRate.toFixed(1)}% success rate`} /><Distribution title="Subscription health" rows={subscriptions} detail={`${summary.subscriptionChurnRate.toFixed(1)}% current churn / ${summary.renewalsDueToday} renewals today`} /></section>;
}

function Distribution({ title, rows, detail }: { title: string; rows: { label: string; value: number; color: string }[]; detail: string }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">{title}</h3><span className="text-[11px] text-foreground/40">{detail}</span></div><div className="mt-4 space-y-3">{rows.map((row) => <div key={row.label}><div className="flex justify-between text-xs"><span>{row.label}</span><span className="text-foreground/50">{row.value.toLocaleString("en-IN")}</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"><div className={`h-full ${row.color}`} style={{ width: `${Math.max(row.value ? 4 : 0, row.value / max * 100)}%` }} /></div></div>)}</div></div>;
}

function Select({ name, defaultValue, children }: { name: string; defaultValue: string; children: ReactNode }) { return <select name={name} defaultValue={defaultValue} className="field">{children}</select>; }

function StatusBadge({ payment }: { payment: AdminPaymentRow }) {
  const styles = { successful: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300", pending: "border-amber-400/25 bg-amber-400/10 text-amber-200", failed: "border-rose-400/25 bg-rose-400/10 text-rose-300", cancelled: "border-orange-400/25 bg-orange-400/10 text-orange-200", refunded: "border-sky-400/25 bg-sky-400/10 text-sky-300" }[payment.lifecycleStatus];
  return <span className={`rounded-full border px-2 py-1 text-xs font-medium ${styles}`}>{payment.lifecycleStatus}</span>;
}

function SummaryCard({ label, value, detail }: { label: string; value: string; detail: string }) { return <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4"><p className="text-xs text-foreground/45">{label}</p><p className="mt-1 text-xl font-semibold text-white">{value}</p><p className="mt-1 text-[11px] text-foreground/35">{detail}</p></div>; }
function Detail({ label, value }: { label: string; value: string }) { return <div className="min-w-0"><p className="text-[11px] uppercase tracking-wide text-foreground/35">{label}</p><p className="break-all font-mono text-xs text-foreground/55">{value}</p></div>; }
function ExportLink({ href, label }: { href: string; label: string }) { return <a href={href} className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-foreground/65 hover:bg-white/5"><Download className="size-3" />{label}</a>; }
function DateField({ name, label, value }: { name: string; label: string; value: string | null }) { return <label className="text-xs text-foreground/45">{label}<input className="field mt-1" name={name} type="datetime-local" defaultValue={dateInputValue(value)} /></label>; }
function TimelineEvent({ event }: { event: SubscriptionTimelineEvent }) { return <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-sky-400/40 pl-3 text-xs"><div><p className="font-medium">{event.type.replaceAll("_", " ")}</p><p className="text-foreground/40">{event.fromPlan ?? "-"} to {event.toPlan ?? "-"} / {event.source}</p></div><time className="text-foreground/40">{formatDate(event.createdAt)}</time></div>; }

function ExpiryLabel({ value, referenceTime }: { value: string | null; referenceTime: string }) {
  if (!value) return <span className="text-xs text-foreground/35">No expiry</span>;
  const days = Math.ceil((new Date(value).getTime() - new Date(referenceTime).getTime()) / 86_400_000);
  const tone = days < 0 ? "text-rose-300" : days <= 7 ? "text-orange-200" : days <= 30 ? "text-amber-200" : "text-emerald-300";
  return <div className={`text-xs ${tone}`}><p>{days < 0 ? `Expired ${Math.abs(days)}d ago` : `${days}d remaining`}</p><p className="text-[11px] opacity-70">{new Date(value).toLocaleDateString()}</p></div>;
}

function Pagination({ params, page, pageCount }: { params: PaymentSearchParams; page: number; pageCount: number }) { if (pageCount <= 1) return null; return <div className="flex items-center gap-2"><PageLink params={params} page={Math.max(1, page - 1)} disabled={page <= 1}>Previous</PageLink><span>Page {page} of {pageCount}</span><PageLink params={params} page={Math.min(pageCount, page + 1)} disabled={page >= pageCount}>Next</PageLink></div>; }
function PageLink({ params, page, disabled, children }: { params: PaymentSearchParams; page: number; disabled: boolean; children: ReactNode }) { const href = buildPaymentsHref(params, page); if (disabled) return <span className="rounded-lg border border-white/10 px-3 py-1 text-foreground/25">{children}</span>; return <Link href={href} className="rounded-lg border border-white/10 px-3 py-1 text-foreground/60 hover:bg-white/5">{children}</Link>; }
function buildPaymentsHref(params: PaymentSearchParams, page: number): string { const next = new URLSearchParams(); for (const key of ["q", "status", "plan", "itemType", "sort", "pageSize"] as const) { const value = params[key]; if (value) next.set(key, value); } next.set("page", String(page)); return `/dashboard/admin/payments?${next.toString()}`; }
function formatDate(value: string | null): string { return value ? new Date(value).toLocaleString() : "-"; }
function dateInputValue(value: string | null): string { if (!value) return ""; const date = new Date(value); if (Number.isNaN(date.getTime())) return ""; return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); }
