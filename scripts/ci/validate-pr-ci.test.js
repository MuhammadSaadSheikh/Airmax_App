const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
  validateRepositoryFiles,
  validateWorkflow,
} = require('./validate-pr-ci');

const rootDirectory = path.resolve(__dirname, '../..');
const workflow = fs.readFileSync(
  path.join(rootDirectory, '.github/workflows/pull-request-ci.yml'),
  'utf8',
);

test('approved workflow and reproducibility files satisfy the CI policy', () => {
  assert.deepEqual(validateWorkflow(workflow), []);
  assert.deepEqual(validateRepositoryFiles(rootDirectory), []);
});

test('policy rejects privileged pull request triggers', () => {
  const unsafe = workflow.replace('  pull_request:', '  pull_request_target:');

  assert.ok(
    validateWorkflow(unsafe).some(message => message.includes('trigger')),
  );
});

test('policy rejects write permissions and secret consumption', () => {
  const unsafe = workflow
    .replace('  contents: read', '  contents: write')
    .concat('\n# ${{ secrets.PRODUCTION_TOKEN }}\n');
  const violations = validateWorkflow(unsafe);

  assert.ok(violations.some(message => message.includes('write permission')));
  assert.ok(violations.some(message => message.includes('must not consume')));
});

test('policy rejects movable action tags', () => {
  const unsafe = workflow.replace(
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    'actions/checkout@v7',
  );

  assert.ok(
    validateWorkflow(unsafe).some(message =>
      message.includes('full commit SHA'),
    ),
  );
});

test('policy rejects database deployment commands', () => {
  const unsafe = workflow.concat(
    '\n# run: npm --prefix server run db:deploy:safe\n',
  );

  assert.ok(
    validateWorkflow(unsafe).some(message => message.includes('deployment')),
  );
});
