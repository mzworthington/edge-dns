#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const script = path.join(__dirname, 'apply-hosting-yaml-config.sh');

function installStub(dir, name, body) {
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const command = path.join(bin, name);
  fs.writeFileSync(command, body);
  fs.chmodSync(command, 0o755);
  return bin;
}

describe('apply-hosting-yaml-config', () => {
  it('copies scalar hosting.yaml keys and skips yaml list items', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosting-yaml-'));
    const log = path.join(dir, 'pulumi.log');
    const bin = installStub(dir, 'pulumi', `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(log)}\n`);
    const hosting = path.join(dir, 'hosting.yaml');
    fs.writeFileSync(
      hosting,
      [
        'pagesProjectName: react-cloudflare-template',
        'pagesHostnames:',
        '  - react-cloudflare-template.mzworthington.co.uk',
        'enableWebAnalytics: false',
        '# comment',
        'accountId: fe0bb0a89551958509fe4d65883026cc',
        'zoneId: 5b5c9fb678d8c2139519c278dadb57ef',
        '',
      ].join('\n'),
    );

    const result = spawnSync('bash', [script, hosting], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
    });

    assert.equal(result.status, 0, result.stderr);
    const calls = fs.readFileSync(log, 'utf8');
    assert.match(calls, /^config set pagesProjectName react-cloudflare-template$/m);
    assert.match(calls, /^config set enableWebAnalytics false$/m);
    assert.doesNotMatch(calls, /mzworthington\.co\.uk/);
    assert.doesNotMatch(calls, /accountId/);
    assert.doesNotMatch(calls, /zoneId/);
  });

  it('copies keys from parse-hosting-yaml.sh instead of walking yaml itself', () => {
    const source = fs.readFileSync(script, 'utf8');
    assert.match(source, /parse-hosting-yaml\.sh/);
    assert.doesNotMatch(source, /YOUR_\*/);
  });
});
