import assert from "node:assert/strict";
import {
  buildAdminPaymentAnalytics,
  classifyPaymentStatus,
  normalizeAdminPaymentRows,
} from "../src/lib/admin-payments";

const users = [
  { id: "user_1", email: "one@example.com", name: "One User", current_plan: "resume_ats" },
  { id: "user_2", email: "two@example.com", name: "Two User", current_plan: "full_package" },
  { id: "user_3", email: "three@example.com", name: "Three User", current_plan: "free" },
];

const payments = [
  {
    id: "pay_1",
    user_id: "user_1",
    plan_id: "resume_ats",
    item_type: "plan",
    item_id: "resume_ats",
    provider: "razorpay",
    razorpay_order_id: "order_1",
    razorpay_payment_id: "rzp_pay_1",
    amount: 50000,
    final_amount: 45000,
    discount_amount: 5000,
    currency: "INR",
    status: "paid",
    metadata: { method: "upi" },
    created_at: "2026-07-01T10:00:00.000Z",
  },
  {
    id: "pay_2",
    user_id: "user_1",
    plan_id: "full_package",
    item_type: "plan",
    item_id: "full_package",
    provider: "razorpay",
    razorpay_order_id: "order_2",
    amount: 250000,
    currency: "INR",
    status: "created",
    metadata: {},
    created_at: "2026-07-02T10:00:00.000Z",
  },
  {
    id: "pay_3",
    user_id: "user_2",
    plan_id: "resume_linkedin",
    item_type: "plan",
    item_id: "resume_linkedin",
    provider: "razorpay",
    razorpay_order_id: "order_3",
    amount: 120000,
    currency: "INR",
    status: "failed",
    metadata: {},
    created_at: "2026-07-03T10:00:00.000Z",
  },
  {
    id: "pay_4",
    user_id: "user_2",
    plan_id: "resume_linkedin",
    item_type: "plan",
    item_id: "resume_linkedin",
    provider: "razorpay",
    razorpay_order_id: "order_4",
    razorpay_payment_id: "rzp_pay_4",
    amount: 120000,
    currency: "INR",
    status: "paid",
    refund_id: "rfnd_4",
    refunded_at: "2026-07-04T12:00:00.000Z",
    metadata: {},
    created_at: "2026-07-04T10:00:00.000Z",
  },
  {
    id: "pay_5",
    user_id: "user_2",
    plan_id: "full_package",
    item_type: "plan",
    item_id: "full_package",
    provider: "razorpay",
    razorpay_order_id: "order_5",
    razorpay_payment_id: "rzp_pay_5",
    amount: 250000,
    currency: "INR",
    status: "captured",
    metadata: {},
    created_at: "2026-07-05T10:00:00.000Z",
  },
  {
    id: "pay_6",
    user_id: "user_3",
    item_type: "project_unlock",
    item_id: "admin:template_1",
    template_ref: "admin:template_1",
    provider: "razorpay",
    razorpay_order_id: "order_6",
    razorpay_payment_id: "rzp_pay_6",
    amount: 999,
    currency: "INR",
    status: "completed",
    metadata: { title: "AI Revenue Project", payment_method: "card" },
    created_at: "2026-07-06T10:00:00.000Z",
  },
  {
    id: "pay_7",
    user_id: "user_3",
    plan_id: "resume_ats",
    item_type: "plan",
    item_id: "resume_ats",
    provider: "razorpay",
    razorpay_order_id: "order_7",
    amount: 50000,
    currency: "INR",
    status: "cancelled",
    metadata: {},
    created_at: "2026-07-07T10:00:00.000Z",
  },
];

const analytics = buildAdminPaymentAnalytics(payments, users);
const normalized = normalizeAdminPaymentRows(payments, new Map(users.map((user) => [String(user.id), user])));

assert.equal(classifyPaymentStatus("paid"), "successful");
assert.equal(classifyPaymentStatus("captured"), "successful");
assert.equal(classifyPaymentStatus("created"), "pending");
assert.equal(classifyPaymentStatus("failed"), "failed");
assert.equal(classifyPaymentStatus("cancelled"), "cancelled");
assert.equal(classifyPaymentStatus("paid", "rfnd_1"), "refunded");

assert.equal(analytics.summary.totalPayments, 7);
assert.equal(analytics.summary.successfulPayments, 3);
assert.equal(analytics.summary.pendingPayments, 1);
assert.equal(analytics.summary.failedPayments, 1);
assert.equal(analytics.summary.cancelledPayments, 1);
assert.equal(analytics.summary.refundedPayments, 1);
assert.equal(analytics.summary.totalRevenuePaise, 295999);
assert.equal(analytics.summary.newPayingUsers, 3);

const firstPayment = normalized.find((payment) => payment.id === "pay_1");
assert.equal(firstPayment?.userName, "One User");
assert.equal(firstPayment?.userEmail, "one@example.com");
assert.equal(firstPayment?.paymentMethod, "upi");
assert.equal(firstPayment?.transactionId, "rzp_pay_1");
assert.equal(firstPayment?.orderId, "order_1");

const refunded = normalized.find((payment) => payment.id === "pay_4");
assert.equal(refunded?.successful, false);
assert.equal(refunded?.lifecycleStatus, "refunded");

const projectUnlock = normalized.find((payment) => payment.id === "pay_6");
assert.equal(projectUnlock?.planLabel, "Project unlock");
assert.equal(projectUnlock?.itemLabel, "AI Revenue Project");
assert.equal(projectUnlock?.paymentMethod, "card");

assert.ok(analytics.revenueByPlan.some((plan) => plan.planId === "resume_ats" && plan.amount === 45000));
assert.ok(analytics.revenueByPlan.some((plan) => plan.planId === "full_package" && plan.amount === 250000));
assert.ok(analytics.revenueByPlan.some((plan) => plan.planId === "project_unlock" && plan.amount === 999));
assert.ok(analytics.subscriptionCounts.some((plan) => plan.planId === "free" && plan.count === 1));
assert.ok(analytics.subscriptionCounts.some((plan) => plan.planId === "full_package" && plan.count === 1));

console.log("admin payment analytics tests passed");
