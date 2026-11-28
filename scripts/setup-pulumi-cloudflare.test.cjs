#!/usr/bin/env node
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

describe('setup-pulumi-cloudflare', () => {
  it('copies non-secret hosting.yaml keys into the stack from one parse', () => {
    const configure = fs.readFileSync(path.join(__dirname, 'configure-product-pulumi-stack.sh'), 'utf8');
    assert.equal((configure.match(/read-hosting-yaml\.sh/g) || []).length, 1);
    assert.doesNotMatch(configure, /awk/);
    assert.doesNotMatch(configure, /apply-hosting-yaml-config/);
    assert.doesNotMatch(configure, /done < hosting\.yaml/);
    const parser = fs.readFileSync(path.join(__dirname, 'read-hosting-yaml.sh'), 'utf8');
    assert.equal((parser.match(/done < /g) || []).length, 1);
    assert.doesNotMatch(parser, /awk/);
    const apply = fs.readFileSync(path.join(__dirname, 'apply-hosting-yaml-config.sh'), 'utf8');
    assert.match(apply, /read-hosting-yaml\.sh/);
    assert.match(apply, /pulumi config set "\$key" "\$val"/);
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
    assert.match(configure, /read-hosting-yaml\.sh/);
    assert.doesNotMatch(configure, /CLOUDFLARE_ACCOUNT_ID/);
    assert.doesNotMatch(configure, /PULUMI_PAGES_PROJECT_NAME/);
  });

  it('leaves the product workflow caller on the shared workflow', () => {
    const caller = fs.readFileSync(
      path.join(__dirname, '..', 'examples/product-cloudflare/.github/workflows/pulumi-cloudflare.yml'),
      'utf8',
    );
    assert.match(
      caller,
      /uses: mzworthington\/edge-dns\/\.github\/workflows\/product-pulumi-cloudflare\.yml@main/,
    );
    assert.doesNotMatch(caller, /read-hosting-yaml/);
    assert.doesNotMatch(caller, /configure-product-pulumi-stack/);
  });

  it('does not store the account id or zone id as a GitHub secret', () => {
    const script = fs.readFileSync(path.join(__dirname, 'setup-cloudflare-hosting.sh'), 'utf8');
    assert.doesNotMatch(script, /gh secret set CLOUDFLARE_ACCOUNT_ID/);
    assert.doesNotMatch(script, /gh secret set CLOUDFLARE_ZONE_ID/);
  });
});
