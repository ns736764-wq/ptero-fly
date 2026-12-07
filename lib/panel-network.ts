import "server-only";
import { lookup } from "node:dns/promises";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Agent, fetch, WebSocket, type RequestInit } from "undici";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) {
  blocked.addSubnet(address, prefix, "ipv4");
}
// Only global unicast IPv6 is eligible. Exclude transition ranges that embed IPv4.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2001::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");

function publicAddress(address: string) {
  if (isIP(address) === 4) return !blocked.check(address, "ipv4");
  return isIP(address) === 6 && globalV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
}

function validateHost(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (url.username || url.password ||
      (isIP(host) ? !publicAddress(host) : !host.includes(".") || /\.(localhost|local|internal)$/.test(host))) {
    throw Error("Invalid hosting configuration");
  }
}

export function validatePanelUrl(raw: string): string {
  const url = new URL(raw.trim());
  if (url.protocol !== "https:") throw Error("Invalid hosting configuration");
  validateHost(url);
  return url.origin;
}

export function validateRemoteHttpsUrl(raw: string): string {
  const url = new URL(raw.trim());
  if (url.protocol !== "https:") throw Error("Only HTTPS URLs are supported");
  validateHost(url);
  return url.href;
}

// Resolve at socket creation. TLS still authenticates the original hostname,
// and the connector can only dial addresses from this checked DNS answer.
export const publicLookup: LookupFunction = (host, options, callback) => {
  void lookup(host, { all: true }).then((addresses) => {
    if (!addresses.length || addresses.some(({ address }) => !publicAddress(address))) {
      throw Error("Invalid hosting configuration");
    }
    const eligible = addresses.filter(({ family }) => !options.family || family === options.family);
    if (!eligible.length) throw Error("No matching panel address");
    if (options.all) callback(null, eligible);
    else callback(null, eligible[0].address, eligible[0].family);
  }).catch((error: Error) => callback(error, ""));
};

const dispatcher = new Agent({ connect: { lookup: publicLookup } });

export function panelFetch(url: URL, options: RequestInit) {
  validatePanelUrl(url.href);
  return fetch(url, { ...options, redirect: "error", dispatcher });
}

export function wingsWebSocket(raw: string, panel: string) {
  const url = new URL(raw);
  if (url.protocol !== "wss:" && url.protocol !== "ws:") throw Error("Invalid Wings URL");
  validateHost(url);
  return new WebSocket(url, { headers: { Origin: validatePanelUrl(panel) }, dispatcher });
}
