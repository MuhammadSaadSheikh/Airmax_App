const fs = require('node:fs');
const path = require('node:path');

const WORKFLOW_PATH = '.github/workflows/pull-request-ci.yml';
const REQUIRED_JOBS = [
  'policy',
  'mobile',
  'backend',
  'admin',
  'android',
  'ios',
];
const ALLOWED_ACTIONS = new Set([
  'actions/checkout',
  'actions/setup-java',
  'actions/setup-node',
  'ruby/setup-ruby',
]);

function addViolation(violations, condition, message) {
  if (!condition) {
    violations.push(message);
  }
}

function validateWorkflow(workflow) {
  const violations = [];

  addViolation(
    violations,
    /^on:\n  pull_request:\n    branches:\n      - main$/m.test(workflow),
    'Workflow must run only for pull requests targeting main.',
  );
  addViolation(
    violations,
    /^permissions:\n  contents: read$/m.test(workflow),
    'Workflow permissions must be limited to read-only repository contents.',
  );
  addViolation(
    violations,
    !/^\s*(?:pull_request_target|push|workflow_dispatch|workflow_call|schedule):/m.test(
      workflow,
    ),
    'Workflow contains a trigger outside the approved pull-request boundary.',
  );
  addViolation(
    violations,
    !/^\s*[a-z-]+:\s*write\s*$/m.test(workflow),
    'Workflow requests a write permission.',
  );
  addViolation(
    violations,
    !/\$\{\{\s*secrets\./i.test(workflow),
    'Pull-request CI must not consume repository or environment secrets.',
  );

  const forbiddenOperations = [
    /\bprisma\s+migrate\s+deploy\b/i,
    /\bdb:deploy:(?:preflight|safe|verify)\b/i,
    /\b(?:kubectl|helm|terraform)\b/i,
    /\bdocker\s+(?:login|push)\b/i,
    /\bgh\s+release\b/i,
    /AIRMAX_ANDROID_(?:KEYSTORE|KEY_ALIAS|KEY_PASSWORD)/,
  ];
  addViolation(
    violations,
    forbiddenOperations.every(pattern => !pattern.test(workflow)),
    'Workflow contains a deployment, production signing, or infrastructure operation.',
  );

  for (const job of REQUIRED_JOBS) {
    addViolation(
      violations,
      new RegExp(`^  ${job}:$`, 'm').test(workflow),
      `Required CI job is missing: ${job}.`,
    );
  }

  const actionPattern = /^\s*uses:\s+([^@\s]+)@([^\s#]+)/gm;
  const actions = [...workflow.matchAll(actionPattern)];
  addViolation(
    violations,
    actions.length > 0,
    'Workflow must declare its actions.',
  );

  for (const [, action, reference] of actions) {
    addViolation(
      violations,
      ALLOWED_ACTIONS.has(action),
      `Action is outside the approved allowlist: ${action}.`,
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
  const credentialBoundaryCount = (
    workflow.match(/^\s*persist-credentials:\s+false$/gm) || []
  ).length;
  addViolation(
    violations,
    checkoutCount > 0 && credentialBoundaryCount === checkoutCount,
    'Every checkout must disable persisted Git credentials.',
  );

  addViolation(
    violations,
    (workflow.match(/^\s*timeout-minutes:\s+\d+$/gm) || []).length ===
      REQUIRED_JOBS.length,
    'Every CI job must define an execution timeout.',
  );
  addViolation(
    violations,
    /assembleStagingRelease/.test(workflow) &&
      !/assembleProductionRelease/.test(workflow),
    'Android CI must build only the approved non-production release variant.',
  );
  addViolation(
    violations,
    /CODE_SIGNING_ALLOWED=NO/.test(workflow),
    'iOS CI must explicitly disable code signing.',
  );

  return violations;
}

function validateRepositoryFiles(rootDirectory) {
  const requiredFiles = [
    '.nvmrc',
    '.ruby-version',
    '.java-version',
    'package-lock.json',
    'server/package-lock.json',
    'admin/package-lock.json',
    'Gemfile.lock',
    'ios/Podfile.lock',
    'android/gradle/wrapper/gradle-wrapper.properties',
  ];

  return requiredFiles
    .filter(file => !fs.existsSync(path.join(rootDirectory, file)))
    .map(file => `Required reproducibility file is missing: ${file}.`);
}

function run(rootDirectory = path.resolve(__dirname, '../..')) {
  const workflow = fs.readFileSync(
    path.join(rootDirectory, WORKFLOW_PATH),
    'utf8',
  );
  const violations = [
    ...validateWorkflow(workflow),
    ...validateRepositoryFiles(rootDirectory),
  ];

  if (violations.length > 0) {
    for (const violation of violations) {
      console.error(`CI policy violation: ${violation}`);
    }
    return 1;
  }

  console.log('Pull-request CI policy and reproducibility files are valid.');
  return 0;
}

if (require.main === module) {
  process.exitCode = run();
}

module.exports = {
  validateRepositoryFiles,
  validateWorkflow,
};
