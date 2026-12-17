import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

/** Zone lifecycle role in this repo. */
export type ZoneRole = 'product' | 'vanity';

export interface ZoneTxtRecord {
  /** Host under the zone, without a trailing dot. */
  name: string;
  content: string;
  comment?: string;
}

export interface ZoneEntry {
  role: ZoneRole;
  /** Canonical host (no scheme) when role is vanity. */
  redirectTo?: string;
  /**
   * GitHub Pages default host (e.g. `mzworthington.github.io`).
   * When set on a product zone, this repo owns apex/www DNS to that origin.
   */
  githubPages?: string;
  manageSettings?: boolean;
  /**
   * Allow AI agents and search crawlers to fetch pages (summaries, retrieval).
   * Encodes dashboard AI Crawler policies: Search/Agents/Training = Allow,
   * Bot Preference Sync off (see docs/ai-read-access.md). Origin robots.txt
   * stays authoritative for voluntary training-scraper Disallows.
   */
  aiReadAccess?: boolean;
  notes?: string;
  /** Relative host under this zone, or the full name ending in the zone. */
  txtRecords?: ZoneTxtRecord[];
}

export interface ZonesInventory {
  accountId: string;
  zones: Record<string, ZoneEntry>;
}

/** Inventory lives at the Pulumi project root (cwd when the program runs). */
const INVENTORY_PATH = path.join(process.cwd(), 'zones.yaml');

const GITHUB_IO_HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.github\.io$/i;

function assertInventory(doc: unknown): ZonesInventory {
  if (!doc || typeof doc !== 'object' || !('zones' in doc)) {
    throw new Error('zones.yaml: missing top-level `zones` map');
  }
  const record = doc as { accountId?: unknown; zones?: unknown };
  const accountId = record.accountId;
  if (typeof accountId !== 'string' || accountId.trim() === '') {
    throw new Error('zones.yaml: missing top-level `accountId`');
  }
  const zones = record.zones as ZonesInventory['zones'];
  if (!zones || typeof zones !== 'object' || Array.isArray(zones)) {
    throw new Error('zones.yaml: `zones` must be a map of domain → entry');
  }

  for (const [name, entry] of Object.entries(zones)) {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`zones.yaml: invalid entry for ${name}`);
    }
    if (entry.role !== 'product' && entry.role !== 'vanity') {
      throw new Error(`zones.yaml: ${name} role must be "product" or "vanity"`);
    }
    if (entry.role === 'vanity') {
      if (!entry.redirectTo || typeof entry.redirectTo !== 'string') {
        throw new Error(`zones.yaml: vanity zone ${name} requires redirectTo`);
      }
      if (entry.githubPages) {
        throw new Error(`zones.yaml: vanity zone ${name} cannot set githubPages`);
      }
    }
    if (entry.aiReadAccess !== undefined && typeof entry.aiReadAccess !== 'boolean') {
      throw new Error(`zones.yaml: ${name} aiReadAccess must be true or false`);
    }
    if (entry.githubPages !== undefined) {
      if (typeof entry.githubPages !== 'string' || !GITHUB_IO_HOST.test(entry.githubPages)) {
        throw new Error(
          `zones.yaml: ${name} githubPages must be a github.io host, e.g. mzworthington.github.io`,
        );
      }
    }
    entry.txtRecords = parseTxtRecords(name, (entry as { txtRecords?: unknown }).txtRecords);
  }

  return { accountId, zones };
}

/** Load and validate the zone inventory. */
export function loadZonesInventory(
  filePath: string = INVENTORY_PATH,
): ZonesInventory {
  const raw = fs.readFileSync(filePath, 'utf8');
  return assertInventory(yaml.load(raw));
}

/** Stack / domain names in stable order. */
export function listZoneStacks(filePath?: string): string[] {
  return Object.keys(loadZonesInventory(filePath).zones).sort((a, b) => a.localeCompare(b));
}

export interface AiReadBotSettings {
  aiAgents: {
    anthropicAgent: 'disabled';
    googleAgent: 'disabled';
    instinct: 'disabled';
    muse: 'disabled';
    openaiAgent: 'disabled';
  };
  aiBotsProtection: 'disabled';
  aiTraining: 'disabled';
  aiUser: 'disabled';
  aisearch: 'disabled';
  botPreferenceSyncEnabled: false;
  /** Keep origin robots.txt authoritative (no content-signal-only preamble). */
  cfRobotsVariant: 'off';
  crawlerProtection: 'disabled';
  isRobotsTxtManaged: false;
}

/**
 * Zone bot policy that lets agents and search crawlers read pages.
 * Maps to Search/Agents/Training = Allow and Bot Preference Sync = off so
 * Cloudflare does not inject Google-Extended Disallow into robots.txt.
 */
export function aiReadBotSettings(): AiReadBotSettings {
  return {
    aiAgents: {
      anthropicAgent: 'disabled',
      googleAgent: 'disabled',
      instinct: 'disabled',
      muse: 'disabled',
      openaiAgent: 'disabled',
    },
    aiBotsProtection: 'disabled',
    // Training = Allow (not "disallow") — avoids Google-Extended opt-out.
    aiTraining: 'disabled',
    // Agents = Allow (chat fetch / browser-use on a person's behalf).
    aiUser: 'disabled',
    // Search = Allow (AI search indexing / grounding).
    aisearch: 'disabled',
    botPreferenceSyncEnabled: false,
    cfRobotsVariant: 'off',
    crawlerProtection: 'disabled',
    isRobotsTxtManaged: false,
  };
}

/** True when this zone should let AI agents and search crawlers read it. */
export function inventoryAiReadAccess(zoneName: string, filePath?: string): boolean {
  const entry = loadZonesInventory(filePath).zones[zoneName];
  if (!entry) {
    throw new Error(`zones.yaml: unknown zone ${zoneName}`);
  }
  return entry.aiReadAccess === true;
}

export function inventoryManageSettings(zoneName: string, filePath?: string): boolean {
  const entry = loadZonesInventory(filePath).zones[zoneName];
  if (!entry) {
    throw new Error(`zones.yaml: unknown zone ${zoneName}`);
  }
  return entry.manageSettings === true;
}

export interface EdgeStackSettings {
  accountId: string;
  zoneName: string;
  manageSettings: boolean;
}

export function edgeStackSettings(stack: string, filePath?: string): EdgeStackSettings {
  const inventory = loadZonesInventory(filePath);
  return {
    accountId: inventory.accountId,
    zoneName: stack,
    manageSettings: inventoryManageSettings(stack, filePath),
  };
}

export function inventoryCanonicalRedirectTo(
  zoneName: string,
  filePath?: string,
): string | undefined {
  const entry = loadZonesInventory(filePath).zones[zoneName];
  if (!entry || entry.role !== 'vanity') {
    return undefined;
  }
  return entry.redirectTo;
}

/**
 * GitHub Pages origin host for a zone from inventory.
 * Undefined when the zone does not publish via GitHub Pages.
 */
export function inventoryGithubPagesHost(
  zoneName: string,
  filePath?: string,
): string | undefined {
  const entry = loadZonesInventory(filePath).zones[zoneName];
  if (!entry || entry.role !== 'product') {
    return undefined;
  }
  return entry.githubPages;
}

/** TXT hosts declared on a zone. Names are relative to the zone. */
export function inventoryTxtRecords(zoneName: string, filePath?: string): ZoneTxtRecord[] {
  const entry = loadZonesInventory(filePath).zones[zoneName];
  if (!entry) {
    throw new Error(`zones.yaml: unknown zone ${zoneName}`);
  }
  return entry.txtRecords ?? [];
}

function parseTxtRecords(zoneName: string, raw: unknown): ZoneTxtRecord[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`zones.yaml: ${zoneName} txtRecords must be a list`);
  }
  return raw.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`zones.yaml: ${zoneName} txtRecords[${index}] must be a map`);
    }
    const record = item as { name?: unknown; content?: unknown; comment?: unknown };
    if (typeof record.name !== 'string' || record.name.trim() === '') {
      throw new Error(`zones.yaml: ${zoneName} txtRecords[${index}] requires name`);
    }
    if (typeof record.content !== 'string' || record.content.trim() === '') {
      throw new Error(`zones.yaml: ${zoneName} txtRecords[${index}] requires content`);
    }
    const parsed: ZoneTxtRecord = {
      name: relativeTxtName(zoneName, record.name.trim()),
      content: record.content.trim(),
    };
    if (typeof record.comment === 'string' && record.comment.trim() !== '') {
      parsed.comment = record.comment.trim();
    }
    return parsed;
  });
}

function relativeTxtName(zoneName: string, name: string): string {
  const suffix = `.${zoneName}`;
  const relative = name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
  if (relative === '' || relative === '@' || relative.startsWith('.') || relative.endsWith('.')) {
    throw new Error(`zones.yaml: ${zoneName} txtRecords name must be a host under the zone`);
  }
  return relative;
}

/** Logical resource slug: eval-driven-development.dev → eval-driven-development-dev */
export function zoneSlug(zoneName: string): string {
  return zoneName.replace(/\./g, '-');
}

/**
 * URN of the GitHubPagesOrigin www CNAME. Vanity www A records alias this so a
 * githubPages → vanity cutover is a replace (Cloudflare error 81054 otherwise).
 * Keep in sync with `scripts/vanity-cutover.cjs`.
 */
export function legacyGithubPagesWwwRecordUrn(
  stack: string,
  project: string,
  zoneName: string,
): string {
  const slug = zoneSlug(zoneName);
  return (
    `urn:pulumi:${stack}::${project}::edge-dns:zone:ManagedZone$edge-dns:zone:GitHubPagesOrigin` +
    `$cloudflare:index/dnsRecord:DnsRecord::${slug}-github-pages-www`
  );
}
