#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const script = path.join(__dirname, 'parse-hosting-yaml.sh');

describe('parse-hosting-yaml', () => {
  it('emits scalar keys once and omits YOUR_ placeholders and yaml lists', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parse-hosting-'));
    const hosting = path.join(dir, 'hosting.yaml');
    fs.writeFileSync(
      hosting,
      [
        'accountId: fe0bb0a89551958509fe4d65883026cc',
        'zoneId: YOUR_ZONE_ID',
        'pagesProjectName: demo',
        'pagesHostnames:',
        '  - demo.example.com',
        'enableWebAnalytics: false',
        '# comment',
        '',
      ].join('\n'),
    );

    const result = spawnSync('bash', [script, hosting], { encoding: 'utf8' });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^accountId=fe0bb0a89551958509fe4d65883026cc$/m);
    assert.match(result.stdout, /^pagesProjectName=demo$/m);
    assert.match(result.stdout, /^enableWebAnalytics=false$/m);
    assert.doesNotMatch(result.stdout, /zoneId/);
    assert.doesNotMatch(result.stdout, /demo\.example\.com/);
  });
});
