const fs = require('node:fs');
const path = require('node:path');

const SEMVER_PATTERN =
  /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const TAG_PATTERN = /^v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/;
const SOURCE_SHA_PATTERN = /^[a-f0-9]{40}$/;
const FOUNDATION_ID_PATTERN =
  /^airmax-foundation-[0-9A-Za-z][0-9A-Za-z._+-]{0,139}-(?:[0-9]+|local)$/;
const REQUIRED_APPROVAL_ROLES = [
  'release-manager',
  'engineering-owner',
  'database-owner',
  'security-owner',
  'business-owner',
];
const REQUIRED_FILES = [
  'CHANGELOG.md',
  'docs/release-management.md',
  'docs/release-versioning-policy.md',
  'docs/release-raci.md',
  'docs/release-approval-workflow.md',
  'docs/release-promotion-lifecycle.md',
  'docs/release-rollback-governance.md',
  'docs/release-communication-policy.md',
  'release/release-manifest.schema.json',
  'release/templates/release-approval.md',
  'release/templates/release-notes.md',
];

function addViolation(violations, condition, message) {
  if (!condition) violations.push(message);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function validateReleaseIdentity({
  version,
  tag,
  releaseId,
  sourceSha,
  channel,
}) {
  const violations = [];
  addViolation(
    violations,
    SEMVER_PATTERN.test(version || ''),
    'Release version must be valid Semantic Versioning.',
  );
  addViolation(
    violations,
    TAG_PATTERN.test(tag || ''),
    'Release tag must use vMAJOR.MINOR.PATCH or vMAJOR.MINOR.PATCH-rc.N.',
  );
  addViolation(
    violations,
    tag === `v${version}`,
    'Release tag must exactly match the release version.',
  );
  addViolation(
    violations,
    releaseId === `airmax-${tag}`,
    'Stable or candidate release ID must be airmax-<tag>.',
  );
  addViolation(
    violations,
    SOURCE_SHA_PATTERN.test(sourceSha || ''),
    'Release source SHA must be a full lowercase 40-character SHA.',
  );
  if (channel === 'candidate') {
    addViolation(
      violations,
      /^v[0-9]+\.[0-9]+\.[0-9]+-rc\.[1-9][0-9]*$/.test(tag || ''),
      'Candidate tags must use vMAJOR.MINOR.PATCH-rc.N.',
    );
  }
  if (channel === 'stable' || channel === 'hotfix') {
    addViolation(
      violations,
      /^v[0-9]+\.[0-9]+\.[0-9]+$/.test(tag || ''),
      'Stable and hotfix tags must not contain a prerelease suffix.',
    );
  }
  addViolation(
    violations,
    ['candidate', 'stable', 'hotfix'].includes(channel),
    'Release identity channel is invalid.',
  );
  return violations;
}

function validateFoundationManifest(manifest) {
  const violations = [];
  addViolation(
    violations,
    manifest?.schemaVersion === 2,
    'Release manifest must use schemaVersion 2.',
  );
  addViolation(
    violations,
    SEMVER_PATTERN.test(manifest?.release?.version || ''),
    'Foundation manifest release version is invalid.',
  );
  addViolation(
    violations,
    FOUNDATION_ID_PATTERN.test(manifest?.release?.releaseId || ''),
    'Foundation manifest release ID is invalid.',
  );
  addViolation(
    violations,
    SOURCE_SHA_PATTERN.test(manifest?.release?.sourceSha || ''),
    'Foundation manifest source SHA is invalid.',
  );
  addViolation(
    violations,
    manifest?.release?.tag === null &&
      manifest?.release?.channel === 'foundation' &&
      manifest?.release?.lifecycleState === 'foundation',
    'Foundation manifest must not claim a tag or approved lifecycle state.',
  );
  addViolation(
    violations,
    manifest?.governance?.approvalState === 'not-requested' &&
      manifest?.governance?.approvalRecordId === null &&
      manifest?.governance?.changeRecordId === null &&
      Array.isArray(manifest?.governance?.approvals) &&
      manifest.governance.approvals.length === 0,
    'Foundation manifest must not claim release approval.',
  );
  addViolation(
    violations,
    Object.values(manifest?.evidence || {}).length === 7 &&
      Object.values(manifest.evidence).every(value => value === null),
    'Foundation manifest must not claim approval evidence.',
  );
  addViolation(
    violations,
    manifest?.promotion?.state === 'not-promoted' &&
      Array.isArray(manifest?.promotion?.records) &&
      manifest.promotion.records.length === 0,
    'Foundation manifest must not claim environment promotion.',
  );
  addViolation(
    violations,
    manifest?.rollback?.state === 'not-assessed' &&
      manifest?.rollback?.predecessorReleaseId === null &&
      manifest?.rollback?.decisionRecordRef === null,
    'Foundation manifest must not claim rollback eligibility.',
  );
  addViolation(
    violations,
    manifest?.constraints?.externalPublished === false &&
      manifest?.constraints?.productionSigningUsed === false &&
      manifest?.constraints?.deployable === false,
    'Foundation manifest must prohibit publication, production signing and deployment.',
  );
  addViolation(
    violations,
    Array.isArray(manifest?.artifacts) &&
      manifest.artifacts.every(artifact => artifact.productionReady === false),
    'Foundation artifacts must remain non-production-ready.',
  );
  return violations;
}

function validateApprovedGovernance(governance) {
  const violations = [];
  addViolation(
    violations,
    governance?.approvalState === 'approved',
    'Approved release governance must have approvalState approved.',
  );
  addViolation(
    violations,
    typeof governance?.approvalRecordId === 'string' &&
      governance.approvalRecordId.length > 0,
    'Approved release governance requires an approval record ID.',
  );
  addViolation(
    violations,
    typeof governance?.changeRecordId === 'string' &&
      governance.changeRecordId.length > 0,
    'Approved release governance requires a change record ID.',
  );
  const approvals = Array.isArray(governance?.approvals)
    ? governance.approvals
    : [];
  const roles = new Set(approvals.map(approval => approval.role));
  addViolation(
    violations,
    roles.size === approvals.length,
    'Release approval roles must not be duplicated.',
  );
  for (const role of REQUIRED_APPROVAL_ROLES) {
    const approval = approvals.find(entry => entry.role === role);
    const acceptedDecision =
      approval?.decision === 'approved' ||
      (role === 'database-owner' && approval?.decision === 'not-applicable');
    addViolation(
      violations,
      acceptedDecision &&
        typeof approval?.decidedAt === 'string' &&
        !Number.isNaN(new Date(approval.decidedAt).valueOf()) &&
        typeof approval?.evidenceRef === 'string',
      `Required approval is incomplete: ${role}.`,
    );
  }
  return violations;
}

function validateReleaseAutomationSafety(content) {
  const violations = [];
  const forbidden = [
    /\bgit\s+tag\b/i,
    /\bgh\s+release\b/i,
    /\b(?:npm|pnpm|yarn)\s+publish\b/i,
    /\bdocker\s+(?:login|push)\b/i,
    /\bprisma\s+migrate\s+(?:deploy|resolve)\b/i,
    /\b(?:kubectl|helm|terraform)\b/i,
    /assembleProductionRelease/,
    /xcodebuild\s+-exportArchive/i,
    /\$\{\{\s*secrets\./i,
  ];
  addViolation(
    violations,
    forbidden.every(pattern => !pattern.test(content)),
    'Release foundation automation contains tagging, publishing, deployment, migration, production signing or secret access.',
  );
  return violations;
}

function getComponentVersionReadiness(rootDirectory, canonicalVersion) {
  const findings = [];
  const android = fs.readFileSync(
    path.join(rootDirectory, 'android/app/build.gradle'),
    'utf8',
  );
  const ios = fs.readFileSync(
    path.join(rootDirectory, 'ios/Airmax.xcodeproj/project.pbxproj'),
    'utf8',
  );
  const androidVersion = /versionName\s+["']([^"']+)["']/.exec(android)?.[1];
  const androidCode = Number(/versionCode\s+([0-9]+)/.exec(android)?.[1]);
  const iosVersions = [
    ...ios.matchAll(/MARKETING_VERSION\s*=\s*([^;]+);/g),
  ].map(match => match[1].trim());
  const iosBuilds = [
    ...ios.matchAll(/CURRENT_PROJECT_VERSION\s*=\s*([^;]+);/g),
  ].map(match => match[1].trim());

  if (androidVersion !== canonicalVersion) {
    findings.push(
      `Android versionName ${androidVersion || '<missing>'} does not match canonical ${canonicalVersion}.`,
    );
  }
  if (!Number.isSafeInteger(androidCode) || androidCode < 1) {
    findings.push('Android versionCode must be a positive integer.');
  }
  if (
    iosVersions.length === 0 ||
    iosVersions.some(version => version !== canonicalVersion)
  ) {
    findings.push(
      `iOS MARKETING_VERSION values do not all match canonical ${canonicalVersion}.`,
    );
  }
  if (
    iosBuilds.length === 0 ||
    iosBuilds.some(value => !/^[1-9][0-9]*$/.test(value))
  ) {
    findings.push(
      'iOS CURRENT_PROJECT_VERSION values must be positive integers.',
    );
  }
  return findings;
}

function validateRepositoryContracts(rootDirectory) {
  const violations = [];
  for (const file of REQUIRED_FILES) {
    addViolation(
      violations,
      fs.existsSync(path.join(rootDirectory, file)),
      `Required release foundation file is missing: ${file}.`,
    );
  }
  if (violations.length > 0) return { readinessFindings: [], violations };

  const rootPackage = readJson(path.join(rootDirectory, 'package.json'));
  const backendPackage = readJson(
    path.join(rootDirectory, 'server/package.json'),
  );
  const adminPackage = readJson(path.join(rootDirectory, 'admin/package.json'));
  addViolation(
    violations,
    SEMVER_PATTERN.test(rootPackage.version || ''),
    'Canonical package version must be valid Semantic Versioning.',
  );
  addViolation(
    violations,
    backendPackage.version === rootPackage.version &&
      adminPackage.version === rootPackage.version,
    'Backend and admin package versions must match the canonical package version.',
  );
  addViolation(
    violations,
    rootPackage.scripts?.['release:validate'] ===
      'node scripts/release/validate-release-foundation.js',
    'release:validate must run the read-only release foundation validator.',
  );
  addViolation(
    violations,
    rootPackage.scripts?.['test:release'] ===
      'node --test scripts/release/*.test.js',
    'test:release must run the release policy tests.',
  );

  const schema = readJson(
    path.join(rootDirectory, 'release/release-manifest.schema.json'),
  );
  addViolation(
    violations,
    schema.properties?.schemaVersion?.const === 2,
    'Release manifest schema must use schemaVersion 2.',
  );
  addViolation(
    violations,
    ['governance', 'evidence', 'promotion', 'rollback'].every(property =>
      schema.required?.includes(property),
    ),
    'Release manifest schema is missing release governance metadata.',
  );
  addViolation(
    violations,
    schema.properties?.constraints?.properties?.externalPublished?.const ===
      false &&
      schema.properties?.constraints?.properties?.productionSigningUsed
        ?.const === false &&
      schema.properties?.constraints?.properties?.deployable?.const === false,
    'Release manifest schema must preserve foundation safety constraints.',
  );

  const management = fs.readFileSync(
    path.join(rootDirectory, 'docs/release-management.md'),
    'utf8',
  );
  const versioning = fs.readFileSync(
    path.join(rootDirectory, 'docs/release-versioning-policy.md'),
    'utf8',
  );
  addViolation(
    violations,
    /does not create a tag, GitHub release,\s*deployment, publication/i.test(
      management,
    ),
    'Release management policy must state its non-operational boundary.',
  );
  addViolation(
    violations,
    /No tool introduced by Phase 5A\.3\.3 creates tags or GitHub releases\./.test(
      versioning,
    ),
    'Version policy must prohibit tag and GitHub release creation in this phase.',
  );

  return {
    readinessFindings: getComponentVersionReadiness(
      rootDirectory,
      rootPackage.version,
    ),
    violations,
  };
}

function run(rootDirectory = path.resolve(__dirname, '../..')) {
  const result = validateRepositoryContracts(rootDirectory);
  if (result.violations.length > 0) {
    for (const violation of result.violations) {
      console.error(`Release policy violation: ${violation}`);
    }
    return 1;
  }
  console.log('Release management foundation controls are valid.');
  for (const finding of result.readinessFindings) {
    console.log(`Production candidate blocker: ${finding}`);
  }
  console.log(
    'Validation does not create or approve tags, releases, publications or deployments.',
  );
  return 0;
}

if (require.main === module) process.exitCode = run();

module.exports = {
  REQUIRED_APPROVAL_ROLES,
  getComponentVersionReadiness,
  run,
  validateApprovedGovernance,
  validateFoundationManifest,
  validateReleaseAutomationSafety,
  validateReleaseIdentity,
  validateRepositoryContracts,
};
