#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const script = path.join(__dirname, 'setup-cloudflare-hosting.sh');

function writeStub(dir, name, body) {
  fs.writeFileSync(path.join(dir, name), body, { mode: 0o755 });
}

describe('setup-cloudflare-hosting', () => {
  it('checks the zone and publishes secrets from the injected environment', () => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-hosting-bin-'));
    const product = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-hosting-'));
    const callLog = path.join(product, 'calls.log');
    fs.mkdirSync(path.join(product, 'infra', 'cloudflare'), { recursive: true });
    fs.writeFileSync(
      path.join(product, 'infra', 'cloudflare', 'hosting.yaml'),
      'accountId: acct\nzoneId: zone-1\npagesProjectName: demo\n',
    );
    writeStub(bin, 'curl', '#!/bin/sh\nprintf \'%s\\n\' "$CURL_BODY"\n');
    writeStub(
      bin,
      'gh',
      '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$CALL_LOG"\nif [ "$1" = "secret" ]; then cat >/dev/null; fi\nexit 0\n',
    );
    writeStub(bin, 'pulumi', '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$CALL_LOG"\nexit 0\n');
    writeStub(bin, 'bws', '#!/bin/sh\necho bws >> "$CALL_LOG"\nexit 99\n');
    writeStub(bin, 'pnpm', '#!/bin/sh\necho pnpm >> "$CALL_LOG"\nexit 99\n');

    const env = {
      PATH: `${bin}:${process.env.PATH}`,
      HOME: process.env.HOME,
      PRODUCT_ROOT: product,
      DOMAIN: 'example.com',
      PULUMI_STACK: 'prod',
      CLOUDFLARE_API_TOKEN: 'cf-token',
      PULUMI_ACCESS_TOKEN: 'pulumi-token',
      CALL_LOG: callLog,
      CURL_BODY: JSON.stringify({
        result: [{ id: 'other-zone', name: 'example.com', status: 'active' }],
      }),
    };

    const mismatch = spawnSync('bash', [script], { cwd: product, env, encoding: 'utf8' });
    assert.equal(mismatch.status, 1);
    assert.match(mismatch.stderr, /does not match zone example.com/);
    assert.doesNotMatch(fs.readFileSync(script, 'utf8'), /CLOUDFLARE_ACCOUNT_ID/);
    assert.doesNotMatch(fs.readFileSync(script, 'utf8'), /CLOUDFLARE_ZONE_ID/);
    assert.equal(fs.existsSync(callLog), false);

    env.CURL_BODY = JSON.stringify({
      result: [{ id: 'zone-1', name: 'example.com', status: 'active' }],
    });
    const applied = spawnSync('bash', [script], { cwd: product, env, encoding: 'utf8' });
    assert.equal(applied.status, 0, applied.stderr);
    const calls = fs.readFileSync(callLog, 'utf8');
    assert.match(calls, /secret set CLOUDFLARE_API_TOKEN/);
    assert.match(calls, /secret set PULUMI_ACCESS_TOKEN/);
    assert.doesNotMatch(calls, /secret set CLOUDFLARE_ACCOUNT_ID/);
    assert.doesNotMatch(calls, /secret set CLOUDFLARE_ZONE_ID/);
    assert.match(calls, /--cwd \S+ config set accountId acct/);
    assert.match(calls, /config set zoneId zone-1/);
    assert.match(calls, /config set --secret cloudflare:apiToken cf-token/);
    assert.doesNotMatch(calls, /^bws$/m);
    assert.doesNotMatch(calls, /^pnpm$/m);
  });

  it('runs the checkout on PATH and treats the current directory as the product root', () => {
    const bin = path.join(__dirname, '..', 'cmd', 'setup-cloudflare-hosting');
    const source = fs.readFileSync(bin, 'utf8');
    assert.doesNotMatch(source, /curl|raw\.githubusercontent/);
    assert.match(source, /scripts\/setup-cloudflare-hosting\.sh/);

    const product = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-hosting-'));
    const result = spawnSync(bin, [], {
      cwd: product,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        BWS_ACCESS_TOKEN: 'token',
        BWS_PROJECT_ID: 'project',
        PULUMI_STACK: 'prod',
        DOMAIN: 'example.com',
      },
      encoding: 'utf8',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Missing infra\/cloudflare\/hosting\.yaml/);
  });

  it('reads secrets from bws and does not keep an env or dotenv fallback', () => {
    const command = fs.readFileSync(path.join(__dirname, '..', 'cmd', 'setup-cloudflare-hosting'), 'utf8');
    const source = fs.readFileSync(script, 'utf8');
    assert.match(command, /bws run --project-id/);
    assert.match(command, /: "\$\{BWS_ACCESS_TOKEN:\?/);
    assert.match(command, /: "\$\{BWS_PROJECT_ID:\?/);
    assert.doesNotMatch(source, /bws run/);
    assert.doesNotMatch(source, /SETUP_CLOUDFLARE_HOSTING_PHASE/);
    assert.doesNotMatch(source, /load_dotenv/);
    assert.doesNotMatch(source, /USE_BWS=0/);
    assert.doesNotMatch(source, /CreatePersonalToken/);
    assert.doesNotMatch(source, /select_cloudflare_account_id/);
  });
});
