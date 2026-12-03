/**
 * Well-known throw-away mailbox providers. Bots (and people who want to dodge a verification
 * step) use these because a fresh inbox costs nothing. This list is a speed bump, not a wall:
 * add more with BLOCKED_EMAIL_DOMAINS in server/.env without touching code.
 */
const DISPOSABLE_DOMAINS = [
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamail.biz",
  "guerrillamail.de", "guerrillamailblock.com", "sharklasers.com", "grr.la", "spam4.me", "pokemail.net",
  "10minutemail.com", "10minutemail.net", "10minutemail.co.uk", "20minutemail.com", "tempmail.com",
  "temp-mail.org", "temp-mail.io", "tempmail.net", "tempmailo.com", "tempinbox.com", "tmpmail.org",
  "tmpeml.com", "throwawaymail.com", "yopmail.com", "yopmail.fr", "yopmail.net", "getnada.com",
  "nada.email", "dispostable.com", "trashmail.com", "trashmail.net", "trash-mail.com", "maildrop.cc",
  "mailnesia.com", "fakeinbox.com", "mintemail.com", "mohmal.com", "emailondeck.com", "spamgourmet.com",
  "moakt.com", "burnermail.io", "mytemp.email", "inboxkitten.com", "mailcatch.com", "discard.email",
  "anonbox.net", "byom.de", "mailtemp.net", "mail.tm", "fexbox.org", "dropmail.me", "emailfake.com",
  "crazymailing.com", "harakirimail.com", "mailforspam.com", "spambox.us", "getairmail.com",
];

// Read straight from the environment (not config/env.ts) so the validators that use this stay
// importable on their own, for example in unit tests.
const extraBlocked = (): string[] =>
  (process.env.BLOCKED_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);

let blocked: Set<string> | null = null;
const blockedDomains = (): Set<string> => (blocked ??= new Set([...DISPOSABLE_DOMAINS, ...extraBlocked()]));

/** True when the address belongs to a throw-away mailbox provider (subdomains included). */
export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@").pop() ?? "";
  if (!domain) return false;
  const parts = domain.split(".");
  // "x.mailinator.com" is blocked because "mailinator.com" is.
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (blockedDomains().has(parts.slice(i).join("."))) return true;
  }
  return false;
}
