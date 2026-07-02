import "server-only";
import Razorpay from "razorpay";

// Pure crypto helpers live in ./signatures (no server-only barrier, unit-testable).
export { verifyCheckoutSignature, verifyWebhookSignature } from "./signatures";

const KEY_ID = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;

/** True once Razorpay keys are set. When false, the app runs a mock
 *  "instant upgrade" so plan-gating is testable without a Razorpay account. */
export const paymentsConfigured = Boolean(KEY_ID && KEY_SECRET);

let client: Razorpay | null = null;
export function razorpay(): Razorpay {
  if (!KEY_ID || !KEY_SECRET) throw new Error("Razorpay is not configured.");
  if (!client) client = new Razorpay({ key_id: KEY_ID, key_secret: KEY_SECRET });
  return client;
}
