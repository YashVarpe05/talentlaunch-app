type SignedUploadInput = {
  signedUrl: string;
  contentType: string;
  fileName: string;
  file: File;
};

function validatedSignedStorageUrl(value: string): URL {
  const url = new URL(value);
  const localDevelopment = (url.hostname === "localhost" || url.hostname === "127.0.0.1") && url.protocol === "http:";
  if (url.protocol !== "https:" && !localDevelopment) {
    throw new Error("Private evidence storage returned an insecure upload URL.");
  }
  if (!url.pathname.includes("/storage/v1/object/upload/sign/") || !url.searchParams.has("token")) {
    throw new Error("Private evidence storage returned an invalid upload URL.");
  }
  return url;
}

/**
 * Uploads only to a pre-authorized Supabase Storage URL. App API calls must
 * continue to use the Clerk-aware authenticated request helper.
 */
export async function uploadToPrivateSignedUrl(input: SignedUploadInput): Promise<void> {
  const target = validatedSignedStorageUrl(input.signedUrl);
  const body = new FormData();
  body.append("cacheControl", "0");
  body.append("", new Blob([input.file], { type: input.contentType }), input.fileName);
  const response = await fetch(target, {
    method: "PUT",
    headers: { "x-upsert": "false" },
    body,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error("A private evidence upload did not complete. Try the analysis again.");
}
