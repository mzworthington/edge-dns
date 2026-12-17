import * as cloudflare from '@pulumi/cloudflare';
import * as pulumi from '@pulumi/pulumi';
import {
  CanonicalRedirect,
  GitHubPagesOrigin,
  ManagedZone,
  type ZoneBaselineSetting,
} from '@edge-dns/zone';
import {
  aiReadBotSettings,
  edgeStackSettings,
  inventoryAiReadAccess,
  inventoryCanonicalRedirectTo,
  inventoryGithubPagesHost,
  inventoryTxtRecords,
  legacyGithubPagesWwwRecordUrn,
  zoneSlug as slugifyZone,
} from './zones';

const config = new pulumi.Config();
const { accountId, zoneName, manageSettings } = edgeStackSettings(pulumi.getStack());
const aiReadAccess = inventoryAiReadAccess(zoneName);
const zoneType = config.get('zoneType') as
  | 'full'
  | 'partial'
  | 'secondary'
  | 'internal'
  | undefined;

/** Logical resource name: waykit.dev → waykit-dev */
const zoneSlug = slugifyZone(zoneName);

/** Optional override; otherwise vanity `redirectTo` from zones.yaml for this zoneName. */
const canonicalRedirectTo =
  config.get('canonicalRedirectTo') ?? inventoryCanonicalRedirectTo(zoneName);

/** Optional override; otherwise `githubPages` from zones.yaml for this zoneName. */
const githubPagesHost = config.get('githubPagesHost') ?? inventoryGithubPagesHost(zoneName);

if (canonicalRedirectTo && githubPagesHost) {
  throw new Error(
    `Zone ${zoneName} cannot be both a vanity redirect and a GitHub Pages origin`,
  );
}

const baselineSettings: ZoneBaselineSetting[] = manageSettings
  ? [
      { settingId: 'ssl', value: config.get('ssl') ?? 'full' },
      { settingId: 'always_use_https', value: config.get('alwaysUseHttps') ?? 'on' },
      { settingId: 'min_tls_version', value: config.get('minTlsVersion') ?? '1.2' },
      {
        settingId: 'automatic_https_rewrites',
        value: config.get('automaticHttpsRewrites') ?? 'on',
      },
      { settingId: 'tls_1_3', value: config.get('tls13') ?? 'on' },
    ]
  : [];

const managed = new ManagedZone(zoneSlug, {
  accountId,
  zoneName,
  type: zoneType ?? 'full',
  settings: baselineSettings,
});

const redirect = canonicalRedirectTo
  ? new CanonicalRedirect(
      `${zoneSlug}-canonical`,
      {
        zoneId: managed.zoneId,
        zoneName,
        targetHost: canonicalRedirectTo,
        wwwRecordAliases: [
          legacyGithubPagesWwwRecordUrn(pulumi.getStack(), pulumi.getProject(), zoneName),
        ],
      },
      { parent: managed },
    )
  : undefined;

const githubPages = githubPagesHost
  ? new GitHubPagesOrigin(
      `${zoneSlug}-github-pages`,
      {
        accountId,
        zoneId: managed.zoneId,
        zoneName,
        githubIoHost: githubPagesHost,
        challengeToken: config.get('githubPagesChallenge'),
      },
      { parent: managed },
    )
  : undefined;

const aiRead = aiReadAccess
  ? new cloudflare.BotManagement(
      `${zoneSlug}-ai-read`,
      {
        zoneId: managed.zoneId,
        ...aiReadBotSettings(),
      },
      { parent: managed },
    )
  : undefined;

const txtRecords = inventoryTxtRecords(zoneName).map((record) => {
  const slug = record.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return new cloudflare.DnsRecord(
    `${zoneSlug}-txt-${slug}`,
    {
      zoneId: managed.zoneId,
      name: `${record.name}.${zoneName}`,
      type: 'TXT',
      content: record.content,
      proxied: false,
      ttl: 3600,
      comment: record.comment ?? 'Zone TXT (edge-dns)',
    },
    { parent: managed },
  );
});

export const zoneId = managed.zoneId;
export const zoneNameOut = zoneName;
export const nameServers = managed.nameServers;
export const manageSettingsOut = manageSettings;
export const canonicalRedirectToOut = canonicalRedirectTo ?? null;
export const canonicalRedirectRulesetId = redirect ? redirect.ruleset.id : null;
export const githubPagesHostOut = githubPagesHost ?? null;
export const githubPagesWwwCnameId = githubPages ? githubPages.wwwCname.id : null;
export const webAnalyticsSiteTag = githubPages ? githubPages.webAnalytics.siteTag : null;
export const webAnalyticsSiteToken = githubPages ? githubPages.webAnalytics.siteToken : null;
export const webAnalyticsSnippet = githubPages ? githubPages.webAnalyticsSnippet : null;
export const rumProxyHostnameOut = githubPages ? githubPages.rumProxyHostname : null;
export const aiReadAccessOut = aiReadAccess;
export const aiReadBotManagementId = aiRead ? aiRead.id : null;
export const txtRecordIds = txtRecords.map((record) => record.id);
