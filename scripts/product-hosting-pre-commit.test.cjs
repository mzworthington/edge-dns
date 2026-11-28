#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const script = path.join(__dirname, 'product-hosting-pre-commit.sh');

describe('product hosting pre-commit', () => {
  it('checks a staged hosting.yaml list with a stub pulumi and typechecks infra', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosting-hook-'));
    const bin = path.join(dir, 'bin');
    const pnpmLog = path.join(dir, 'pnpm.log');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'pnpm'), `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(pnpmLog)}\n`);
    fs.chmodSync(path.join(bin, 'pnpm'), 0o755);
    fs.mkdirSync(path.join(dir, 'infra', 'cloudflare'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'infra', 'cloudflare', 'hosting.yaml'),
      'pagesProjectName: demo\npagesHostnames:\n  - demo.example.com\naccountId: abc\nzoneId: def\n',
    );
    fs.writeFileSync(
      path.join(dir, 'infra', 'cloudflare', 'package.json'),
      JSON.stringify({ scripts: { typecheck: 'tsc --noEmit' } }),
    );
    spawnSync('git', ['init'], { cwd: dir });
    spawnSync('git', ['add', 'infra/cloudflare/hosting.yaml', 'infra/cloudflare/package.json'], {
      cwd: dir,
    });

    const result = spawnSync('bash', [script], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
    });

    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.equal(fs.readFileSync(pnpmLog, 'utf8').trim(), 'typecheck');
  });
});
