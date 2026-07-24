import "server-only";

import { randomBytes } from "node:crypto";

import { getIntegrationRuntimeConfig } from "./admin-config";
import { decryptToken, encryptToken } from "./crypto";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type LinkedInContentStatus = "draft" | "scheduled" | "publishing" | "published" | "failed" | "cancelled";
export type LinkedInContentPost = {
  id: string;
  content: string;
  evidence: string[];
  status: LinkedInContentStatus;
  scheduledAt: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  providerPostUrn: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
};

type LinkedInIntegration = { memberId: string; token: string; expiresAt: string | null };
export type LinkedInOidcProfile = {
  memberId: string;
  name: string | null;
  pictureUrl: string | null;
};

const LINKEDIN_USERINFO_URL = "https://api.linkedin.com/v2/userinfo";
const MAX_LINKEDIN_USERINFO_BYTES = 64 * 1024;

export function validateLinkedInPostContent(value: unknown): { ok: true; content: string } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "Post content is required." };
  const content = value.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
  if (content.length < 20) return { ok: false, error: "Write at least 20 characters before saving a post." };
  if (content.length > 3_000) return { ok: false, error: "LinkedIn posts are limited to 3,000 characters." };
  return { ok: true, content };
}

export function makeLinkedInOAuthState(): string {
  return randomBytes(24).toString("hex");
}

export async function linkedinCallbackUrl(requestUrl: string): Promise<string> {
  const config = await getIntegrationRuntimeConfig("linkedin");
  const origin = config.app_url || new URL(requestUrl).origin;
  return new URL("/api/linkedin/callback", origin).toString();
}

export async function linkedinAuthorizationUrl(state: string, redirectUri: string): Promise<string> {
  const config = await getIntegrationRuntimeConfig("linkedin");
  if (!config.client_id) throw new Error("LinkedIn publishing is not configured.");
  const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.client_id);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", "openid profile w_member_social");
  return url.toString();
}

export function parseLinkedInOidcProfile(value: unknown): LinkedInOidcProfile | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const profile = value as Record<string, unknown>;
  const memberId = typeof profile.sub === "string" ? profile.sub.trim() : "";
  if (!memberId || memberId.length > 256) return null;
  const name = typeof profile.name === "string" ? profile.name.replace(/\s+/g, " ").trim().slice(0, 200) || null : null;
  const rawPictureUrl = typeof profile.picture === "string" ? profile.picture.trim() : "";
  const pictureUrl = rawPictureUrl && rawPictureUrl.length <= 2_048 ? rawPictureUrl : null;
  return { memberId, name, pictureUrl };
}

async function fetchLinkedInOidcProfile(token: string): Promise<LinkedInOidcProfile> {
  const profileResponse = await fetch(LINKEDIN_USERINFO_URL, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!profileResponse.ok) throw new Error(`LinkedIn profile lookup returned ${profileResponse.status}.`);
  const contentType = profileResponse.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("json")) throw new Error("LinkedIn profile lookup returned an unexpected response.");
  const profile = parseLinkedInOidcProfile(JSON.parse(await readBoundedResponseText(profileResponse, MAX_LINKEDIN_USERINFO_BYTES)) as unknown);
  if (!profile) throw new Error("LinkedIn member identity is missing.");
  return profile;
}

export async function exchangeLinkedInCode(code: string, redirectUri: string): Promise<{ token: string; expiresAt: string | null; memberId: string }> {
  const config = await getIntegrationRuntimeConfig("linkedin");
  if (!config.client_id || !config.client_secret) throw new Error("LinkedIn publishing is not configured.");
  const response = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: config.client_id, client_secret: config.client_secret }),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`LinkedIn token exchange returned ${response.status}.`);
  const tokenPayload = await response.json() as { access_token?: string; expires_in?: number };
  if (!tokenPayload.access_token) throw new Error("LinkedIn did not return an access token.");
  const profile = await fetchLinkedInOidcProfile(tokenPayload.access_token);
  return {
    token: tokenPayload.access_token,
    memberId: profile.memberId,
    expiresAt: tokenPayload.expires_in ? new Date(Date.now() + tokenPayload.expires_in * 1_000).toISOString() : null,
  };
}

export async function saveLinkedInPublishingIntegration(userId: string, integration: { token: string; memberId: string; expiresAt: string | null }): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase.from("linkedin_integrations").upsert({
    user_id: userId,
    member_id: integration.memberId,
    access_token_encrypted: encryptToken(integration.token),
    expires_at: integration.expiresAt,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error && !isMissingSchemaError(error)) console.error("[linkedin-publishing] integration save failed:", error.message);
  return !error;
}

export async function disconnectLinkedInPublishing(userId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase.from("linkedin_integrations").delete().eq("user_id", userId);
  return !error;
}

export async function isLinkedInPublishingConnected(userId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { data, error } = await supabase.from("linkedin_integrations").select("expires_at").eq("user_id", userId).maybeSingle();
  if (error || !data) return false;
  return !data.expires_at || Date.parse(String(data.expires_at)) > Date.now() + 60_000;
}

export async function getConnectedLinkedInOidcProfile(userId: string): Promise<LinkedInOidcProfile | null> {
  try {
    const integration = await getLinkedInIntegration(userId);
    if (!integration) return null;
    const profile = await fetchLinkedInOidcProfile(integration.token);
    return profile.memberId === integration.memberId ? profile : null;
  } catch {
    return null;
  }
}

export async function listLinkedInContentPosts(userId: string, limit = 20): Promise<LinkedInContentPost[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase.from("linkedin_content_posts")
    .select("id, content, evidence, status, scheduled_at, approved_at, published_at, provider_post_urn, error_message, created_at, updated_at")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(Math.max(1, Math.min(limit, 50)));
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[linkedin-publishing] post list failed:", error.message);
    return [];
  }
  return (data ?? []).map(normalizePost);
}

export async function createLinkedInContentPost(input: {
  userId: string;
  content: string;
  evidence?: string[];
  scheduledAt?: string | null;
}): Promise<{ ok: true; post: LinkedInContentPost } | { ok: false; error: string }> {
  const validated = validateLinkedInPostContent(input.content);
  if (!validated.ok) return validated;
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  if (scheduledAt && (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now() + 5 * 60_000 || scheduledAt.getTime() > Date.now() + 90 * 86400_000)) {
    return { ok: false, error: "Scheduled time must be between 5 minutes and 90 days from now." };
  }
  const evidence = [...new Set((input.evidence ?? [])
    .map((item) => item.replace(/\s+/g, " ").trim().slice(0, 500))
    .filter(Boolean))]
    .slice(0, 12);
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "LinkedIn content storage is unavailable." };
  const { data, error } = await supabase.from("linkedin_content_posts").insert({
    user_id: input.userId,
    content: validated.content,
    evidence,
    status: scheduledAt ? "scheduled" : "draft",
    scheduled_at: scheduledAt?.toISOString() ?? null,
    approved_at: scheduledAt ? new Date().toISOString() : null,
  }).select("id, content, evidence, status, scheduled_at, approved_at, published_at, provider_post_urn, error_message, created_at, updated_at").single();
  if (error) return { ok: false, error: isMissingSchemaError(error) ? "Apply the LinkedIn content migration first." : "Could not save the LinkedIn post." };
  return { ok: true, post: normalizePost(data) };
}

export async function updateLinkedInContentPost(input: { userId: string; postId: string; content?: string; action: "update" | "cancel" | "publish" }): Promise<{ ok: true; post?: LinkedInContentPost } | { ok: false; error: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(input.postId)) return { ok: false, error: "Invalid post ID." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "LinkedIn content storage is unavailable." };
  if (input.action === "publish") return publishLinkedInContentPost(input.userId, input.postId);
  if (input.action === "cancel") {
    const { data } = await supabase.from("linkedin_content_posts").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", input.postId).eq("user_id", input.userId).in("status", ["draft", "scheduled", "failed"]).select("id").maybeSingle();
    return data?.id ? { ok: true } : { ok: false, error: "This post can no longer be cancelled." };
  }
  const validated = validateLinkedInPostContent(input.content);
  if (!validated.ok) return validated;
  const { data, error } = await supabase.from("linkedin_content_posts").update({ content: validated.content, updated_at: new Date().toISOString() }).eq("id", input.postId).eq("user_id", input.userId).in("status", ["draft", "failed"]).select("id, content, evidence, status, scheduled_at, approved_at, published_at, provider_post_urn, error_message, created_at, updated_at").maybeSingle();
  return !error && data ? { ok: true, post: normalizePost(data) } : { ok: false, error: "Only editable drafts can be updated." };
}

export async function publishLinkedInContentPost(userId: string, postId: string): Promise<{ ok: true; post: LinkedInContentPost } | { ok: false; error: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "LinkedIn publishing is unavailable." };
  const integration = await getLinkedInIntegration(userId);
  if (!integration) return { ok: false, error: "Connect LinkedIn publishing before posting." };
  const { data: claimed, error: claimError } = await supabase.from("linkedin_content_posts").update({ status: "publishing", approved_at: new Date().toISOString(), error_message: null, updated_at: new Date().toISOString() }).eq("id", postId).eq("user_id", userId).in("status", ["draft", "scheduled", "failed"]).select("id, content, evidence, status, scheduled_at, approved_at, published_at, provider_post_urn, error_message, created_at, updated_at").maybeSingle();
  if (claimError || !claimed) return { ok: false, error: "This post is already publishing or cannot be changed." };
  let urn: string;
  try {
    urn = await publishToLinkedIn(integration, String(claimed.content));
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "LinkedIn publishing failed.";
    await supabase.from("linkedin_content_posts").update({ status: "failed", error_message: message, updated_at: new Date().toISOString() }).eq("id", postId).eq("user_id", userId).eq("status", "publishing");
    return { ok: false, error: message };
  }
  const { data, error } = await supabase.from("linkedin_content_posts").update({ status: "published", provider_post_urn: urn, published_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", postId).eq("user_id", userId).eq("status", "publishing").select("id, content, evidence, status, scheduled_at, approved_at, published_at, provider_post_urn, error_message, created_at, updated_at").single();
  if (error) {
    console.error("[linkedin-publishing] provider succeeded but status sync failed:", error.message);
    return { ok: false, error: "The post was published, but status synchronization failed. Do not publish it again." };
  }
  return { ok: true, post: normalizePost(data) };
}

export async function publishDueLinkedInPosts(): Promise<{ attempted: number; published: number; failed: number }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { attempted: 0, published: 0, failed: 0 };
  const { data } = await supabase.from("linkedin_content_posts").select("id, user_id").eq("status", "scheduled").lte("scheduled_at", new Date().toISOString()).order("scheduled_at", { ascending: true }).limit(20);
  let published = 0;
  let failed = 0;
  for (const row of data ?? []) {
    const result = await publishLinkedInContentPost(String(row.user_id), String(row.id));
    if (result.ok) published += 1; else failed += 1;
  }
  return { attempted: (data ?? []).length, published, failed };
}

async function getLinkedInIntegration(userId: string): Promise<LinkedInIntegration | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase.from("linkedin_integrations").select("member_id, access_token_encrypted, expires_at").eq("user_id", userId).maybeSingle();
  if (error || !data || (data.expires_at && Date.parse(String(data.expires_at)) <= Date.now() + 60_000)) return null;
  try {
    return { memberId: String(data.member_id), token: decryptToken(String(data.access_token_encrypted)), expiresAt: data.expires_at ? String(data.expires_at) : null };
  } catch {
    return null;
  }
}

async function publishToLinkedIn(integration: LinkedInIntegration, content: string): Promise<string> {
  const config = await getIntegrationRuntimeConfig("linkedin");
  const apiVersion = /^\d{6}$/.test(config.api_version ?? "") ? config.api_version : "202605";
  const response = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${integration.token}`,
      "Content-Type": "application/json",
      "LinkedIn-Version": apiVersion,
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      author: `urn:li:person:${integration.memberId}`,
      commentary: content,
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`LinkedIn publishing returned ${response.status}. Reconnect and try again.`);
  const postUrn = response.headers.get("x-restli-id");
  if (!postUrn) throw new Error("LinkedIn accepted the request but did not return a post identifier.");
  return postUrn;
}

function normalizePost(row: Record<string, unknown>): LinkedInContentPost {
  return {
    id: String(row.id),
    content: String(row.content ?? ""),
    evidence: Array.isArray(row.evidence) ? row.evidence.map(String) : [],
    status: String(row.status ?? "draft") as LinkedInContentStatus,
    scheduledAt: row.scheduled_at ? String(row.scheduled_at) : null,
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    publishedAt: row.published_at ? String(row.published_at) : null,
    providerPostUrn: row.provider_post_urn ? String(row.provider_post_urn) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

async function readBoundedResponseText(response: Response, maxBytes: number): Promise<string> {
  const declaredHeader = response.headers.get("content-length");
  const declared = declaredHeader === null ? null : Number(declaredHeader);
  if (
    declared !== null
    && (!Number.isSafeInteger(declared) || declared < 0 || declared > maxBytes)
  ) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("LinkedIn profile lookup returned an invalid content length.");
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("LinkedIn profile lookup returned too much data.");
    }
    chunks.push(value);
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(output);
}
