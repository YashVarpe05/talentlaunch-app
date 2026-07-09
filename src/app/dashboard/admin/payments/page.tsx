import { Fragment } from "react";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { getCurrentAdmin } from "@/lib/admin";
import { listAdminPayments } from "@/lib/billing";
import { refundPaymentAction } from "./actions";

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string; error?: string }>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const [params, payments] = await Promise.all([searchParams, listAdminPayments()]);
  const message = params.error ?? params.updated;

  return (
    <div>
      <h2 className="text-xl font-semibold">Payments</h2>
      <p className="mt-1 text-sm text-foreground/50">Plan purchases, project unlocks, Razorpay IDs, and refunds.</p>

      {message && (
        <p className={`mt-4 rounded-lg border px-4 py-2 text-sm ${params.error ? "border-rose-500/30 bg-rose-500/10 text-rose-300" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-300"}`}>
          {message}
        </p>
      )}

      <div className="mt-5 overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-foreground/40">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Provider IDs</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <Fragment key={payment.id}>
                <tr className="border-t border-white/10">
                  <td className="px-4 py-3">
                    <p>{payment.userEmail ?? payment.userId}</p>
                    <p className="font-mono text-[11px] text-foreground/35">{payment.userId}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p>{payment.itemType}</p>
                    <p className="font-mono text-[11px] text-foreground/35">
                      {payment.itemId ?? payment.planId ?? payment.templateRef ?? "-"}
                    </p>
                  </td>
                  <td className="px-4 py-3">{money(payment.amount, payment.currency)}</td>
                  <td className="px-4 py-3">{payment.status}</td>
                  <td className="px-4 py-3">
                    <p className="font-mono text-[11px] text-foreground/45">{payment.razorpayOrderId ?? "-"}</p>
                    <p className="font-mono text-[11px] text-foreground/35">{payment.razorpayPaymentId ?? "-"}</p>
                    {payment.refundId && <p className="font-mono text-[11px] text-rose-300">{payment.refundId}</p>}
                  </td>
                  <td className="px-4 py-3">{new Date(payment.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3">
                    {payment.status === "paid" && payment.razorpayPaymentId && (
                      <form action={refundPaymentAction}>
                        <input type="hidden" name="paymentRowId" value={payment.id} />
                        <input type="hidden" name="razorpayPaymentId" value={payment.razorpayPaymentId} />
                        <ConfirmSubmitButton
                          message={`Refund ${money(payment.amount, payment.currency)} for ${payment.userEmail ?? payment.userId}? Project unlock refunds revoke access.`}
                          className="rounded-full border border-rose-400/25 px-3 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                        >
                          Refund
                        </ConfirmSubmitButton>
                      </form>
                    )}
                  </td>
                </tr>
                <tr className="border-t border-white/5">
                  <td className="px-4 pb-4" colSpan={7}>
                    <details className="rounded-xl border border-white/10 bg-black/15 p-3">
                      <summary className="cursor-pointer text-xs font-medium text-foreground/60">
                        Payment detail
                      </summary>
                      <div className="mt-3 grid gap-3 md:grid-cols-3">
                        <Detail label="Payment row" value={payment.id} />
                        <Detail label="Template ref" value={payment.templateRef ?? "-"} />
                        <Detail label="Admin template" value={payment.adminTemplateId ?? "-"} />
                        <Detail label="Provider" value={payment.provider} />
                        <Detail label="Order ID" value={payment.razorpayOrderId ?? "-"} />
                        <Detail label="Payment ID" value={payment.razorpayPaymentId ?? "-"} />
                      </div>
                      <pre className="mt-3 overflow-x-auto rounded-lg border border-white/10 bg-black/20 p-3 text-[11px] text-foreground/45">
                        {JSON.stringify(payment.metadata, null, 2)}
                      </pre>
                    </details>
                  </td>
                </tr>
              </Fragment>
            ))}
            {payments.length === 0 && (
              <tr>
                <td className="px-4 py-8 text-center text-foreground/45" colSpan={7}>
                  No payments found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wide text-foreground/35">{label}</p>
      <p className="truncate font-mono text-xs text-foreground/55">{value}</p>
    </div>
  );
}

function money(amount: number, currency: string): string {
  if (currency === "INR") return `Rs ${Math.round(amount / 100).toLocaleString("en-IN")}`;
  return `${currency} ${(amount / 100).toFixed(2)}`;
}
