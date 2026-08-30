const fs = require('node:fs');
const path = require('node:path');

const WORKFLOW_PATH = '.github/workflows/artifact-foundation.yml';
const ALLOWED_ACTIONS = new Set([
  'actions/checkout',
  'actions/setup-java',
  'actions/setup-node',
  'actions/upload-artifact',
  'actions/download-artifact',
  'ruby/setup-ruby',
]);
const REQUIRED_JOBS = ['policy', 'linux', 'ios', 'evidence'];

function addViolation(violations, condition, message) {
  if (!condition) violations.push(message);
}

function validateArtifactWorkflow(workflow) {
  const violations = [];
  addViolation(
    violations,
    /^on:\n  workflow_dispatch:$/m.test(workflow),
    'Artifact workflow must be manual-only.',
  );
  addViolation(
    violations,
    !/^\s*(?:pull_request|pull_request_target|push|release|schedule|workflow_call):/m.test(
      workflow,
    ),
    'Artifact workflow contains an unapproved automatic or reusable trigger.',
  );
  addViolation(
    violations,
    /^permissions:\n  contents: read$/m.test(workflow),
    'Artifact workflow permissions must be limited to read-only contents.',
  );
  addViolation(
    violations,
    !/^\s*[a-z-]+:\s*write\s*$/m.test(workflow),
    'Artifact workflow requests a write permission.',
  );
  addViolation(
    violations,
    !/\$\{\{\s*secrets\./i.test(workflow),
    'Artifact workflow must not consume secrets.',
  );
  addViolation(
    violations,
    /process\.env\.GITHUB_REF\s*!==\s*'refs\/heads\/main'/.test(workflow),
    'Artifact workflow must fail closed outside main.',
  );

  const forbiddenOperations = [
    /\b(?:npm|pnpm|yarn)\s+publish\b/i,
    /\bdocker\s+(?:login|push)\b/i,
    /\bgh\s+release\b/i,
    /\b(?:kubectl|helm|terraform)\b/i,
    /\bprisma\s+migrate\s+(?:deploy|resolve)\b/i,
    /\bdb:deploy:(?:preflight|safe|verify)\b/i,
    /\b(?:assemble|bundle)ProductionRelease\b/,
    /\bxcodebuild\s+-exportArchive\b/i,
    /\bfastlane\b/i,
    /AIRMAX_ANDROID_(?:KEYSTORE|KEY_ALIAS|KEY_PASSWORD)/,
    /\b(?:ghcr\.io|docker\.io|pkg\.github\.com|play\.google\.com|appstoreconnect)\b/i,
  ];
  addViolation(
    violations,
    forbiddenOperations.every(pattern => !pattern.test(workflow)),
    'Artifact workflow contains publishing, deployment, migration, registry, or production-signing behavior.',
  );

  for (const job of REQUIRED_JOBS) {
    addViolation(
      violations,
      new RegExp(`^  ${job}:$`, 'm').test(workflow),
      `Required artifact job is missing: ${job}.`,
    );
  }

  const actionPattern = /^\s*uses:\s+([^@\s]+)@([^\s#]+)/gm;
  const actions = [...workflow.matchAll(actionPattern)];
  addViolation(
    violations,
    actions.length > 0,
    'Artifact workflow must declare its actions.',
  );
  for (const [, action, reference] of actions) {
    addViolation(
      violations,
      ALLOWED_ACTIONS.has(action),
      `Action is outside the artifact allowlist: ${action}.`,
    );
    addViolation(
      violations,
      /^[a-f0-9]{40}$/.test(reference),
      `Action must be pinned to a full commit SHA: ${action}@${reference}.`,
    );
  }

  const checkoutCount = actions.filter(
    ([, action]) => action === 'actions/checkout',
  ).length;
  addViolation(
    violations,
    checkoutCount > 0 &&
      (workflow.match(/^\s*persist-credentials:\s+false$/gm) || []).length ===
        checkoutCount,
    'Every artifact checkout must disable persisted Git credentials.',
  );

  const uploadCount = actions.filter(
    ([, action]) => action === 'actions/upload-artifact',
  ).length;
  addViolation(
    violations,
    uploadCount > 0,
    'Artifact workflow must retain internal workflow evidence.',
  );
  for (const [pattern, description] of [
    [/^\s*retention-days:\s+14$/gm, '14-day retention'],
    [/^\s*if-no-files-found:\s+error$/gm, 'fail-closed missing-file handling'],
    [/^\s*overwrite:\s+false$/gm, 'immutable artifact naming'],
    [/^\s*include-hidden-files:\s+false$/gm, 'hidden-file exclusion'],
  ]) {
    addViolation(
      violations,
      (workflow.match(pattern) || []).length === uploadCount,
      `Every upload must configure ${description}.`,
    );
  }

  addViolation(
    violations,
    /assembleStagingRelease/.test(workflow) &&
      !/assembleProductionRelease/.test(workflow),
    'Android artifact build must remain on the staging release variant.',
  );
  addViolation(
    violations,
    /CODE_SIGNING_ALLOWED=NO/.test(workflow),
    'iOS artifact build must explicitly disable code signing.',
  );
  addViolation(
    violations,
    (workflow.match(/^\s*timeout-minutes:\s+\d+$/gm) || []).length ===
      REQUIRED_JOBS.length,
    'Every artifact job must define a timeout.',
  );
  return violations;
}

function validateArtifactContracts(rootDirectory) {
  const violations = [];
  const matrixPath = path.join(rootDirectory, 'release/artifact-matrix.json');
  const schemaPath = path.join(
    rootDirectory,
    'release/release-manifest.schema.json',
  );
  for (const file of [matrixPath, schemaPath]) {
    if (!fs.existsSync(file))
      violations.push(
        `Required artifact contract is missing: ${path.relative(rootDirectory, file)}.`,
      );
  }
  if (violations.length > 0) return violations;

  const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  addViolation(
    violations,
    matrix.schemaVersion === 1,
    'Artifact matrix schemaVersion must be 1.',
  );
  addViolation(
    violations,
    matrix.externalPublicationEnabled === false,
    'Artifact matrix must disable external publication.',
  );
  addViolation(
    violations,
    matrix.authoritativeStorageConfigured === false,
    'Artifact matrix must not claim authoritative storage.',
  );
  addViolation(
    violations,
    matrix.retention?.days === 14,
    'Artifact matrix must declare 14-day foundation retention.',
  );
  addViolation(
    violations,
    Array.isArray(matrix.artifacts) &&
      matrix.artifacts.length === 4 &&
      matrix.artifacts.every(entry => entry.productionReady === false),
    'Artifact matrix must define four non-production-ready component artifacts.',
  );
  addViolation(
    violations,
    Array.isArray(matrix.sboms) &&
      matrix.sboms.length === 4 &&
      matrix.sboms.every(
        entry => entry.format === 'CycloneDX' && entry.specVersion === '1.6',
      ),
    'Artifact matrix must define four CycloneDX 1.6 SBOMs.',
  );
  addViolation(
    violations,
    schema.$schema === 'https://json-schema.org/draft/2020-12/schema',
    'Release manifest schema must use JSON Schema 2020-12.',
  );
  addViolation(
    violations,
    schema.properties?.schemaVersion?.const === 2,
    'Release manifest schema must use release metadata schemaVersion 2.',
  );
  addViolation(
    violations,
    ['governance', 'evidence', 'promotion', 'rollback'].every(property =>
      schema.required?.includes(property),
    ),
    'Release manifest schema must require governance, evidence, promotion and rollback metadata.',
  );
  addViolation(
    violations,
    schema.properties?.release?.properties?.tag &&
      schema.properties?.release?.properties?.releaseId &&
      schema.properties?.release?.properties?.channel &&
      schema.properties?.release?.properties?.lifecycleState,
    'Release manifest schema must bind release identity and lifecycle metadata.',
  );
  addViolation(
    violations,
    schema.properties?.governance?.properties?.approvalState &&
      schema.properties?.promotion?.properties?.state &&
      schema.properties?.rollback?.properties?.state,
    'Release manifest schema must define approval, promotion and rollback states.',
  );
  addViolation(
    violations,
    schema.properties?.constraints?.properties?.externalPublished?.const ===
      false &&
      schema.properties?.constraints?.properties?.productionSigningUsed
        ?.const === false,
    'Release manifest schema must prohibit external publication and production signing.',
  );
  return violations;
}

function run(rootDirectory = path.resolve(__dirname, '../..')) {
  const workflow = fs.readFileSync(
    path.join(rootDirectory, WORKFLOW_PATH),
    'utf8',
  );
  const violations = [
    ...validateArtifactWorkflow(workflow),
    ...validateArtifactContracts(rootDirectory),
  ];
  if (violations.length > 0) {
    for (const violation of violations)
      console.error(`Artifact policy violation: ${violation}`);
    return 1;
  }
  console.log('Artifact workflow and contracts satisfy the foundation policy.');
  return 0;
}

if (require.main === module) process.exitCode = run();

module.exports = {
  validateArtifactContracts,
  validateArtifactWorkflow,
};
