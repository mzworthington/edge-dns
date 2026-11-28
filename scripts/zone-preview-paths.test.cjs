#!/usr/bin/env node
'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const yaml = require('js-yaml');

const {
  loadPatterns,
  changesMatchZonePreview,
  decidePreview,
  gitDiffNames,
  pathsFile,
  run,
} = require('./zone-preview-paths.cjs');

const workflowPath = path.join(__dirname, '..', '.github', 'workflows', 'pulumi.yml');
const listPath = path.join(__dirname, '..', '.github', 'zone-preview-paths.txt');

function loadWorkflow() {
  return yaml.load(fs.readFileSync(workflowPath, 'utf8'));
}

function git(cwd, args) {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
      GIT_PAGER: 'cat',
      GIT_TERMINAL_PROMPT: '0',
    },
  }).trim();
}

function initRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zone-paths-'));
  git(dir, ['init', '-b', 'main']);
  return dir;
}

function commitAll(dir, message) {
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-m', message]);
  return git(dir, ['rev-parse', 'HEAD']);
}

describe('zone preview path list', () => {
  it('matches GitHub path-filter globs', () => {
    const cases = [
      ['index.ts', ['index.ts'], true],
      ['indexXts', ['index.ts'], false],
      ['docs/README.md', ['docs/**'], true],
      ['docs/mona/octocat.txt', ['docs/**'], true],
      ['docs-other/file.txt', ['docs/**'], false],
      ['page.js', ['*.jsx?'], true],
      ['page.jsx', ['*.jsx?'], true],
      ['dir/page.js', ['*.jsx?'], false],
      ['docs/README.md', ['docs/**/*.md'], true],
      ['docs/mona/hello-world.md', ['docs/**/*.md'], true],
      ['docs/a/markdown/file.md', ['docs/**/*.md'], true],
      ['docs/file.txt', ['docs/**/*.md'], false],
      ['index.js', ['**.js'], true],
      ['src/js/app.js', ['**.js'], true],
      ['README.md', ['**/README.md'], true],
      ['js/README.md', ['**/README.md'], true],
      ['hello.md', ['*.md', '!README.md'], true],
      ['README.md', ['*.md', '!README.md'], false],
      ['docs/hello.md', ['*.md', '!README.md'], false],
      ['README.md', ['*.md', '!README.md', 'README*'], true],
      ['README.doc', ['*.md', '!README.md', 'README*'], true],
      ['v1.10.1', ['v[12].[0-9]+.[0-9]+'], true],
      ['v2.0.0', ['v[12].[0-9]+.[0-9]+'], true],
      ['v3.0.0', ['v[12].[0-9]+.[0-9]+'], false],
      ['components/zone/index.ts', ['components/**'], true],
      ['component/zone/index.ts', ['components/**'], false],
      ['*', ['\\*'], true],
      ['a', ['\\*'], false],
      ['./index.ts', ['index.ts'], true],
      ['components\\zone\\index.ts', ['components/**'], true],
    ];
    for (const [file, patterns, expected] of cases) {
      assert.equal(changesMatchZonePreview([file], patterns), expected, `${file} against ${patterns.join(', ')}`);
    }
  });

  it('ignores comments and blank lines in the list', () => {
    assert.deepEqual(loadPatterns('# comment\n\nindex.ts\n  docs/**  \n'), ['index.ts', 'docs/**']);
  });

  it('rejects a path pattern that cannot be compiled', () => {
    assert.throws(() => changesMatchZonePreview(['a'], ['\\']), /trailing backslash/);
    assert.throws(() => changesMatchZonePreview(['a'], ['?']), /nothing before it/);
    assert.throws(() => changesMatchZonePreview(['a'], ['[']), /unclosed character class/);
    assert.throws(() => changesMatchZonePreview(['a'], ['[*]']), /unsupported character class/);
    assert.equal(changesMatchZonePreview(['index.ts'], ['!']), false);
    assert.equal(changesMatchZonePreview(['index.ts'], ['index.ts', '!']), true);
  });

  it('matches local file arguments when no GitHub event is set', () => {
    const diff = () => {
      throw new Error('diff should not run');
    };
    assert.equal(
      decidePreview({ eventName: '', files: ['index.ts'], patterns: ['index.ts'], diff }),
      true,
    );
    assert.equal(
      decidePreview({ eventName: '', files: ['README.md'], patterns: ['index.ts'], diff }),
      false,
    );
  });

  it('skips a docs-only change that sits outside the list', () => {
    const patterns = ['index.ts', 'components/**'];
    assert.equal(changesMatchZonePreview(['docs/ownership.md'], patterns), false);
    assert.equal(changesMatchZonePreview(['docs/ownership.md', 'README.md'], patterns), false);
    assert.equal(changesMatchZonePreview(['docs/ownership.md', 'index.ts'], patterns), true);
  });

  it('uses the committed list for zone files and ignores unrelated files', () => {
    const patterns = loadPatterns(fs.readFileSync(listPath, 'utf8'));
    assert.equal(changesMatchZonePreview(['index.ts'], patterns), true);
    assert.equal(changesMatchZonePreview(['components/zone/index.ts'], patterns), true);
    assert.equal(changesMatchZonePreview(['scripts/zone-preview-paths.cjs'], patterns), true);
    assert.equal(changesMatchZonePreview(['.github/zone-preview-paths.txt'], patterns), true);
    assert.equal(changesMatchZonePreview(['docs/ownership.md'], patterns), true);
    assert.equal(changesMatchZonePreview(['README.md'], patterns), false);
    assert.equal(changesMatchZonePreview(['.github/workflows/codeql.yml'], patterns), false);
    assert.equal(changesMatchZonePreview(['AGENTS.md'], patterns), false);
  });

  it('points both events at the shared list file', () => {
    assert.equal(pathsFile({}), listPath);
    assert.equal(pathsFile({ ZONE_PREVIEW_PATHS: 'other.txt' }), 'other.txt');
  });

  it('picks up a newly added path for a pull request and a push', () => {
    const patterns = ['added/**'];
    const diff = () => ['added/file.ts'];
    assert.equal(
      decidePreview({ eventName: 'pull_request', baseSha: 'base', patterns, diff }),
      true,
    );
    assert.equal(
      decidePreview({ eventName: 'push', before: 'aaa', headSha: 'bbb', patterns, diff }),
      true,
    );
    const unrelated = () => ['README.md'];
    assert.equal(
      decidePreview({ eventName: 'pull_request', baseSha: 'base', patterns, diff: unrelated }),
      false,
    );
    assert.equal(
      decidePreview({ eventName: 'push', before: 'aaa', headSha: 'bbb', patterns, diff: unrelated }),
      false,
    );
  });

  it('diffs a pull request with three dots and a push with two commits', () => {
    const calls = [];
    const diff = (args) => {
      calls.push(args);
      return [];
    };
    decidePreview({ eventName: 'pull_request', baseSha: 'abc', patterns: ['index.ts'], diff });
    decidePreview({
      eventName: 'push',
      before: 'aaa',
      headSha: 'bbb',
      patterns: ['index.ts'],
      diff,
    });
    decidePreview({ eventName: 'push', before: 'ccc', patterns: ['index.ts'], diff });
    assert.deepEqual(calls, [['abc...HEAD'], ['aaa', 'bbb'], ['ccc', 'HEAD']]);
  });

  it('always previews a manual run and a brand-new branch', () => {
    const diff = () => {
      throw new Error('diff should not run');
    };
    assert.equal(
      decidePreview({ eventName: 'workflow_dispatch', patterns: ['index.ts'], diff }),
      true,
    );
    assert.equal(
      decidePreview({
        eventName: 'push',
        before: '0000000000000000000000000000000000000000',
        patterns: ['index.ts'],
        diff,
      }),
      true,
    );
  });

  it('fails when the event is unknown or the pull request has no base', () => {
    assert.throws(
      () => decidePreview({ eventName: 'schedule', patterns: [], diff: () => [] }),
      /unsupported GitHub event: schedule/,
    );
    assert.throws(
      () => decidePreview({ eventName: 'pull_request', baseSha: '', patterns: [], diff: () => [] }),
      /missing the base sha/,
    );
    const list = path.join(os.tmpdir(), `zone-missing-base-${process.pid}.txt`);
    fs.writeFileSync(list, 'index.ts\n');
    assert.throws(
      () => run({
        env: {
          ...process.env,
          GITHUB_EVENT_NAME: 'pull_request',
          ZONE_PREVIEW_PATHS: list,
          BASE_SHA: '',
          GITHUB_OUTPUT: '',
        },
        cwd: os.tmpdir(),
        files: [],
      }),
      /missing the base sha/,
    );
  });

  it('reads one list for a push and a pull request', () => {
    const dir = initRepo();
    const list = path.join(os.tmpdir(), `zone-list-${path.basename(dir)}.txt`);
    const output = path.join(os.tmpdir(), `zone-out-${path.basename(dir)}.txt`);
    fs.writeFileSync(list, 'index.ts\n');
    fs.writeFileSync(path.join(dir, 'README.md'), 'a\n');
    const base = commitAll(dir, 'init');

    fs.writeFileSync(path.join(dir, 'README.md'), 'b\n');
    const readme = commitAll(dir, 'readme');
    const env = {
      ...process.env,
      ZONE_PREVIEW_PATHS: list,
      GITHUB_OUTPUT: output,
    };

    assert.equal(run({
      env: { ...env, GITHUB_EVENT_NAME: 'push', BEFORE: base, GITHUB_SHA: readme },
      cwd: dir,
      files: [],
    }), false);
    assert.match(fs.readFileSync(output, 'utf8'), /preview=false/);

    fs.writeFileSync(path.join(dir, 'index.ts'), 'export {}\n');
    const code = commitAll(dir, 'index');
    fs.writeFileSync(output, '');
    assert.equal(run({
      env: { ...env, GITHUB_EVENT_NAME: 'push', BEFORE: readme, GITHUB_SHA: code },
      cwd: dir,
      files: [],
    }), true);

    git(dir, ['checkout', '-q', '-b', 'docs-pr', base]);
    fs.writeFileSync(path.join(dir, 'README.md'), 'c\n');
    commitAll(dir, 'pr readme');
    fs.writeFileSync(output, '');
    assert.equal(run({
      env: { ...env, GITHUB_EVENT_NAME: 'pull_request', BASE_SHA: base, BEFORE: '' },
      cwd: dir,
      files: [],
    }), false);

    fs.writeFileSync(list, 'index.ts\nextra.ts\n');
    fs.writeFileSync(path.join(dir, 'extra.ts'), 'export {}\n');
    commitAll(dir, 'extra');
    fs.writeFileSync(output, '');
    assert.equal(run({
      env: { ...env, GITHUB_EVENT_NAME: 'pull_request', BASE_SHA: base, BEFORE: '' },
      cwd: dir,
      files: [],
    }), true);
    assert.match(fs.readFileSync(output, 'utf8'), /preview=true/);
  });

  it('previews when the push diff cannot be generated', () => {
    const dir = initRepo();
    fs.writeFileSync(path.join(dir, 'README.md'), 'a\n');
    commitAll(dir, 'init');
    const list = path.join(dir, 'paths.txt');
    const output = path.join(dir, 'out.txt');
    fs.writeFileSync(list, 'index.ts\n');
    const preview = run({
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: 'push',
        BEFORE: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        GITHUB_SHA: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        ZONE_PREVIEW_PATHS: list,
        GITHUB_OUTPUT: output,
      },
      cwd: dir,
      files: [],
    });
    assert.equal(preview, true);
    assert.match(fs.readFileSync(output, 'utf8'), /preview=true/);
  });

  it('prints the decision from the command line', () => {
    const list = path.join(os.tmpdir(), `zone-cli-${process.pid}.txt`);
    const output = path.join(os.tmpdir(), `zone-cli-out-${process.pid}.txt`);
    fs.writeFileSync(list, 'index.ts\n');
    const stdout = execFileSync(process.execPath, [path.join(__dirname, 'zone-preview-paths.cjs')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: 'workflow_dispatch',
        ZONE_PREVIEW_PATHS: list,
        GITHUB_OUTPUT: output,
      },
    });
    assert.match(stdout, /^true\n$/);
    assert.match(fs.readFileSync(output, 'utf8'), /^preview=true\n$/);
  });

  it('lists changed files from git', () => {
    const dir = initRepo();
    fs.writeFileSync(path.join(dir, 'README.md'), 'a\n');
    const before = commitAll(dir, 'init');
    fs.writeFileSync(path.join(dir, 'README.md'), 'b\n');
    fs.writeFileSync(path.join(dir, 'index.ts'), 'export {}\n');
    const after = commitAll(dir, 'both');
    assert.deepEqual(gitDiffNames([before, after], dir).sort(), ['README.md', 'index.ts']);
  });
});

describe('pulumi.yml zone path trigger', () => {
  it('does not duplicate a paths block across pull_request and push', () => {
    const source = fs.readFileSync(workflowPath, 'utf8');
    const workflow = loadWorkflow();
    const trigger = workflow.on;
    assert.equal(trigger.pull_request, null);
    assert.equal(trigger.push, null);
    assert.equal(source.split('zone-preview-paths.cjs').length - 1, 1);
    const filter = workflow.jobs.paths.steps.find((step) => String(step.run || '').includes('zone-preview-paths.cjs'));
    assert.ok(filter);
    assert.equal(workflow.jobs.paths.if, undefined);
    for (const name of ['matrix', 'secrets-ready']) {
      assert.deepEqual(workflow.jobs[name].needs, ['paths']);
      assert.equal(String(workflow.jobs[name].if).trim(), "needs.paths.outputs.preview == 'true'");
    }
    assert.equal(trigger.workflow_dispatch.inputs.apply.default, true);
  });

  it('runs pulumi up on main only after the pulumi-prod environment is approved', () => {
    const apply = loadWorkflow().jobs.apply;
    assert.equal(apply.environment.name, 'pulumi-prod');
    const condition = String(apply.if);
    assert.match(condition, /github\.ref == 'refs\/heads\/main'/);
    assert.match(condition, /github\.event_name == 'push'/);
    assert.match(condition, /workflow_dispatch/);
    assert.match(condition, /inputs\.apply/);
    assert.deepEqual(apply.needs, ['matrix', 'preview']);
    const up = apply.steps.find((step) => String(step.uses || '').includes('pulumi-rich-report'));
    assert.equal(up.with.command, 'up');
  });
});
