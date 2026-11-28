#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hook = path.join(__dirname, '..', '.githooks', 'pre-commit');

describe('edge-dns pre-commit', () => {
  it('runs the full pnpm test suite and does not filter by path', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-pre-commit-'));
    const bin = path.join(dir, 'bin');
    const log = path.join(dir, 'pnpm.log');
    fs.mkdirSync(bin);
    fs.writeFileSync(
      path.join(bin, 'pnpm'),
      `#!/bin/sh\nprintf '%s\\n' "$*" > ${JSON.stringify(log)}\n`,
    );
    fs.chmodSync(path.join(bin, 'pnpm'), 0o755);

    const result = spawnSync('sh', [hook], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
    });

    assert.equal(result.status, 0, result.stderr);
    const args = fs.readFileSync(log, 'utf8').trim();
    assert.equal(args, 'test');
  });
});
