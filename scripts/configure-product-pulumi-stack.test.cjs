#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const script = path.join(__dirname, 'configure-product-pulumi-stack.sh');

describe('configure-product-pulumi-stack', () => {
  it('sets account, zone, and the API token, then copies other hosting.yaml scalars', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'configure-stack-'));
    const bin = path.join(dir, 'bin');
    const log = path.join(dir, 'pulumi.log');
    fs.mkdirSync(bin);
    fs.writeFileSync(
      path.join(bin, 'pulumi'),
      `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(log)}\nif [ "$1" = "stack" ] && [ "$2" = "select" ]; then exit 1; fi\n`,
    );
    fs.chmodSync(path.join(bin, 'pulumi'), 0o755);
    fs.writeFileSync(
      path.join(dir, 'hosting.yaml'),
      [
        'accountId: fe0bb0a89551958509fe4d65883026cc',
        'zoneId: 5b5c9fb678d8c2139519c278dadb57ef',
        'pagesProjectName: react-cloudflare-template',
        'pagesHostnames:',
        '  - example.mzworthington.co.uk',
        '',
      ].join('\n'),
    );

    const result = spawnSync('bash', [script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        STACK_NAME: 'prod',
        CLOUDFLARE_API_TOKEN: 'cf-token',
        EXTRA_CONFIG: 'pagesProjectName=from-extra\n# skip\n',
      },
    });

    assert.equal(result.status, 0, result.stderr);
    const calls = fs.readFileSync(log, 'utf8');
    const refreshAt = calls.indexOf('config refresh --force');
    const setAt = calls.indexOf('config set accountId ');
    assert.ok(refreshAt !== -1, calls);
    assert.ok(setAt !== -1 && refreshAt < setAt, calls);
    assert.match(calls, /^stack init prod$/m);
    assert.match(calls, /^config set accountId fe0bb0a89551958509fe4d65883026cc$/m);
    assert.match(calls, /^config set zoneId 5b5c9fb678d8c2139519c278dadb57ef$/m);
    assert.match(calls, /^config set --secret cloudflare:apiToken cf-token$/m);
    assert.match(calls, /^config set pagesProjectName react-cloudflare-template$/m);
    assert.match(calls, /^config set pagesProjectName from-extra --plaintext$/m);
    assert.doesNotMatch(calls, /example\.mzworthington\.co\.uk/);
  });

  it('reads hosting.yaml through parse-hosting-yaml.sh and fails when accountId is a YOUR_ placeholder', () => {
    const source = fs.readFileSync(script, 'utf8');
    assert.match(source, /parse-hosting-yaml\.sh/);
    assert.doesNotMatch(source, /read_hosting/);
    assert.doesNotMatch(source, /awk -F/);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'configure-stack-placeholder-'));
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'pulumi'), '#!/bin/sh\nexit 0\n');
    fs.chmodSync(path.join(bin, 'pulumi'), 0o755);
    fs.writeFileSync(
      path.join(dir, 'hosting.yaml'),
      'accountId: YOUR_ACCOUNT_ID\nzoneId: 5b5c9fb678d8c2139519c278dadb57ef\n',
    );

    const result = spawnSync('bash', [script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        STACK_NAME: 'prod',
        CLOUDFLARE_API_TOKEN: 'cf-token',
      },
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /accountId/);
  });

  it('sets remaining hosting.yaml scalars from the same parse', () => {
    const source = fs.readFileSync(script, 'utf8');
    assert.doesNotMatch(source, /apply-hosting-yaml-config\.sh/);
    assert.match(source, /pulumi config set "\$key" "\$val"/);
  });

  it('keeps going when the stack has no deployment to refresh', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'configure-stack-new-'));
    const bin = path.join(dir, 'bin');
    const log = path.join(dir, 'pulumi.log');
    fs.mkdirSync(bin);
    fs.writeFileSync(
      path.join(bin, 'pulumi'),
      `#!/bin/sh
printf '%s\\n' "$*" >> ${JSON.stringify(log)}
if [ "$1" = "config" ] && [ "$2" = "refresh" ]; then
  echo "error: getting latest configuration: no previous deployment" >&2
  exit 1
fi
exit 0
`,
    );
    fs.chmodSync(path.join(bin, 'pulumi'), 0o755);
    fs.writeFileSync(path.join(dir, 'hosting.yaml'), 'accountId: abc\nzoneId: def\n');

    const result = spawnSync('bash', [script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        STACK_NAME: 'prod',
        CLOUDFLARE_API_TOKEN: 'cf-token',
        EXTRA_CONFIG: '',
      },
    });

    assert.equal(result.status, 0, result.stderr);
    const calls = fs.readFileSync(log, 'utf8');
    assert.match(calls, /^config refresh --force$/m);
    assert.match(calls, /^config set accountId abc$/m);
  });

  it('fails with a missing-zone error when zoneId is still a YOUR_ placeholder', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'configure-stack-zone-'));
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'pulumi'), '#!/bin/sh\nexit 0\n');
    fs.chmodSync(path.join(bin, 'pulumi'), 0o755);
    fs.writeFileSync(
      path.join(dir, 'hosting.yaml'),
      'accountId: fe0bb0a89551958509fe4d65883026cc\nzoneId: YOUR_ZONE_ID\n',
    );

    const result = spawnSync('bash', [script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        STACK_NAME: 'prod',
        CLOUDFLARE_API_TOKEN: 'cf-token',
      },
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /zoneId/);
  });

  it('fails and names an extra-config line that is not KEY=VALUE', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'configure-stack-extra-'));
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'pulumi'), '#!/bin/sh\nexit 0\n');
    fs.chmodSync(path.join(bin, 'pulumi'), 0o755);
    fs.writeFileSync(path.join(dir, 'hosting.yaml'), 'accountId: abc\nzoneId: def\n');

    const result = spawnSync('bash', [script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        STACK_NAME: 'prod',
        CLOUDFLARE_API_TOKEN: 'cf-token',
        EXTRA_CONFIG: 'not-a-kv-line',
      },
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not-a-kv-line/);
  });
});
