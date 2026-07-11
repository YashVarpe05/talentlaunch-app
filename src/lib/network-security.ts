import "server-only";

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

type OutboundUrlOptions = {
  allowHttp?: boolean;
  allowPrivateNetwork?: boolean;
};

function hostname(value: string): string {
  return value.replace(/^\[/, "").replace(/\]$/, "").toLowerCase();
}

export function isPrivateNetworkAddress(value: string): boolean {
  const address = hostname(value);
  if (address.startsWith("::ffff:")) return isPrivateNetworkAddress(address.slice(7));

  if (isIP(address) === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 198 && [18, 19].includes(b)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  }

  if (isIP(address) === 6) {
    return (
      address === "::" ||
      address === "::1" ||
      address.startsWith("64:ff9b:") ||
      address.startsWith("fc") ||
      address.startsWith("fd") ||
      /^fe[89ab]/.test(address) ||
      address.startsWith("2001:db8:") ||
      address.startsWith("2001:2:") ||
      address.startsWith("2002:") ||
      address.startsWith("ff")
    );
  }

  return false;
}

function isPrivateHostname(value: string): boolean {
  const host = hostname(value);
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "metadata" ||
    host === "metadata.google.internal" ||
    host === "instance-data" ||
    isPrivateNetworkAddress(host)
  );
}

export function parseOutboundHttpUrl(raw: string, options: OutboundUrlOptions = {}): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:" && !(options.allowHttp && url.protocol === "http:")) {
    throw new Error(options.allowHttp ? "URL must use HTTP or HTTPS." : "URL must use HTTPS.");
  }
  if (url.username || url.password) throw new Error("URL credentials are not allowed.");
  if (!options.allowPrivateNetwork && isPrivateHostname(url.hostname)) {
    throw new Error("Private or local network URLs are not allowed.");
  }
  return url;
}

export async function assertSafeOutboundUrl(
  raw: string,
  options: OutboundUrlOptions = {},
): Promise<URL> {
  const url = parseOutboundHttpUrl(raw, options);
  if (options.allowPrivateNetwork || isIP(hostname(url.hostname))) return url;

  const addresses = await lookup(hostname(url.hostname), { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => isPrivateNetworkAddress(entry.address))) {
    throw new Error("URL resolves to a private or unavailable network address.");
  }
  return url;
}

export function allowPrivateAiEndpoints(): boolean {
  return process.env.ALLOW_PRIVATE_AI_ENDPOINTS === "true";
}
