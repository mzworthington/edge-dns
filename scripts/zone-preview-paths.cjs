#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const LIST_PATH = path.join(__dirname, '..', '.github', 'zone-preview-paths.txt');

function pathsFile(env) {
  if (env.ZONE_PREVIEW_PATHS) {
    return env.ZONE_PREVIEW_PATHS;
  }
  return LIST_PATH;
}

function loadPatterns(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

function escapeRegExpChar(char) {
  return /[\\^$.|+()[\]{}*?]/.test(char) ? `\\${char}` : char;
}

function globToRegExp(pattern) {
  let re = '^';
  let i = 0;
  while (i < pattern.length) {
    const char = pattern[i];
    if (char === '\\') {
      const next = pattern[i + 1];
      if (next === undefined) {
        throw new Error(`trailing backslash in pattern ${pattern}`);
      }
      re += escapeRegExpChar(next);
      i += 2;
      continue;
    }
    if (char === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 3;
        } else {
          re += '.*';
          i += 2;
        }
      } else {
        re += '[^/]*';
        i += 1;
      }
      continue;
    }
    if (char === '?' || char === '+') {
      if (re === '^') {
        throw new Error(`pattern ${pattern} has '${char}' with nothing before it`);
      }
      re += char;
      i += 1;
      continue;
    }
    if (char === '[') {
      const end = pattern.indexOf(']', i + 1);
      if (end === -1) {
        throw new Error(`unclosed character class in pattern ${pattern}`);
      }
      const body = pattern.slice(i + 1, end);
      if (!/^[A-Za-z0-9-]+$/.test(body)) {
        throw new Error(`unsupported character class [${body}]`);
      }
      re += `[${body}]`;
      i = end + 1;
      continue;
    }
    re += escapeRegExpChar(char);
    i += 1;
  }
  return new RegExp(`${re}$`);
}

function fileMatches(file, patterns) {
  const normalized = file.replaceAll('\\', '/').replace(/^\.\//, '');
  let matched = false;
  for (const pattern of patterns) {
    const negated = pattern.startsWith('!');
    const body = negated ? pattern.slice(1) : pattern;
    if (body === '') {
      continue;
    }
    if (globToRegExp(body).test(normalized)) {
      matched = !negated;
    }
  }
  return matched;
}

function changesMatchZonePreview(files, patterns) {
  return files.some((file) => fileMatches(file, patterns));
}

function diffUnavailable(message) {
  const error = new Error(message);
  error.code = 'DIFF_UNAVAILABLE';
  return error;
}

function gitDiffNames(args, cwd = process.cwd()) {
  const result = spawnSync('/usr/bin/git', ['-c', 'core.quotepath=false', 'diff', '--name-only', ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_PAGER: 'cat',
      GIT_TERMINAL_PROMPT: '0',
    },
  });
  if (result.error) {
    throw diffUnavailable(result.error.message);
  }
  if (result.status !== 0) {
    const stderr = (result.stderr || '').trim();
    throw diffUnavailable(stderr || `git diff exited ${result.status}`);
  }
  return result.stdout.split('\n').map((line) => line.trim()).filter(Boolean);
}

function decidePreview({ eventName, before, baseSha, headSha, files, patterns, diff }) {
  if (eventName === 'workflow_dispatch') {
    return true;
  }
  if (eventName === 'pull_request') {
    if (!baseSha) {
      throw new Error('pull_request is missing the base sha');
    }
    return changesMatchZonePreview(diff([`${baseSha}...HEAD`]), patterns);
  }
  if (eventName === 'push') {
    if (!before || /^0+$/.test(before)) {
      return true;
    }
    return changesMatchZonePreview(diff([before, headSha || 'HEAD']), patterns);
  }
  if (eventName === '') {
    return changesMatchZonePreview(files || [], patterns);
  }
  throw new Error(`unsupported GitHub event: ${eventName}`);
}

function run({ env, cwd, files }) {
  const patterns = loadPatterns(fs.readFileSync(pathsFile(env), 'utf8'));
  let preview;
  try {
    preview = decidePreview({
      eventName: env.GITHUB_EVENT_NAME || '',
      before: env.BEFORE || '',
      baseSha: env.BASE_SHA || '',
      headSha: env.GITHUB_SHA || 'HEAD',
      files: files || [],
      patterns,
      diff: (args) => gitDiffNames(args, cwd),
    });
  } catch (error) {
    if (!error || error.code !== 'DIFF_UNAVAILABLE') {
      throw error;
    }
    console.error(`::warning::${error.message} Running zone preview.`);
    preview = true;
  }
  const value = preview ? 'true' : 'false';
  if (env.GITHUB_OUTPUT) {
    fs.appendFileSync(env.GITHUB_OUTPUT, `preview=${value}\n`);
  }
  process.stdout.write(`${value}\n`);
  if (!preview) {
    console.error('::notice::No changed files match the zone path list. Skipping zone preview.');
  }
  return preview;
}

function main() {
  run({
    env: process.env,
    cwd: process.cwd(),
    files: process.argv.slice(2),
  });
}

if (require.main === module) {
  main();
}

module.exports = {
  loadPatterns,
  changesMatchZonePreview,
  decidePreview,
  gitDiffNames,
  pathsFile,
  run,
};
