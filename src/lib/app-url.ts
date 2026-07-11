import "server-only";

export function getAppOrigin(): string {
  const configured = process.env.APP_URL?.trim();
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return new URL(configured || (vercelHost ? `https://${vercelHost}` : "http://localhost:3000")).origin;
}
