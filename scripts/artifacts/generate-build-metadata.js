const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  assertSanitizedJson,
  getBuildTimestamp,
  getSourceSha,
  parseArguments,
  readJson,
  writeJson,
} = require('./artifact-utils');

function readTrimmed(file) {
  return fs.readFileSync(file, 'utf8').trim();
}

function tryCommand(command, arguments_) {
  const result = spawnSync(command, arguments_, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status !== 0) return null;
  const value = `${result.stdout || ''} ${result.stderr || ''}`
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 300);
  return value || null;
}

function readGradleVersion(rootDirectory) {
  const wrapper = readTrimmed(
    path.join(
      rootDirectory,
      'android/gradle/wrapper/gradle-wrapper.properties',
    ),
  );
  return /gradle-([0-9.]+)-bin\.zip/.exec(wrapper)?.[1] || null;
}

function readCocoaPodsVersion(rootDirectory) {
  const lock = readTrimmed(path.join(rootDirectory, 'ios/Podfile.lock'));
  return /\nCOCOAPODS: ([^\n]+)$/.exec(`\n${lock}`)?.[1] || null;
}

function createBuildMetadata(
  rootDirectory,
  { components, platform = os.platform() },
  environment = process.env,
) {
  const rootPackage = readJson(path.join(rootDirectory, 'package.json'));
  const metadata = {
    schemaVersion: 1,
    source: {
      sha: getSourceSha(rootDirectory, environment),
      ref:
        environment.GITHUB_REF ||
        `refs/heads/${tryCommand('git', ['branch', '--show-current']) || 'unknown'}`,
      repository: environment.GITHUB_REPOSITORY || 'local/airmax',
    },
    build: {
      provider:
        environment.GITHUB_ACTIONS === 'true' ? 'github-actions' : 'local',
      workflow: environment.GITHUB_WORKFLOW || 'local-artifact-foundation',
      runId: environment.GITHUB_RUN_ID || null,
      runNumber: environment.GITHUB_RUN_NUMBER || null,
      runAttempt: environment.GITHUB_RUN_ATTEMPT || null,
      createdAt: getBuildTimestamp(environment),
      platform,
      architecture: os.arch(),
      components: [...components].sort(),
    },
    versions: {
      application: rootPackage.version,
      node: process.version.replace(/^v/, ''),
      npm: tryCommand('npm', ['--version']),
      ruby: tryCommand('ruby', ['--version']),
      java: tryCommand('java', ['-version']),
      xcode: tryCommand('xcodebuild', ['-version']),
      gradle: readGradleVersion(rootDirectory),
      cocoaPods: readCocoaPodsVersion(rootDirectory),
      configuredNode: readTrimmed(path.join(rootDirectory, '.nvmrc')),
      configuredRuby: readTrimmed(path.join(rootDirectory, '.ruby-version')),
      configuredJava: readTrimmed(path.join(rootDirectory, '.java-version')),
    },
    constraints: {
      externalPublished: false,
      productionSigningUsed: false,
      productionReady: false,
    },
  };
  assertSanitizedJson(metadata);
  return metadata;
}

function run() {
  const rootDirectory = path.resolve(__dirname, '../..');
  const arguments_ = parseArguments(process.argv.slice(2));
  if (!arguments_.output || !arguments_.components) {
    throw new Error('--output and --components are required.');
  }
  const components = arguments_.components
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
  if (components.length === 0)
    throw new Error('At least one component is required.');
  const metadata = createBuildMetadata(
    rootDirectory,
    { components, platform: arguments_.platform },
    process.env,
  );
  writeJson(path.resolve(rootDirectory, arguments_.output), metadata);
  console.log(
    `Generated sanitized build metadata for ${components.join(', ')}.`,
  );
}

if (require.main === module) run();

module.exports = { createBuildMetadata };
