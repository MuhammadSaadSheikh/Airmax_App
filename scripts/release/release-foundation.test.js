const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  getComponentVersionReadiness,
  validateApprovedGovernance,
  validateFoundationManifest,
  validateReleaseAutomationSafety,
  validateReleaseIdentity,
  validateRepositoryContracts,
} = require('./validate-release-foundation');

const rootDirectory = path.resolve(__dirname, '../..');
const sourceSha = '0123456789abcdef0123456789abcdef01234567';

function foundationManifest() {
  return {
    schemaVersion: 2,
    release: {
      version: '1.0.0',
      releaseId: 'airmax-foundation-1.0.0-0123456789ab-100',
      tag: null,
      channel: 'foundation',
      lifecycleState: 'foundation',
      sourceSha,
    },
    governance: {
      approvalState: 'not-requested',
      approvalRecordId: null,
      changeRecordId: null,
      approvals: [],
    },
    evidence: {
      releaseNotesRef: null,
      changelogRef: null,
      qaRef: null,
      securityRef: null,
      businessAcceptanceRef: null,
      databaseRef: null,
      backupRecoveryRef: null,
    },
    promotion: { state: 'not-promoted', records: [] },
    rollback: {
      state: 'not-assessed',
      predecessorReleaseId: null,
      decisionRecordRef: null,
    },
    artifacts: [{ productionReady: false }],
    constraints: {
      externalPublished: false,
      productionSigningUsed: false,
      deployable: false,
    },
  };
}

function approvedGovernance() {
  const decidedAt = '2026-08-30T00:00:00.000Z';
  return {
    approvalState: 'approved',
    approvalRecordId: 'APR-100',
    changeRecordId: 'CHG-100',
    approvals: [
      'release-manager',
      'engineering-owner',
      'database-owner',
      'security-owner',
      'business-owner',
    ].map(role => ({
      role,
      decision: 'approved',
      decidedAt,
      evidenceRef: `evidence/${role}.json`,
    })),
  };
}

test('repository release contracts satisfy foundation policy', () => {
  const result = validateRepositoryContracts(rootDirectory);
  assert.deepEqual(result.violations, []);
  assert.ok(Array.isArray(result.readinessFindings));
});

test('release identity validator binds version tag ID and full source SHA', () => {
  assert.deepEqual(
    validateReleaseIdentity({
      version: '2.4.0',
      tag: 'v2.4.0',
      releaseId: 'airmax-v2.4.0',
      sourceSha,
      channel: 'stable',
    }),
    [],
  );
  assert.deepEqual(
    validateReleaseIdentity({
      version: '2.4.0-rc.2',
      tag: 'v2.4.0-rc.2',
      releaseId: 'airmax-v2.4.0-rc.2',
      sourceSha,
      channel: 'candidate',
    }),
    [],
  );
});

test('release identity validator rejects reused or mismatched identity', () => {
  const violations = validateReleaseIdentity({
    version: '2.4.0',
    tag: 'v2.3.0',
    releaseId: 'airmax-v2.4.0',
    sourceSha: '0123456789ab',
    channel: 'stable',
  });
  assert.ok(violations.some(message => message.includes('exactly match')));
  assert.ok(violations.some(message => message.includes('airmax-<tag>')));
  assert.ok(violations.some(message => message.includes('40-character')));
});

test('foundation manifest cannot claim approval promotion or deployability', () => {
  const manifest = foundationManifest();
  assert.deepEqual(validateFoundationManifest(manifest), []);

  manifest.governance.approvalState = 'approved';
  manifest.promotion.state = 'production';
  manifest.constraints.deployable = true;
  const violations = validateFoundationManifest(manifest);
  assert.ok(violations.some(message => message.includes('approval')));
  assert.ok(violations.some(message => message.includes('promotion')));
  assert.ok(violations.some(message => message.includes('deployment')));
});

test('approved governance requires unique complete role decisions', () => {
  assert.deepEqual(validateApprovedGovernance(approvedGovernance()), []);

  const incomplete = approvedGovernance();
  incomplete.approvals = incomplete.approvals.filter(
    approval => approval.role !== 'security-owner',
  );
  incomplete.approvals.push({ ...incomplete.approvals[0] });
  const violations = validateApprovedGovernance(incomplete);
  assert.ok(violations.some(message => message.includes('duplicated')));
  assert.ok(violations.some(message => message.includes('security-owner')));
});

test('release foundation rejects operational automation and secret access', () => {
  assert.deepEqual(
    validateReleaseAutomationSafety('node scripts/release/validate.js'),
    [],
  );
  const violations = validateReleaseAutomationSafety(`
    git tag v1.0.0
    gh release create v1.0.0
    npm publish
    echo \${{ secrets.PRODUCTION_TOKEN }}
  `);
  assert.equal(violations.length, 1);
  assert.ok(violations[0].includes('tagging'));
});

test('component readiness reports mismatched marketing versions without changing them', t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'airmax-release-'));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.mkdirSync(path.join(fixture, 'android/app'), { recursive: true });
  fs.mkdirSync(path.join(fixture, 'ios/Airmax.xcodeproj'), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(fixture, 'android/app/build.gradle'),
    'versionCode 1\nversionName "1.0"\n',
  );
  fs.writeFileSync(
    path.join(fixture, 'ios/Airmax.xcodeproj/project.pbxproj'),
    'MARKETING_VERSION = 1.0;\nCURRENT_PROJECT_VERSION = 1;\n',
  );

  const findings = getComponentVersionReadiness(fixture, '1.0.0');
  assert.ok(findings.some(finding => finding.includes('Android versionName')));
  assert.ok(
    findings.some(finding => finding.includes('iOS MARKETING_VERSION')),
  );
});
