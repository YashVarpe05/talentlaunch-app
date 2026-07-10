// Shared input limits — every route that accepts user content enforces these
// so no endpoint becomes the unbounded one (memory/DoS + LLM cost control).

/** Max upload size for resume files and other private document uploads (bytes). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/** Max length for pasted/extracted text fields (resume text, JD, markdown). */
export const MAX_TEXT_CHARS = 200_000; // ~50k tokens — far above any real resume/JD
