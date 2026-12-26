export const OLLAMA_CLOUD = "https://ollama.com";

const PRIVATE_HOST =
  /^(localhost\.?$|.*\.(localhost|local|internal)\.?$|0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[)/i;

/**
 * This server makes the request, so without a check anyone who can save a key could point it at our private network.
 * It reads the address as typed. A public name that resolves to a private address is not caught here.
 * Every literal IPv6 address counts as private: nobody needs one for a public server, and there are many ways to spell them.
 */
export function checkServerAddress(raw: string, allowPrivate: boolean): { url: string } | { problem: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { problem: "Enter a full address, such as https://ollama.com" };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { problem: "The address must start with https://" };
  if (u.username || u.password) return { problem: "Leave the user name and password out of the address" };
  if (u.search || u.hash) return { problem: "Leave anything after ? or # out of the address" };
  if (!allowPrivate) {
    if (u.protocol !== "https:") return { problem: "The address must start with https://" };
    if (PRIVATE_HOST.test(u.hostname)) return { problem: "That address is on a private network and cannot be reached" };
  }
  return { url: `${u.origin}${u.pathname.replace(/\/+$/, "")}` };
}
