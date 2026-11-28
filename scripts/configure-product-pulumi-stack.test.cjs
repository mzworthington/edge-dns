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
        'docsUrl: https://example.com/guide',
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
        CLOUDFLARE_ACCOUNT_ID: 'from-env',
        CLOUDFLARE_ZONE_ID: 'from-env-zone',
        PULUMI_PAGES_PROJECT_NAME: 'from-env-pages',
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
    assert.match(calls, /^config set docsUrl https:\/\/example.com\/guide$/m);
    assert.match(calls, /^config set pagesProjectName from-extra --plaintext$/m);
    assert.doesNotMatch(calls, /example\.mzworthington\.co\.uk/);
    assert.doesNotMatch(calls, /from-env/);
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

  it('leaves YOUR_ placeholders unset and fails for account and zone', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'configure-stack-placeholder-'));
    const bin = path.join(dir, 'bin');
    const log = path.join(dir, 'pulumi.log');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'pulumi'), `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(log)}\nexit 0\n`);
    fs.chmodSync(path.join(bin, 'pulumi'), 0o755);
    fs.writeFileSync(
      path.join(dir, 'hosting.yaml'),
      'accountId: YOUR_ACCOUNT_ID\nzoneId: YOUR_ZONE_ID\npagesProjectName: YOUR_PAGES_PROJECT\n',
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

    assert.equal(result.status, 1);
    assert.match(result.stderr, /missing-account: set accountId in hosting\.yaml/);
    assert.match(result.stderr, /missing-zone: set zoneId in hosting\.yaml/);
    assert.equal(fs.existsSync(log), false);
  });

  it('leaves a YOUR_ pages name unset when account and zone are real', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'configure-stack-pages-'));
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
      'accountId: abc\nzoneId: def\npagesProjectName: YOUR_PAGES_PROJECT\nkept: kept-value\n',
    );

    const result = spawnSync('bash', [script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        STACK_NAME: 'prod',
        CLOUDFLARE_API_TOKEN: 'cf-token',
        PULUMI_PAGES_PROJECT_NAME: 'from-env-pages',
      },
    });

    assert.equal(result.status, 0, result.stderr);
    const calls = fs.readFileSync(log, 'utf8');
    assert.match(calls, /^config set accountId abc$/m);
    assert.match(calls, /^config set zoneId def$/m);
    assert.match(calls, /^config set kept kept-value$/m);
    assert.doesNotMatch(calls, /pagesProjectName/);
    assert.doesNotMatch(calls, /YOUR_/);
    assert.doesNotMatch(calls, /from-env-pages/);
  });

  it('names a zone placeholder when the account id is real', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'configure-stack-zone-'));
    const bin = path.join(dir, 'bin');
    const log = path.join(dir, 'pulumi.log');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'pulumi'), `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(log)}\nexit 0\n`);
    fs.chmodSync(path.join(bin, 'pulumi'), 0o755);
    fs.writeFileSync(path.join(dir, 'hosting.yaml'), 'accountId: abc\nzoneId: YOUR_ZONE_ID\nkept: kept-value\n');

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

    assert.equal(result.status, 1);
    assert.match(result.stderr, /missing-zone: set zoneId in hosting\.yaml/);
    assert.doesNotMatch(result.stderr, /missing-account/);
    assert.equal(fs.existsSync(log), false);
  });

  it('fails an extra-config line that is not KEY=VALUE and names it', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'configure-stack-extra-'));
    const bin = path.join(dir, 'bin');
    const log = path.join(dir, 'pulumi.log');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'pulumi'), `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(log)}\nexit 0\n`);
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
        EXTRA_CONFIG: 'ok=1\nnot a pair\n',
      },
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid extra-config line \(expected KEY=VALUE\): not a pair/);
  });
});
