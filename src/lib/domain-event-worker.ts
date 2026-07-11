import "server-only";

import { randomUUID } from "node:crypto";
import { PostHog } from "posthog-node";
import { getSupabaseAdmin } from "./supabase/admin";

type OutboxEvent = {
  id: string;
  event_type: string;
  event_version: number;
  source: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  aggregate_version: number | null;
  user_id: string;
  attempt_count: number;
};

export function retryDelaySeconds(attempt: number): number {
  return Math.min(3_600, 15 * 2 ** Math.max(0, Math.min(attempt - 1, 8)));
}

export function productEventProperties(event: OutboxEvent): Record<string, string | number | null> {
  return {
    $insert_id: event.id,
    event_version: event.event_version,
    source: event.source,
    occurred_at: event.occurred_at,
    aggregate_type: event.aggregate_type,
    aggregate_id: event.aggregate_id,
    aggregate_version: event.aggregate_version,
  };
}

export async function processDomainEvents(limit = 25): Promise<{ claimed: number; delivered: number; failed: number }> {
  const projectToken = process.env.POSTHOG_PROJECT_TOKEN || process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  if (!projectToken) throw new Error("PostHog server delivery is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase service role is not configured.");

  const workerId = `domain-events:${process.env.VERCEL_REGION || "local"}:${randomUUID()}`;
  const { data, error } = await supabase.rpc("claim_domain_events", {
    p_worker_id: workerId,
    p_limit: Math.min(Math.max(Math.trunc(limit), 1), 100),
  });
  if (error) throw new Error(`Unable to claim domain events: ${error.message}`);
  const events = (Array.isArray(data) ? data : []) as OutboxEvent[];
  if (!events.length) return { claimed: 0, delivered: 0, failed: 0 };

  const posthog = new PostHog(projectToken, {
    host: process.env.POSTHOG_HOST || process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
    flushAt: 1,
    flushInterval: 0,
  });

  try {
    for (const event of events) {
      posthog.capture({
        distinctId: event.user_id,
        event: event.event_type.replaceAll(".", "_"),
        properties: productEventProperties(event),
      });
    }
    await posthog._shutdown(5_000);
    const ids = events.map((event) => event.id);
    const { error: updateError } = await supabase
      .from("domain_event_outbox")
      .update({
        delivery_status: "delivered",
        delivered_at: new Date().toISOString(),
        locked_at: null,
        locked_by: null,
        last_error_code: null,
      })
      .in("id", ids)
      .eq("locked_by", workerId);
    if (updateError) throw new Error(`Unable to finalize domain events: ${updateError.message}`);
    return { claimed: events.length, delivered: events.length, failed: 0 };
  } catch (error) {
    await posthog._shutdown(1_000).catch(() => undefined);
    const retryUpdates = await Promise.all(
      events.map((event) => {
        const deadLetter = event.attempt_count >= 8;
        return supabase
          .from("domain_event_outbox")
          .update({
            delivery_status: deadLetter ? "dead_letter" : "failed",
            available_at: new Date(Date.now() + retryDelaySeconds(event.attempt_count) * 1_000).toISOString(),
            locked_at: null,
            locked_by: null,
            last_error_code: "posthog_delivery_failed",
          })
          .eq("id", event.id)
          .eq("locked_by", workerId);
      }),
    );
    if (retryUpdates.some((result) => result.error)) {
      throw new Error("Domain-event delivery failed and retry state could not be persisted.");
    }
    throw error;
  }
}
