const MAX_IP_HEADER_LENGTH = 45;

/** Use the edge proxy's client-IP header; never trust a caller-supplied X-Forwarded-For value. */
export function getTrustedClientIp(headers: Headers): string {
  const ip = headers.get("cf-connecting-ip")?.trim();
  if (!ip || ip.length > MAX_IP_HEADER_LENGTH || /[\s,]/.test(ip)) return "unknown";
  return ip;
}

export function isTrustedClientIp(ip: string): boolean {
  return ip !== "unknown";
}