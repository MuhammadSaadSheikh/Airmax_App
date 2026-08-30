const fs = require('node:fs');
const path = require('node:path');

const {
  assertSanitizedJson,
  parseArguments,
  readJson,
  safeRelative,
  sha256File,
  walkFiles,
} = require('./artifact-utils');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function parseChecksumFile(file) {
  const entries = new Map();
  for (const line of fs.readFileSync(file, 'utf8').trim().split('\n')) {
    const match = /^([a-f0-9]{64})  ([a-zA-Z0-9._/-]+)$/.exec(line);
    assert(match, `Invalid SHA256SUMS entry: ${line}`);
    assert(!entries.has(match[2]), `Duplicate SHA256SUMS path: ${match[2]}`);
    assert(
      !match[2].startsWith('/') && !match[2].split('/').includes('..'),
      `Unsafe checksum path: ${match[2]}`,
    );
    entries.set(match[2], match[1]);
  }
  return entries;
}

function validateManifest(manifest) {
  assert(manifest.schemaVersion === 2, 'Manifest schemaVersion must be 2.');
  assert(
    /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(
      manifest.release?.version || '',
    ),
    'Manifest release version is invalid.',
  );
  assert(
    /^[a-f0-9]{40}$/.test(manifest.release?.sourceSha || ''),
    'Manifest source SHA is invalid.',
  );
  assert(
    /^airmax-foundation-[0-9A-Za-z][0-9A-Za-z._+-]{0,139}-(?:[0-9]+|local)$/.test(
      manifest.release?.releaseId || '',
    ),
    'Foundation release ID is invalid.',
  );
  assert(
    manifest.release?.tag === null &&
      manifest.release?.channel === 'foundation' &&
      manifest.release?.lifecycleState === 'foundation',
    'Foundation manifest must not claim a tag or release lifecycle authority.',
  );
  assert(
    manifest.governance?.approvalState === 'not-requested' &&
      manifest.governance?.approvalRecordId === null &&
      manifest.governance?.changeRecordId === null &&
      Array.isArray(manifest.governance?.approvals) &&
      manifest.governance.approvals.length === 0,
    'Foundation manifest must not claim release approval.',
  );
  const evidenceValues = Object.values(manifest.evidence || {});
  assert(
    evidenceValues.length === 7 &&
      evidenceValues.every(value => value === null),
    'Foundation manifest must not claim release evidence approvals.',
  );
  assert(
    manifest.promotion?.state === 'not-promoted' &&
      Array.isArray(manifest.promotion?.records) &&
      manifest.promotion.records.length === 0,
    'Foundation manifest must not claim environment promotion.',
  );
  assert(
    manifest.rollback?.state === 'not-assessed' &&
      manifest.rollback?.predecessorReleaseId === null &&
      manifest.rollback?.decisionRecordRef === null &&
      manifest.rollback?.applicationCompatibility === 'not-assessed' &&
      manifest.rollback?.databaseCompatibility === 'not-assessed' &&
      manifest.rollback?.mobileStrategy === 'not-assessed',
    'Foundation manifest must not claim rollback eligibility.',
  );
  assert(
    ['github-actions', 'local'].includes(manifest.build?.provider),
    'Manifest build provider is invalid.',
  );
  assert(
    !Number.isNaN(new Date(manifest.build?.createdAt).valueOf()),
    'Manifest build timestamp is invalid.',
  );
  assert(
    Array.isArray(manifest.artifacts) && manifest.artifacts.length >= 1,
    'Manifest artifacts are missing.',
  );
  assert(
    Array.isArray(manifest.sboms) && manifest.sboms.length >= 4,
    'Manifest SBOMs are missing.',
  );
  assert(
    manifest.constraints?.externalPublished === false,
    'Manifest must prohibit external publication.',
  );
  assert(
    manifest.constraints?.productionSigningUsed === false,
    'Manifest must prohibit production signing.',
  );
  assert(
    manifest.constraints?.deployable === false,
    'Foundation manifest must not claim deployability.',
  );
  assert(
    manifest.artifacts.every(artifact => artifact.productionReady === false),
    'Foundation artifact must not be marked production-ready.',
  );
  assertSanitizedJson(manifest);
}

function verifyRecordedFile(rootDirectory, record) {
  assert(
    /^files\/[a-zA-Z0-9._/-]+$/.test(record.file),
    `Invalid manifest file path: ${record.file}`,
  );
  const absolute = path.resolve(rootDirectory, record.file);
  assert(
    absolute.startsWith(`${path.resolve(rootDirectory)}${path.sep}`),
    `Manifest file escapes root: ${record.file}`,
  );
  assert(
    fs.existsSync(absolute),
    `Manifest file does not exist: ${record.file}`,
  );
  assert(
    fs.statSync(absolute).isFile(),
    `Manifest entry is not a file: ${record.file}`,
  );
  assert(
    /^[a-f0-9]{64}$/.test(record.sha256),
    `Manifest hash is malformed: ${record.file}`,
  );
  assert(
    Number.isSafeInteger(record.size) && record.size > 0,
    `Manifest size is invalid: ${record.file}`,
  );
  assert(
    sha256File(absolute) === record.sha256,
    `Manifest hash mismatch: ${record.file}`,
  );
  assert(
    fs.statSync(absolute).size === record.size,
    `Manifest size mismatch: ${record.file}`,
  );
}

function validateSbom(rootDirectory, record) {
  verifyRecordedFile(rootDirectory, record);
  const bom = readJson(path.resolve(rootDirectory, record.file));
  assert(
    bom.bomFormat === 'CycloneDX',
    `SBOM format is invalid: ${record.file}`,
  );
  assert(
    bom.specVersion === '1.6',
    `SBOM specVersion is invalid: ${record.file}`,
  );
  assert(
    Array.isArray(bom.components),
    `SBOM components are missing: ${record.file}`,
  );
  assertSanitizedJson(bom);
}

function verifyArtifacts(rootDirectory) {
  const manifestFile = path.join(rootDirectory, 'release-manifest.json');
  const checksumFile = path.join(rootDirectory, 'SHA256SUMS');
  assert(fs.existsSync(manifestFile), 'release-manifest.json is missing.');
  assert(fs.existsSync(checksumFile), 'SHA256SUMS is missing.');

  const checksums = parseChecksumFile(checksumFile);
  const files = walkFiles(rootDirectory).filter(
    file => path.resolve(file) !== path.resolve(checksumFile),
  );
  assert(
    checksums.size === files.length,
    'SHA256SUMS does not cover every release-evidence file exactly once.',
  );
  for (const file of files) {
    const relative = safeRelative(rootDirectory, file);
    assert(checksums.has(relative), `SHA256SUMS is missing ${relative}.`);
    assert(
      checksums.get(relative) === sha256File(file),
      `Checksum mismatch: ${relative}`,
    );
  }

  const manifest = readJson(manifestFile);
  validateManifest(manifest);
  for (const artifact of manifest.artifacts)
    verifyRecordedFile(rootDirectory, artifact);
  for (const sbom of manifest.sboms) validateSbom(rootDirectory, sbom);

  const records = [...manifest.artifacts, ...manifest.sboms];
  const recordedFiles = new Set(records.map(record => record.file));
  assert(
    recordedFiles.size === records.length,
    'Manifest contains a duplicate file record.',
  );
  const payloadFiles = walkFiles(path.join(rootDirectory, 'files')).map(file =>
    safeRelative(rootDirectory, file),
  );
  assert(
    payloadFiles.length === recordedFiles.size &&
      payloadFiles.every(file => recordedFiles.has(file)),
    'Manifest does not account for every payload file exactly once.',
  );

  const requiredArtifacts = new Set([
    'backend-runtime',
    'admin-server',
    'android-staging',
    'ios-simulator',
  ]);
  for (const artifact of manifest.artifacts)
    requiredArtifacts.delete(artifact.id);
  assert(
    requiredArtifacts.size === 0,
    `Required artifact records are missing: ${[...requiredArtifacts].join(', ')}`,
  );
  const requiredSboms = new Set(['backend', 'admin', 'android', 'ios']);
  for (const sbom of manifest.sboms) requiredSboms.delete(sbom.component);
  assert(
    requiredSboms.size === 0,
    `Required SBOM records are missing: ${[...requiredSboms].join(', ')}`,
  );

  return {
    artifactCount: manifest.artifacts.length,
    sbomCount: manifest.sboms.length,
    sourceSha: manifest.release.sourceSha,
  };
}

function run() {
  const rootDirectory = path.resolve(__dirname, '../..');
  const arguments_ = parseArguments(process.argv.slice(2));
  const evidenceRoot = path.resolve(
    rootDirectory,
    arguments_.root || 'build/artifacts/release-evidence',
  );
  const result = verifyArtifacts(evidenceRoot);
  console.log(
    `Verified ${result.artifactCount} artifacts and ${result.sbomCount} SBOMs for ${result.sourceSha}.`,
  );
}

if (require.main === module) run();

module.exports = {
  parseChecksumFile,
  validateManifest,
  verifyArtifacts,
};
