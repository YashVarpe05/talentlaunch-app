export type SupabaseLikeError = {
  code?: string;
  message?: string;
} | null | undefined;

export function isMissingSchemaError(error: SupabaseLikeError): boolean {
  const code = error?.code ?? "";
  const message = (error?.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST204" ||
    code === "PGRST202" ||
    code === "PGRST116" ||
    code === "PGRST205" ||
    message.includes("could not find the table") ||
    (message.includes("relation") && message.includes("does not exist")) ||
    message.includes("schema cache")
  );
}

export function isMissingStorageBucketError(error: SupabaseLikeError): boolean {
  const code = (error?.code ?? "").toLowerCase();
  const message = (error?.message ?? "").toLowerCase();
  return (
    code === "nosuchbucket" ||
    code === "404" ||
    message.includes("bucket not found") ||
    message.includes("not found")
  );
}
