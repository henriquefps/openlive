// SPDX-License-Identifier: AGPL-3.0-only
// The leak check's rules: personal data, ids of a real instance and secrets in committed files.
// Every hit has a file and a line; the value of an instance-specific id is never printed.
// The patterns are written so this file does not match itself (`cach[y]os`), and the tests build
// their planted leaks from pieces: the check runs over the whole tree, this directory included.
export interface Hit {
  file: string;
  /** 1-based; 0 for a finding about the file itself. */
  line: number;
  rule: string;
}

/** Addresses committed files may contain (the check flags every other e-mail address). */
const EMAIL_ALLOWED: readonly RegExp[] = [
  /@(?:[a-z0-9-]+\.)*example\.(?:com|org|net|test)$/i,
  /@users\.noreply\.github\.com$/i,
  /^noreply@/i,
  /@resend\.dev$/i,
  /@openlive\.invalid$/i,
  // The maintainer's public contact (CODE_OF_CONDUCT.md, SECURITY.md).
  /^contact@hfps\.dev$/i,
];

// The application ids are the one allowed use of the maintainer's domain: the helper's Flatpak id,
// its KWin D-Bus names (dev.hfps.openlive.…) and the mobile app's Android application id and iOS
// bundle id (dev.hfps.openlive) share the reverse-domain namespace.
const APP_ID = /dev\.hfps\.(?:OpenliveHelper|openlive)\b/g;
// The maintainer's public contact address, the only other use of the domain allowed.
const PUBLIC_CONTACT = /contact@hfps\.dev/gi;

interface LineRule {
  rule: string;
  pattern: RegExp;
  /** Files the rule does not apply to. */
  skip?: RegExp;
}

const LOCKFILE = /(^|\/)pnpm-lock\.yaml$|(^|\/)go\.sum$/;

const LINE_RULES: readonly LineRule[] = [
  { rule: 'personal domain of the maintainer', pattern: /hfps\.dev|krstori[e]s/i },
  { rule: 'personal reverse-domain id other than the app ids', pattern: /dev\.hfps\./ },
  {
    rule: 'personal e-mail provider',
    pattern: /@(?:hotmail|outlook|live|msn)\.(?:com|net|org|co\.[a-z]{2})\b/i,
  },
  {
    rule: 'private machine name',
    pattern: /cach[y]os|\bcach[y]\b|\b(?:mac-min[i]|macbook-ai[r])-de-/i,
  },
  {
    rule: 'tailnet name or address (VPN)',
    pattern:
      /tailscal[e]|\.ts\.net\b|\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/i,
  },
  {
    rule: 'home directory of a real user',
    pattern:
      /\/home\/(?!me\b|user\b|runner\b|name\b|you\b)[a-z][\w-]*\/|\/Users\/(?!me\b|user\b)\w+\/|C:\\Users\\/,
  },
  // gitleaks-style secret patterns.
  { rule: 'private key block', pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/ },
  { rule: 'AWS access key id', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  {
    rule: 'GitHub token',
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/,
  },
  { rule: 'Slack token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
  { rule: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { rule: 'Stripe key', pattern: /\b[sr]k_live_[A-Za-z0-9]{16,}/ },
  { rule: 'Resend API key', pattern: /\bre_[A-Za-z0-9]{24,}\b/ },
  { rule: 'Cloudflare token', pattern: /\bcf[a-z]{2}_[A-Za-z0-9]{30,}/ },
  {
    rule: 'JSON Web Token',
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/,
  },
  {
    rule: 'secret assigned a literal value',
    pattern:
      /(?:secret|token|passw(?:or)?d|api[_-]?key|private[_-]?key)["']?\s*[:=]\s*["'][A-Za-z0-9+/_-]{24,}["']/i,
    // The protocol fixtures hold made-up base64 values.
    skip: /(^|\/)go\.sum$|^pnpm-lock\.yaml$|^packages\/protocol\/fixtures\//,
  },
  {
    rule: 'Cloudflare account id (32 hex digits)',
    pattern: /(?<![0-9a-zA-Z])[0-9a-f]{32}(?![0-9a-zA-Z])/,
    // Wrangler stamps a hash of its type inputs on the first lines of the generated types.
    skip: /(^|\/)(pnpm-lock\.yaml|go\.sum|worker-configuration\.d\.ts)$/,
  },
];

/** A UUID that looks real: not made of repeated digits, so fixtures must be obviously fake. */
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
function looksReal(uuid: string): boolean {
  const groups = uuid.toLowerCase().split('-');
  const trivial = groups.filter((g) => /^(.)\1*$/.test(g)).length;
  return trivial < 3;
}

// A domain ends in a letter label, so `pkg@1.4.8` and `pnpm@12.15.0` are not addresses.
const EMAIL = /[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z][A-Za-z-]+\b/g;

const FORBIDDEN_FILES: readonly { rule: string; pattern: RegExp }[] = [
  { rule: 'secrets file', pattern: /(^|\/)\.secrets\.(?!example$)/ },
  { rule: 'dev vars file', pattern: /(^|\/)\.dev\.vars(?:\..*)?$(?<!\.example)/ },
  { rule: 'instance file', pattern: /(^|\/)\.instance\.[^/]*\.json$/ },
  {
    rule: 'generated Wrangler config of an instance',
    pattern: /(^|\/)wrangler\.[^/]*\.generated\.jsonc$/,
  },
  { rule: 'environment file', pattern: /(^|\/)\.env(?:\..*)?$(?<!\.example)/ },
  { rule: 'key or certificate file', pattern: /\.(?:pem|key|p12|pfx|crt)$/ },
  { rule: 'local agent notes', pattern: /(^|\/)CLAUDE\.local\.md$/ },
];

export interface CheckInput {
  /** Committed paths and the content of each one (a Buffer is a binary file). */
  files: ReadonlyMap<string, string | Buffer>;
  /** Values that identify the real instance (account, D1, SFU app ids...), read at runtime. */
  instanceValues: readonly string[];
}

/** Scans the files and returns every hit. Nothing here prints a secret value. */
export function leakCheck({ files, instanceValues }: CheckInput): Hit[] {
  const hits: Hit[] = [];
  const instance = instanceValues.map((v) => v.toLowerCase());
  for (const [file, content] of files) {
    for (const f of FORBIDDEN_FILES) {
      if (f.pattern.test(file)) hits.push({ file, line: 0, rule: f.rule });
    }
    if (typeof content !== 'string') continue;
    const lines = content.split('\n');
    lines.forEach((raw, i) => {
      const line = raw
        .replace(APP_ID, 'APP_ID')
        .replace(PUBLIC_CONTACT, 'contact@openlive.invalid');
      const at = i + 1;
      for (const r of LINE_RULES) {
        if (r.skip?.test(file)) continue;
        if (r.pattern.test(line)) hits.push({ file, line: at, rule: r.rule });
      }
      if (!LOCKFILE.test(file)) {
        for (const m of line.matchAll(UUID)) {
          if (looksReal(m[0]))
            hits.push({ file, line: at, rule: 'UUID that looks like a real resource id' });
        }
      }
      const lower = line.toLowerCase();
      instance.forEach((value, n) => {
        if (lower.includes(value))
          hits.push({ file, line: at, rule: `value of the real instance (#${n + 1})` });
      });
      for (const m of LOCKFILE.test(file) || file === 'THIRD_PARTY_NOTICES'
        ? []
        : line.matchAll(EMAIL)) {
        if (
          !EMAIL_ALLOWED.some((re) => re.test(m[0])) &&
          !/\.(?:png|svg|jpg|jpe?g|webp)$/i.test(m[0])
        ) {
          hits.push({ file, line: at, rule: 'e-mail address that is not on the allowlist' });
        }
      }
    });
  }
  return hits;
}

/** UUIDs and 32-hex ids found in the values of the real instance's files (JSON or JSONC). */
export function extractInstanceValues(texts: readonly string[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    for (const m of text.matchAll(/"[A-Za-z_]*(?:id|ID|Id)[A-Za-z_]*"\s*:\s*"([^"]{8,})"/g)) {
      const value = m[1] ?? '';
      if (
        /^[0-9a-f]{32}$/i.test(value) ||
        /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
      ) {
        if (looksReal(value) || value.length === 32) found.add(value);
      }
    }
  }
  return [...found];
}
