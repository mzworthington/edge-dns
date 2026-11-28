#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const script = path.join(__dirname, 'read-hosting-yaml.sh');

describe('read-hosting-yaml', () => {
  it('emits real scalars and drops placeholders, comments, and list items', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'read-hosting-'));
    const hosting = path.join(dir, 'hosting.yaml');
    fs.writeFileSync(
      hosting,
      [
        '# comment',
        '',
        'accountId: acct-1',
        'zoneId: zone-1',
        'pagesProjectName: www',
        'pagesHostnames:',
        '  - www.example.com',
        'ignored: YOUR_BUCKET',
        'docsUrl: https://example.com/guide',
        'accountId: acct-2',
        '',
      ].join('\n'),
    );

    const result = spawnSync('bash', [script, hosting], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      result.stdout,
      [
        'accountId\tacct-1',
        'zoneId\tzone-1',
        'pagesProjectName\twww',
        'docsUrl\thttps://example.com/guide',
        'accountId\tacct-2',
        '',
      ].join('\n'),
    );
  });
});
