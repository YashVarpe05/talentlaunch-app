import "server-only";

import { getIntegrationRuntimeConfig } from "./admin-config";

export type TransactionalEmailOutcome = {
  status: "delivered" | "failed" | "skipped" | "ambiguous";
  message: string;
  providerMessageId: string | null;
};

export async function sendTransactionalEmail(input: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  idempotencyKey: string;
}): Promise<TransactionalEmailOutcome> {
  const recipient = emailAddress(input.to);
  if (!recipient) {
    return { status: "failed", message: "The verified account email is invalid.", providerMessageId: null };
  }
  const idempotencyKey = providerIdempotencyKey(input.idempotencyKey);
  if (!idempotencyKey) {
    return { status: "failed", message: "The email delivery idempotency key is invalid.", providerMessageId: null };
  }
  const config = await getIntegrationRuntimeConfig("email");
  const sender = emailAddress(config.from_email);
  if (config.provider.toLowerCase() !== "resend" || !config.api_key || !sender) {
    return {
      status: "skipped",
      message: "Transactional email is not configured. Add the Resend provider, from address, and API key in Admin integrations.",
      providerMessageId: null,
    };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.api_key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from: sender,
        to: [recipient],
        subject: input.subject.slice(0, 200),
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    const data = await response.json().catch(() => ({})) as { id?: string; message?: string };
    const status = classifyTransactionalEmailHttpStatus(response.status);
    if (status === "delivered") {
      return {
        status,
        message: "Email accepted by the configured provider.",
        providerMessageId: data.id ?? null,
      };
    }
    return {
      status,
      message: status === "ambiguous"
        ? `Email provider returned ${response.status}; delivery could not be confirmed.`
        : data.message?.slice(0, 300) || `Email provider returned ${response.status}.`,
      providerMessageId: null,
    };
  } catch (error) {
    return {
      status: "ambiguous",
      message: error instanceof Error
        ? `Email delivery could not be confirmed: ${error.message.slice(0, 240)}`
        : "Email delivery could not be confirmed.",
      providerMessageId: null,
    };
  }
}

export function classifyTransactionalEmailHttpStatus(
  status: number,
): "delivered" | "failed" | "ambiguous" {
  if (status >= 200 && status < 300) return "delivered";
  if (status >= 500 && status < 600) return "ambiguous";
  return "failed";
}

function emailAddress(value: unknown): string | null {
  const email = String(value ?? "").trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/.test(email) ? email : null;
}

function providerIdempotencyKey(value: unknown): string | null {
  const key = String(value ?? "").trim();
  return /^[A-Za-z0-9._:-]{8,256}$/.test(key) ? key : null;
}
