#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

describe('loadZonesInventory', () => {
  it('rejects an inventory that omits the top-level accountId', async () => {
    const { loadZonesInventory } = await import('../zones.ts');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-dns-zones-'));
    const file = path.join(dir, 'zones.yaml');
    fs.writeFileSync(file, 'zones:\n  example.com:\n    role: product\n');

    assert.throws(
      () => loadZonesInventory(file),
      /zones\.yaml: missing top-level `accountId`/,
    );
  });

  it('defaults manageSettings to false when the zone omits it', async () => {
    const { inventoryManageSettings } = await import('../zones.ts');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-dns-zones-'));
    const file = path.join(dir, 'zones.yaml');
    fs.writeFileSync(
      file,
      'accountId: abc123\nzones:\n  example.com:\n    role: product\n',
    );

    assert.equal(inventoryManageSettings('example.com', file), false);
  });

  it('loads the repo inventory accountId', async () => {
    const { loadZonesInventory } = await import('../zones.ts');
    const inventory = loadZonesInventory();
    assert.match(inventory.accountId, /^[a-f0-9]{32}$/);
  });

  it('redirects lang-cli.dev and lan-cli.dev to waykit.dev', async () => {
    const { inventoryCanonicalRedirectTo } = await import('../zones.ts');
    assert.equal(inventoryCanonicalRedirectTo('lang-cli.dev'), 'waykit.dev');
    assert.equal(inventoryCanonicalRedirectTo('lan-cli.dev'), 'waykit.dev');
  });

  it('lets agents and search crawlers read workspace product zones', async () => {
    const { inventoryAiReadAccess, aiReadBotSettings } = await import('../zones.ts');
    const source = fs.readFileSync(path.join(__dirname, '..', 'index.ts'), 'utf8');
    const guide = fs.readFileSync(path.join(__dirname, '..', 'docs', 'ai-read-access.md'), 'utf8');

    assert.equal(inventoryAiReadAccess('mzworthington.co.uk'), true);
    assert.equal(inventoryAiReadAccess('archlens.dev'), true);
    assert.equal(inventoryAiReadAccess('waykit.dev'), true);
    assert.equal(inventoryAiReadAccess('romini.party'), true);
    assert.equal(inventoryAiReadAccess('yusur.co.uk'), true);
    assert.deepEqual(aiReadBotSettings(), {
      aiAgents: {
        anthropicAgent: 'disabled',
        googleAgent: 'disabled',
        instinct: 'disabled',
        muse: 'disabled',
        openaiAgent: 'disabled',
      },
      aiBotsProtection: 'disabled',
      aiTraining: 'disabled',
      aiUser: 'disabled',
      aisearch: 'disabled',
      botPreferenceSyncEnabled: false,
      cfRobotsVariant: 'off',
      crawlerProtection: 'disabled',
      isRobotsTxtManaged: false,
    });
    assert.match(source, /inventoryAiReadAccess\(zoneName\)/);
    assert.match(source, /new cloudflare\.BotManagement\(/);
    assert.match(source, /aiReadBotSettings\(\)/);
    assert.match(guide, /\| Search \| Allow \(do not block\) \|/);
    assert.match(guide, /\| Training \| Allow \(do not block\) \|/);
    assert.match(guide, /botPreferenceSyncEnabled: false/);
    assert.match(guide, /cfRobotsVariant: "off"/);
    assert.match(guide, /Google-Extended/);
  });

  it('resolves a stack from the inventory, including manageSettings when true', async () => {
    const { edgeStackSettings } = await import('../zones.ts');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-dns-zones-'));
    const file = path.join(dir, 'zones.yaml');
    fs.writeFileSync(
      file,
      [
        'accountId: abcdef0123456789abcdef0123456789',
        'zones:',
        '  example.com:',
        '    role: product',
        '    manageSettings: true',
        '  other.com:',
        '    role: vanity',
        '    redirectTo: example.com',
        '',
      ].join('\n'),
    );

    assert.deepEqual(edgeStackSettings('example.com', file), {
      accountId: 'abcdef0123456789abcdef0123456789',
      zoneName: 'example.com',
      manageSettings: true,
    });
  });

  it('verifies the Visual Studio Marketplace publisher on mzworthington.co.uk', async () => {
    const { inventoryTxtRecords } = await import('../zones.ts');
    const source = fs.readFileSync(path.join(__dirname, '..', 'index.ts'), 'utf8');
    assert.deepEqual(inventoryTxtRecords('mzworthington.co.uk'), [
      {
        name: '_visual-studio-marketplace-matthewzworthington',
        content: 'f2e5db22-631f-4c56-965e-545718cb6e70',
        comment: 'Visual Studio Marketplace publisher verification',
      },
    ]);
    assert.match(source, /inventoryTxtRecords\(zoneName\)/);
    assert.match(source, /type: 'TXT'/);
  });
});

describe('index.ts stack settings', () => {
  it('takes accountId, zoneName, and manageSettings from the inventory', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'index.ts'), 'utf8');
    assert.match(source, /edgeStackSettings\(pulumi\.getStack\(\)\)/);
    assert.doesNotMatch(source, /config\.require\('accountId'\)/);
    assert.doesNotMatch(source, /config\.require\('zoneName'\)/);
    assert.doesNotMatch(source, /config\.getBoolean\('manageSettings'\)/);
  });
});
