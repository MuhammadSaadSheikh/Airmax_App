const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createBuildMetadata } = require('./generate-build-metadata');
const { generateSboms } = require('./generate-sbom');
const { generateReleaseManifest } = require('./generate-release-manifest');
const {
  validateArtifactContracts,
  validateArtifactWorkflow,
} = require('./validate-artifact-policy');
const { verifyArtifacts } = require('./verify-artifacts');

const rootDirectory = path.resolve(__dirname, '../..');
const workflow = fs.readFileSync(
  path.join(rootDirectory, '.github/workflows/artifact-foundation.yml'),
  'utf8',
);
const sourceEnvironment = {
  GITHUB_SHA: '0123456789abcdef0123456789abcdef01234567',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_REPOSITORY: 'airmax/airmax',
  GITHUB_ACTIONS: 'true',
  GITHUB_WORKFLOW: 'Artifact Foundation',
  GITHUB_RUN_ID: '100',
  GITHUB_RUN_NUMBER: '20',
  GITHUB_RUN_ATTEMPT: '1',
  AIRMAX_BUILD_TIMESTAMP: '2026-08-30T00:00:00.000Z',
};

test('approved artifact workflow and contracts satisfy foundation policy', () => {
  assert.deepEqual(validateArtifactWorkflow(workflow), []);
  assert.deepEqual(validateArtifactContracts(rootDirectory), []);
});

test('artifact policy rejects automatic triggers and write permissions', () => {
  const unsafe = workflow
    .replace('  workflow_dispatch:', '  push:')
    .replace('  contents: read', '  contents: write');
  const violations = validateArtifactWorkflow(unsafe);

  assert.ok(violations.some(message => message.includes('manual-only')));
  assert.ok(violations.some(message => message.includes('trigger')));
  assert.ok(violations.some(message => message.includes('write permission')));
});

test('artifact policy rejects secrets, movable actions and unsafe publication', () => {
  const unsafe = workflow
    .replace(
      'actions/upload-artifact@043fb46d1a93c77aae656e7c1c64a875d1fc6a0a',
      'actions/upload-artifact@v7',
    )
    .concat('\n# ${{ secrets.PRODUCTION_SIGNING_KEY }}\n# run: npm publish\n');
  const violations = validateArtifactWorkflow(unsafe);

  assert.ok(
    violations.some(message => message.includes('must not consume secrets')),
  );
  assert.ok(violations.some(message => message.includes('full commit SHA')));
  assert.ok(violations.some(message => message.includes('publishing')));
});

test('artifact policy rejects production signing and weak retention controls', () => {
  const unsafe = workflow
    .replace('assembleStagingRelease', 'assembleProductionRelease')
    .replace('          retention-days: 14', '          retention-days: 90')
    .replace('          overwrite: false', '          overwrite: true');
  const violations = validateArtifactWorkflow(unsafe);

  assert.ok(violations.some(message => message.includes('production-signing')));
  assert.ok(violations.some(message => message.includes('14-day retention')));
  assert.ok(
    violations.some(message => message.includes('immutable artifact naming')),
  );
});

test('SBOM generator creates component-specific CycloneDX 1.6 inventories', t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'airmax-sbom-'));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));

  const files = generateSboms(rootDirectory, temporary, sourceEnvironment);
  assert.equal(files.length, 4);
  for (const file of files) {
    const bom = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(bom.bomFormat, 'CycloneDX');
    assert.equal(bom.specVersion, '1.6');
    assert.ok(bom.components.length > 0);
    assert.equal(
      bom.metadata.component.properties.find(
        entry => entry.name === 'airmax:source-sha',
      ).value,
      sourceEnvironment.GITHUB_SHA,
    );
  }
  const android = JSON.parse(
    fs.readFileSync(path.join(temporary, 'airmax-android.cdx.json'), 'utf8'),
  );
  const ios = JSON.parse(
    fs.readFileSync(path.join(temporary, 'airmax-ios.cdx.json'), 'utf8'),
  );
  assert.ok(android.components.some(component => component.name === 'gradle'));
  assert.ok(
    ios.components.some(component =>
      component.properties?.some(property => property.value === 'cocoapods'),
    ),
  );
  assert.ok(
    ios.components.some(component =>
      component.properties?.some(property => property.value === 'rubygems'),
    ),
  );
});

test('build metadata contains source and CI identity without production authority', () => {
  const metadata = createBuildMetadata(
    rootDirectory,
    { components: ['android', 'backend'], platform: 'linux' },
    sourceEnvironment,
  );
  assert.equal(metadata.source.sha, sourceEnvironment.GITHUB_SHA);
  assert.equal(metadata.build.runId, sourceEnvironment.GITHUB_RUN_ID);
  assert.deepEqual(metadata.build.components, ['android', 'backend']);
  assert.equal(metadata.constraints.externalPublished, false);
  assert.equal(metadata.constraints.productionSigningUsed, false);
  assert.equal(metadata.constraints.productionReady, false);
});

test('manifest generation and verification bind artifacts, SBOMs and checksums', t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'airmax-artifacts-'));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const evidence = path.join(temporary, 'release-evidence');
  const files = path.join(evidence, 'files');
  fs.mkdirSync(files, { recursive: true });

  for (const name of [
    'airmax-backend-1.0.0-0123456789ab-100-1.tar.gz',
    'airmax-admin-1.0.0-0123456789ab-100-1.tar.gz',
    'airmax-android-staging-1.0.0-0123456789ab-100-1.apk',
    'airmax-ios-simulator-1.0.0-0123456789ab-100-1.tar.gz',
  ]) {
    fs.writeFileSync(path.join(files, name), `fixture:${name}\n`);
  }
  generateSboms(rootDirectory, files, sourceEnvironment);
  fs.copyFileSync(
    path.join(rootDirectory, 'release/artifact-matrix.json'),
    path.join(files, 'artifact-matrix.json'),
  );
  fs.copyFileSync(
    path.join(rootDirectory, 'release/release-manifest.schema.json'),
    path.join(files, 'release-manifest.schema.json'),
  );
  for (const platform of ['linux', 'macos']) {
    fs.writeFileSync(
      path.join(files, `build-metadata-${platform}.json`),
      `${JSON.stringify({ schemaVersion: 1, platform, constraints: { externalPublished: false } }, null, 2)}\n`,
    );
  }

  const generated = generateReleaseManifest(
    rootDirectory,
    files,
    evidence,
    sourceEnvironment,
  );
  assert.equal(generated.manifest.schemaVersion, 2);
  assert.equal(generated.manifest.release.tag, null);
  assert.equal(generated.manifest.release.channel, 'foundation');
  assert.equal(generated.manifest.release.lifecycleState, 'foundation');
  assert.equal(
    generated.manifest.release.releaseId,
    'airmax-foundation-1.0.0-0123456789ab-100',
  );
  assert.equal(generated.manifest.governance.approvalState, 'not-requested');
  assert.deepEqual(generated.manifest.governance.approvals, []);
  assert.equal(generated.manifest.promotion.state, 'not-promoted');
  assert.equal(generated.manifest.rollback.state, 'not-assessed');
  assert.equal(
    generated.manifest.artifacts.every(
      entry => entry.productionReady === false,
    ),
    true,
  );
  assert.equal(generated.manifest.sboms.length, 4);
  const result = verifyArtifacts(evidence);
  assert.equal(result.sourceSha, sourceEnvironment.GITHUB_SHA);

  const backend = generated.manifest.artifacts.find(
    entry => entry.id === 'backend-runtime',
  );
  fs.appendFileSync(path.join(evidence, backend.file), 'tampered');
  assert.throws(
    () => verifyArtifacts(evidence),
    /Checksum mismatch|hash mismatch/,
  );
});
