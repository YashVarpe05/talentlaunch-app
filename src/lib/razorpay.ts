import "server-only";
import Razorpay from "razorpay";
import { getIntegrationRuntimeConfig } from "./admin-config";
import {
  verifyCheckoutSignature as verifyCheckoutSignatureWithSecret,
  verifyWebhookSignature as verifyWebhookSignatureWithSecret,
} from "./signatures";
import { isLocalPlaywrightRuntime } from "./runtime-mode";

export type RazorpayRuntimeConfig = {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  configured: boolean;
};

export async function getRazorpayRuntimeConfig(): Promise<RazorpayRuntimeConfig> {
  const config = await getIntegrationRuntimeConfig("razorpay");
  const keyId = config.key_id || "";
  const keySecret = config.key_secret || "";
  const webhookSecret = config.webhook_secret || "";
  return {
    keyId,
    keySecret,
    webhookSecret,
    configured: Boolean(keyId && keySecret),
  };
}

export async function isPaymentsConfigured(): Promise<boolean> {
  if (isLocalPlaywrightRuntime()) return false;
  return (await getRazorpayRuntimeConfig()).configured;
}

let client: { keyId: string; keySecret: string; instance: Razorpay } | null = null;
export async function razorpay(): Promise<Razorpay> {
  const config = await getRazorpayRuntimeConfig();
  if (!config.keyId || !config.keySecret) throw new Error("Razorpay is not configured.");
  if (!client || client.keyId !== config.keyId || client.keySecret !== config.keySecret) {
    client = {
      keyId: config.keyId,
      keySecret: config.keySecret,
      instance: new Razorpay({ key_id: config.keyId, key_secret: config.keySecret }),
    };
  }
  return client.instance;
}

export async function verifyCheckoutSignature(
  orderId: string,
  paymentId: string,
  signature: string,
): Promise<boolean> {
  const config = await getRazorpayRuntimeConfig();
  return verifyCheckoutSignatureWithSecret(orderId, paymentId, signature, config.keySecret);
}

export async function verifyWebhookSignature(rawBody: string, signature: string | null): Promise<boolean> {
  const config = await getRazorpayRuntimeConfig();
  return verifyWebhookSignatureWithSecret(rawBody, signature, config.webhookSecret);
}

export async function createRazorpayRefund(paymentId: string): Promise<{ id: string }> {
  const client = await razorpay();
  const refund = await client.payments.refund(paymentId, {});
  return { id: String(refund.id) };
}
