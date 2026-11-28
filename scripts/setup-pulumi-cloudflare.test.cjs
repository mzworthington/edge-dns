#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

describe('setup-pulumi-cloudflare', () => {
  it('copies non-secret hosting.yaml keys into the stack', () => {
    const configure = fs.readFileSync(path.join(__dirname, 'configure-product-pulumi-stack.sh'), 'utf8');
    assert.match(configure, /parse-hosting-yaml\.sh/);
    assert.match(configure, /pulumi config set "\$key" "\$val"/);
    const apply = fs.readFileSync(path.join(__dirname, 'apply-hosting-yaml-config.sh'), 'utf8');
    assert.match(apply, /parse-hosting-yaml\.sh/);
    assert.match(apply, /accountId\|zoneId/);
  });

  it('delegates stack configuration to configure-product-pulumi-stack.sh', () => {
    const action = fs.readFileSync(
      path.join(__dirname, '..', '.github/actions/setup-pulumi-cloudflare/action.yml'),
      'utf8',
    );
    assert.match(action, /configure-product-pulumi-stack\.sh/);
    assert.doesNotMatch(action, /read_hosting/);
    assert.doesNotMatch(action, /pulumi config set/);

    const workflow = fs.readFileSync(
      path.join(__dirname, '..', '.github/workflows/product-pulumi-cloudflare.yml'),
      'utf8',
    );
    assert.doesNotMatch(workflow, /sparse-checkout/);
    assert.match(workflow, /pulumi-secrets-ready\.sh/);
  });

  it('reads account, zone, and pages settings from hosting.yaml, not GitHub env', () => {
    const action = fs.readFileSync(
      path.join(__dirname, '..', '.github/actions/setup-pulumi-cloudflare/action.yml'),
      'utf8',
    );
    assert.match(action, /hosting\.yaml/);
    assert.doesNotMatch(action, /CLOUDFLARE_ACCOUNT_ID/);
    assert.doesNotMatch(action, /CLOUDFLARE_ZONE_ID/);
    assert.doesNotMatch(action, /PULUMI_PAGES_PROJECT_NAME/);
    assert.doesNotMatch(action, /PULUMI_PAGES_HOSTNAMES/);
    assert.doesNotMatch(action, /PULUMI_APEX_DOMAIN/);
    assert.doesNotMatch(action, /PULUMI_WWW_DOMAIN/);

    const workflow = fs.readFileSync(
      path.join(__dirname, '..', '.github/workflows/product-pulumi-cloudflare.yml'),
      'utf8',
    );
    assert.doesNotMatch(workflow, /vars\.PULUMI_/);
    assert.doesNotMatch(workflow, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
    assert.doesNotMatch(workflow, /secrets\.CLOUDFLARE_ZONE_ID/);
    const configure = fs.readFileSync(path.join(__dirname, 'configure-product-pulumi-stack.sh'), 'utf8');
    assert.match(configure, /hosting\.yaml/);
    assert.match(configure, /parse-hosting-yaml\.sh/);
  });

  it('does not store the account id or zone id as a GitHub secret', () => {
    const script = fs.readFileSync(path.join(__dirname, 'setup-cloudflare-hosting.sh'), 'utf8');
    assert.doesNotMatch(script, /gh secret set CLOUDFLARE_ACCOUNT_ID/);
    assert.doesNotMatch(script, /gh secret set CLOUDFLARE_ZONE_ID/);
  });
});
