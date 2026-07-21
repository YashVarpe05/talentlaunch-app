export const GITHUB_PROFILE_README_PATHS = {
  readme: "README.md",
  darkBanner: "assets/profile/dark.svg",
  lightBanner: "assets/profile/light.svg",
} as const;

export const GITHUB_PROFILE_README_PACKAGE_SCHEMA_VERSION = "1.0" as const;
export const GITHUB_PROFILE_README_MAX_MARKDOWN_CHARS = 100_000;

export type GithubProfileSocial = "github" | "linkedin" | "portfolio" | "twitter";

export type GithubProfileReadmeInput = {
  username: string;
  displayName?: string | null;
  roles?: readonly string[];
  facts?: {
    location?: string | null;
    education?: string | null;
    focus?: string | null;
    portfolio?: string | null;
    email?: string | null;
  };
  skills?: readonly string[];
  socials?: readonly GithubProfileSocial[];
  markdownBody: string;
};

export type GithubProfileReadmeFile = {
  path: (typeof GITHUB_PROFILE_README_PATHS)[keyof typeof GITHUB_PROFILE_README_PATHS];
  content: string;
};

export type GithubProfileReadmePackage = {
  schemaVersion: typeof GITHUB_PROFILE_README_PACKAGE_SCHEMA_VERSION;
  files: GithubProfileReadmeFile[];
};

export function isGithubProfileReadmePackage(value: unknown): value is GithubProfileReadmePackage {
  if (!value || typeof value !== "object") return false;
  const candidate = value as { schemaVersion?: unknown; files?: unknown };
  if (candidate.schemaVersion !== GITHUB_PROFILE_README_PACKAGE_SCHEMA_VERSION || !Array.isArray(candidate.files)) {
    return false;
  }
  const expectedPaths = [
    GITHUB_PROFILE_README_PATHS.readme,
    GITHUB_PROFILE_README_PATHS.darkBanner,
    GITHUB_PROFILE_README_PATHS.lightBanner,
  ];
  return candidate.files.length === expectedPaths.length && candidate.files.every((file, index) => {
    if (!file || typeof file !== "object") return false;
    const entry = file as { path?: unknown; content?: unknown };
    return entry.path === expectedPaths[index] && typeof entry.content === "string" && entry.content.length > 0;
  });
}

type BannerProfile = {
  username: string;
  displayName: string;
  roles: string[];
  facts: { label: string; value: string }[];
  skills: string[];
  socials: GithubProfileSocial[];
};

type Palette = {
  background: string;
  panel: string;
  panelRaised: string;
  text: string;
  muted: string;
  subtle: string;
  border: string;
  accent1: string;
  accent2: string;
  accent3: string;
  shadow: string;
};

const PALETTES: Record<"dark" | "light", Palette> = {
  dark: {
    background: "#030712",
    panel: "#0f172a",
    panelRaised: "#111c31",
    text: "#f8fafc",
    muted: "#94a3b8",
    subtle: "#64748b",
    border: "#ffffff",
    accent1: "#7c3aed",
    accent2: "#22d3ee",
    accent3: "#10b981",
    shadow: "#000000",
  },
  light: {
    background: "#ffffff",
    panel: "#f8fafc",
    panelRaised: "#ffffff",
    text: "#0f172a",
    muted: "#475569",
    subtle: "#64748b",
    border: "#0f172a",
    accent1: "#2563eb",
    accent2: "#06b6d4",
    accent3: "#10b981",
    shadow: "#0f172a",
  },
};

const ASCII_PORTRAIT = [
  "       __________",
  "      / ________ /|",
  "     / / _____ / / |",
  "    /_/ /_____/ /  |",
  "    |  _______ |   |",
  "    | |  >_  | |   |",
  "    | |      | |  /",
  "    | |______| | /",
  "    |__________|/",
  "       /|  |\\",
  "      /_|__|_\\",
];

const SOCIAL_LABELS: Record<GithubProfileSocial, string> = {
  github: "GITHUB",
  linkedin: "LINKEDIN",
  portfolio: "PORTFOLIO",
  twitter: "X / TWITTER",
};

function cleanText(value: string | null | undefined, maxLength: number): string {
  const normalized = (value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(normalized).slice(0, maxLength).join("");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function uniqueText(values: readonly string[] | undefined, limit: number, maxLength: number): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values ?? []) {
    const cleaned = cleanText(value, maxLength);
    const key = cleaned.toLocaleLowerCase("en-US");
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length === limit) break;
  }
  return result;
}

function normalizeUsername(value: string): string {
  const username = cleanText(value, 39);
  if (
    !/^[A-Za-z0-9-]+$/.test(username)
    || username.startsWith("-")
    || username.endsWith("-")
    || username.includes("--")
  ) {
    throw new Error("A valid GitHub username is required.");
  }
  return username;
}

function normalizeInput(input: GithubProfileReadmeInput): BannerProfile {
  const username = normalizeUsername(input.username);
  const displayName = cleanText(input.displayName, 48) || `@${username}`;
  const roles = uniqueText(input.roles, 2, 42);
  const skills = uniqueText(input.skills, 10, 20);
  const facts = [
    ["LOCATION", cleanText(input.facts?.location, 54)],
    ["EDUCATION", cleanText(input.facts?.education, 54)],
    ["FOCUS", cleanText(input.facts?.focus, 54)],
    ["PORTFOLIO", cleanText(input.facts?.portfolio, 54)],
    ["EMAIL", cleanText(input.facts?.email, 54)],
  ]
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([label, value]) => ({ label, value }));
  const socials = [...new Set<GithubProfileSocial>(["github", ...(input.socials ?? [])])]
    .filter((social): social is GithubProfileSocial => social in SOCIAL_LABELS)
    .slice(0, 4);

  return {
    username,
    displayName,
    roles: roles.length ? roles : ["Developer profile"],
    facts,
    skills: skills.length ? skills : ["Public projects"],
    socials,
  };
}

function renderAscii(): string {
  return ASCII_PORTRAIT.map((line, index) => {
    const y = 178 + index * 23;
    const revealAt = ((index + 1) / (ASCII_PORTRAIT.length + 2)).toFixed(3);
    return `<text x="74" y="${y}" opacity="0.94">${escapeXml(line)}<animate attributeName="opacity" values="0;0;0.94" keyTimes="0;${revealAt};1" begin="0s" dur="1.7s" fill="freeze"/></text>`;
  }).join("");
}

function renderFacts(profile: BannerProfile, palette: Palette): string {
  const facts = profile.facts.length
    ? profile.facts
    : [{ label: "PROFILE", value: `github.com/${profile.username}` }];
  return facts.map(({ label, value }, index) => {
    const y = 272 + index * 27;
    const revealAt = (0.48 + index * 0.07).toFixed(2);
    return `<g opacity="1"><animate attributeName="opacity" values="0;0;1" keyTimes="0;${revealAt};1" begin="0s" dur="2.2s" fill="freeze"/><text x="500" y="${y}" fill="${palette.muted}" font-size="12" font-weight="700">${escapeXml(label)}</text><text x="598" y="${y}" fill="${palette.text}" font-size="14">${escapeXml(value)}</text></g>`;
  }).join("");
}

function renderSkillPills(profile: BannerProfile, palette: Palette): string {
  let x = 500;
  let y = 435;
  return profile.skills.map((skill, index) => {
    const width = Math.min(112, Math.max(62, 24 + skill.length * 6));
    if (x + width > 1112) {
      x = 500;
      y += 40;
    }
    const currentX = x;
    x += width + 10;
    const delay = (index * 0.22).toFixed(2);
    return `<g><rect x="${currentX}" y="${y}" width="${width}" height="30" rx="8" fill="${palette.panelRaised}" stroke="url(#accent)" stroke-opacity="0.42"><animate attributeName="stroke-opacity" values="0.32;0.72;0.32" begin="${delay}s" dur="4.8s" repeatCount="indefinite"/></rect><text x="${currentX + width / 2}" y="${y + 20}" fill="${palette.text}" font-size="12" text-anchor="middle">${escapeXml(skill)}</text></g>`;
  }).join("");
}

function renderSocials(profile: BannerProfile, palette: Palette): string {
  return profile.socials.map((social, index) => {
    const x = 500 + index * 142;
    return `<g transform="translate(${x} 542)"><circle cx="5" cy="-4" r="4" fill="${palette.accent2}"><animate attributeName="opacity" values="0.55;1;0.55" begin="${index * 0.3}s" dur="3.6s" repeatCount="indefinite"/></circle><text x="18" y="0" fill="${palette.muted}" font-size="11" font-weight="700">${SOCIAL_LABELS[social]}</text></g>`;
  }).join("");
}

function renderBanner(profile: BannerProfile, mode: "dark" | "light"): string {
  const palette = PALETTES[mode];
  const title = `${profile.displayName} GitHub profile banner`;
  const roleLine = profile.roles.join(" / ");
  const roleWidth = Math.min(600, Math.max(180, Math.round(roleLine.length * 10.2)));
  const cursorEnd = 500 + roleWidth;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="610" viewBox="0 0 1180 610" role="img" aria-labelledby="${mode}-title ${mode}-description" preserveAspectRatio="xMidYMid meet">
  <title id="${mode}-title">${escapeXml(title)}</title>
  <desc id="${mode}-description">Animated terminal profile showing ${escapeXml(profile.displayName)}, professional focus, verified skills, and public developer links.</desc>
  <defs>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${palette.accent1}"><animate attributeName="stop-color" values="${palette.accent1};${palette.accent2};${palette.accent1}" dur="12s" repeatCount="indefinite"/></stop>
      <stop offset="0.52" stop-color="${palette.accent2}"><animate attributeName="stop-color" values="${palette.accent2};${palette.accent3};${palette.accent2}" dur="12s" repeatCount="indefinite"/></stop>
      <stop offset="1" stop-color="${palette.accent3}"><animate attributeName="stop-color" values="${palette.accent3};${palette.accent1};${palette.accent3}" dur="12s" repeatCount="indefinite"/></stop>
    </linearGradient>
    <radialGradient id="glow-left" cx="0" cy="0" r="1" gradientTransform="translate(188 202) rotate(38) scale(390 330)"><stop stop-color="${palette.accent1}" stop-opacity="0.24"/><stop offset="1" stop-color="${palette.accent1}" stop-opacity="0"/></radialGradient>
    <radialGradient id="glow-right" cx="0" cy="0" r="1" gradientTransform="translate(1010 476) rotate(-138) scale(390 310)"><stop stop-color="${palette.accent3}" stop-opacity="0.17"/><stop offset="1" stop-color="${palette.accent3}" stop-opacity="0"/></radialGradient>
    <linearGradient id="reflection" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${palette.border}" stop-opacity="0.10"/><stop offset="1" stop-color="${palette.border}" stop-opacity="0"/></linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="ascii-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="noise" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.78" numOctaves="2" seed="9"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0.16 0"/></filter>
    <clipPath id="terminal-clip"><rect x="466" y="48" width="680" height="526" rx="16"/></clipPath>
    <clipPath id="typing-clip"><rect x="500" y="184" width="${roleWidth}" height="42"><animate attributeName="width" values="0;${roleWidth};${roleWidth};0" keyTimes="0;0.34;0.86;1" dur="8s" repeatCount="indefinite"/></rect></clipPath>
  </defs>
  <rect width="1180" height="610" rx="24" fill="${palette.background}"/>
  <rect width="1180" height="610" rx="24" fill="url(#glow-left)"/>
  <rect width="1180" height="610" rx="24" fill="url(#glow-right)"/>
  <rect x="42" y="47" width="1096" height="540" rx="24" fill="${palette.shadow}" opacity="0.16" filter="url(#shadow)"/>
  <rect x="34" y="32" width="1112" height="546" rx="22" fill="${palette.panel}" fill-opacity="0.93" stroke="${palette.border}" stroke-opacity="0.08"/>
  <rect x="35" y="33" width="1110" height="150" rx="21" fill="url(#reflection)"/>
  <rect x="35" y="33" width="1110" height="544" rx="21" fill="${palette.muted}" opacity="0.025" filter="url(#noise)"/>
  <rect x="34" y="32" width="1112" height="546" rx="22" fill="none" stroke="url(#accent)" stroke-width="2" stroke-dasharray="170 2210"><animate attributeName="stroke-dashoffset" values="2380;0" dur="9s" repeatCount="indefinite"/></rect>
  <path d="M450 48V562" stroke="${palette.border}" stroke-opacity="0.08"/>
  <g opacity="0.7">
    <circle r="2.5" fill="${palette.accent2}"><animateMotion path="M82 520 C130 410 90 220 188 92" dur="12s" repeatCount="indefinite"/></circle>
    <circle r="2" fill="${palette.accent3}"><animateMotion path="M320 92 C390 210 300 430 412 520" dur="15s" repeatCount="indefinite"/></circle>
    <circle r="2.5" fill="${palette.accent1}"><animateMotion path="M1080 506 C1010 382 1110 210 1018 86" dur="13s" repeatCount="indefinite"/></circle>
  </g>
  <g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">
    <text x="70" y="82" fill="${palette.muted}" font-size="12" font-weight="700">PROFILE://ASCII-SIGNAL</text>
    <g fill="url(#accent)" font-size="16" filter="url(#ascii-glow)">
      <animateTransform attributeName="transform" type="translate" values="0 0;0 -5;0 0" dur="6.5s" repeatCount="indefinite"/>
      ${renderAscii()}
    </g>
    <text x="70" y="472" fill="${palette.muted}" font-size="12">@${escapeXml(profile.username)}</text>
    <text x="70" y="502" fill="${palette.text}" font-size="14">public evidence: ready</text>
    <rect x="70" y="520" width="9" height="18" rx="1" fill="${palette.accent2}"><animate attributeName="opacity" values="1;0;1" dur="0.9s" repeatCount="indefinite"/></rect>
  </g>
  <g clip-path="url(#terminal-clip)" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">
    <circle cx="500" cy="72" r="5" fill="#fb7185"/><circle cx="519" cy="72" r="5" fill="#fbbf24"/><circle cx="538" cy="72" r="5" fill="#34d399"/>
    <text x="562" y="77" fill="${palette.muted}" font-size="12">talentlaunch://github/profile</text>
    <text x="500" y="128" fill="${palette.accent2}" font-size="15">$ whoami</text>
    <g opacity="1"><animate attributeName="opacity" from="0" to="1" begin="0s" dur="0.55s" fill="freeze"/><text x="500" y="174" fill="${palette.text}" font-family="Inter, ui-sans-serif, system-ui, sans-serif" font-size="34" font-weight="700">${escapeXml(profile.displayName)}</text></g>
    <g clip-path="url(#typing-clip)"><text x="500" y="214" fill="url(#accent)" font-size="17">${escapeXml(roleLine)}</text></g>
    <rect x="${cursorEnd}" y="193" width="8" height="25" rx="1" fill="${palette.accent3}"><animate attributeName="x" values="500;${cursorEnd};${cursorEnd};500" keyTimes="0;0.34;0.86;1" dur="8s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0;1" dur="0.8s" repeatCount="indefinite"/></rect>
    <path d="M500 244H1110" stroke="${palette.border}" stroke-opacity="0.08"/>
    ${renderFacts(profile, palette)}
    <text x="500" y="410" fill="${palette.muted}" font-size="12" font-weight="700">VERIFIED SKILLS</text>
    ${renderSkillPills(profile, palette)}
    ${renderSocials(profile, palette)}
  </g>
  <rect x="35" y="48" width="1110" height="2" fill="url(#accent)" opacity="0.25"><animate attributeName="y" values="48;572;48" dur="7.5s" repeatCount="indefinite"/></rect>
</svg>`;
}

function renderReadme(profile: BannerProfile, markdownBody: string): string {
  const body = markdownBody.trim();
  if (!body) throw new Error("Profile README content is required.");
  if (body.length > GITHUB_PROFILE_README_MAX_MARKDOWN_CHARS) throw new Error("Profile README content is too large.");
  const alt = escapeXml(`${profile.displayName} developer profile with roles, verified skills, and public project evidence.`);
  return `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="${GITHUB_PROFILE_README_PATHS.darkBanner}">
  <source media="(prefers-color-scheme: light)" srcset="${GITHUB_PROFILE_README_PATHS.lightBanner}">
  <img alt="${alt}" src="${GITHUB_PROFILE_README_PATHS.darkBanner}" width="100%">
</picture>

${body}
`;
}

export function buildGithubProfileReadmeFiles(input: GithubProfileReadmeInput): GithubProfileReadmeFile[] {
  const profile = normalizeInput(input);
  return [
    { path: GITHUB_PROFILE_README_PATHS.readme, content: renderReadme(profile, input.markdownBody) },
    { path: GITHUB_PROFILE_README_PATHS.darkBanner, content: renderBanner(profile, "dark") },
    { path: GITHUB_PROFILE_README_PATHS.lightBanner, content: renderBanner(profile, "light") },
  ];
}

export function buildGithubProfileReadmePackage(input: GithubProfileReadmeInput): GithubProfileReadmePackage {
  return {
    schemaVersion: GITHUB_PROFILE_README_PACKAGE_SCHEMA_VERSION,
    files: buildGithubProfileReadmeFiles(input),
  };
}
