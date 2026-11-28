#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const script = path.join(__dirname, 'pulumi-secrets-ready.sh');

function run(env) {
  const output = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'secrets-ready-')), 'out');
  const result = spawnSync('bash', [script], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_OUTPUT: output, ...env },
  });
  return { result, output: fs.existsSync(output) ? fs.readFileSync(output, 'utf8') : '' };
}

describe('pulumi-secrets-ready', () => {
  it('fails a main push when a Pulumi secret is missing and skips a pull request', () => {
    const missing = {
      PULUMI_ACCESS_TOKEN: 'pulumi-token',
      CLOUDFLARE_API_TOKEN: '',
    };

    const pullRequest = run({
      ...missing,
      GITHUB_REF: 'refs/pull/12/merge',
      GITHUB_EVENT_NAME: 'pull_request',
    });
    assert.equal(pullRequest.result.status, 0, pullRequest.result.stderr);
    assert.match(pullRequest.output, /^ready=false$/m);
    assert.match(pullRequest.result.stdout, /CLOUDFLARE_API_TOKEN is not available/);
    assert.match(pullRequest.result.stdout, /Skipping Pulumi preview\/apply/);

    const main = run({
      ...missing,
      GITHUB_REF: 'refs/heads/main',
      GITHUB_EVENT_NAME: 'push',
      SECRETS_MISSING_ERROR: 'tokens required on main',
    });
    assert.equal(main.result.status, 1);
    assert.match(
      main.result.stdout,
      /::error::Pulumi secrets are required on main\. Set repository \(or Dependabot\) secrets: PULUMI_ACCESS_TOKEN, CLOUDFLARE_API_TOKEN\./,
    );
    assert.doesNotMatch(main.result.stdout, /tokens required on main/);
    assert.match(main.output, /^ready=false$/m);

    const ready = run({
      PULUMI_ACCESS_TOKEN: 'pulumi-token',
      CLOUDFLARE_API_TOKEN: 'cf-token',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_EVENT_NAME: 'push',
    });
    assert.equal(ready.result.status, 0, ready.result.stderr);
    assert.match(ready.output, /^ready=true$/m);
  });
});
