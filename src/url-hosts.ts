import { PureParseError } from "./errors";

const HOST_ENTRY_PATTERN =
  /^(?:\*\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;

export type HostCheckFn = (normalizedUrl: string) => string | null;

export function compileHostAllowlist(hosts: readonly string[] | undefined): HostCheckFn | null {
  if (hosts === undefined) {
    return null;
  }

  const exactHosts = new Set<string>();
  const wildcardSuffixes: string[] = [];

  for (const rawEntry of hosts) {
    if (typeof rawEntry !== "string") {
      throw new PureParseError("Option 'allowedHosts' entries must be strings", "UNSAFE_CONFIG");
    }
    const entry = rawEntry.trim().toLowerCase();
    if (!entry || !HOST_ENTRY_PATTERN.test(entry)) {
      throw new PureParseError(`Invalid allowedHosts entry '${rawEntry}'`, "UNSAFE_CONFIG");
    }
    if (entry.startsWith("*.")) {
      wildcardSuffixes.push(entry.slice(1)); // ".example.com"
    } else {
      exactHosts.add(entry);
    }
  }

  return (normalizedUrl: string): string | null => {
    let urlToParse: string;
    if (normalizedUrl.startsWith("//")) {
      urlToParse = `https:${normalizedUrl}`;
    } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(normalizedUrl)) {
      urlToParse = normalizedUrl;
    } else {
      return null;
    }

    let hostname: string;
    try {
      hostname = new URL(urlToParse).hostname.toLowerCase();
    } catch {
      return "invalid-host";
    }

    if (!hostname) {
      return "invalid-host";
    }
    if (exactHosts.has(hostname)) {
      return null;
    }
    for (const suffix of wildcardSuffixes) {
      if (hostname.endsWith(suffix) && hostname.length > suffix.length) {
        return null;
      }
    }
    return hostname;
  };
}
