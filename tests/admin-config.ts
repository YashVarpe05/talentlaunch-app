import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  decryptConfigSecret,
  encryptConfigSecret,
  maskSecret,
  resolveConfigEncryptionKey,
  secretFingerprint,
} from "../src/lib/config-crypto";
import { verifyCheckoutSignature, verifyWebhookSignature } from "../src/lib/signatures";

function check(name: string, condition: unknown) {
  assert.ok(condition, name);
}

const key = Buffer.alloc(32, 7).toString("base64");
const encrypted = encryptConfigSecret("sk_live_secret_value", key);

check("key resolves", resolveConfigEncryptionKey(key)?.length === 32);
check("encrypted payload is versioned", encrypted.startsWith("v1:"));
assert.equal(decryptConfigSecret(encrypted, key), "sk_live_secret_value");
assert.notEqual(encrypted, encryptConfigSecret("sk_live_secret_value", key));
const parts = encrypted.split(":");
parts[2] = `${parts[2].startsWith("A") ? "B" : "A"}${parts[2].slice(1)}`;
const tampered = parts.join(":");
assert.throws(() => decryptConfigSecret(tampered, key));
assert.equal(maskSecret("sk_live_abcdef"), "sk_l...cdef");
assert.equal(maskSecret("short"), "****");
assert.equal(secretFingerprint("abc"), crypto.createHash("sha256").update("abc").digest("hex"));

const checkoutSecret = "rzp_secret";
const orderId = "order_123";
const paymentId = "pay_123";
const checkoutSignature = crypto
  .createHmac("sha256", checkoutSecret)
  .update(`${orderId}|${paymentId}`)
  .digest("hex");
check("checkout signature verifies with explicit secret", verifyCheckoutSignature(orderId, paymentId, checkoutSignature, checkoutSecret));

const webhookBody = JSON.stringify({ event: "payment.captured" });
const webhookSignature = crypto.createHmac("sha256", checkoutSecret).update(webhookBody).digest("hex");
check("webhook signature verifies with explicit secret", verifyWebhookSignature(webhookBody, webhookSignature, checkoutSecret));

console.log("admin config tests passed");
