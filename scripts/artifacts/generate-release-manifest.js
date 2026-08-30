const fs = require('node:fs');
const path = require('node:path');

const {
  assertSanitizedJson,
  getBuildTimestamp,
  getSourceSha,
  parseArguments,
  readJson,
  safeRelative,
  sha256File,
  walkFiles,
  writeJson,
} = require('./artifact-utils');

function foundationEvidence(file) {
  const name = path.basename(file);
  if (name === 'artifact-matrix.json') {
    return {
      id: 'artifact-matrix',
      kind: 'metadata',
      mediaType: 'application/json',
    };
  }
  if (name === 'release-manifest.schema.json') {
    return {
      id: 'manifest-schema',
      kind: 'schema',
      mediaType: 'application/schema+json',
    };
  }
  if (/^build-metadata-(?:linux|macos)\.json$/.test(name)) {
    return {
      id: name.replace(/\.json$/, ''),
      kind: 'build-metadata',
      mediaType: 'application/json',
    };
  }
  return null;
}

function classifyArtifact(file, matrix) {
  const name = path.basename(file);
  for (const definition of matrix.artifacts) {
    if (new RegExp(definition.filePattern).test(name)) return definition;
  }
  return null;
}

function writeChecksums(rootDirectory, checksumFile) {
  const entries = walkFiles(rootDirectory)
    .filter(file => path.resolve(file) !== path.resolve(checksumFile))
    .map(file => ({
      file: safeRelative(rootDirectory, file),
      sha256: sha256File(file),
    }))
    .sort((left, right) => left.file.localeCompare(right.file));
  fs.writeFileSync(
    checksumFile,
    `${entries.map(entry => `${entry.sha256}  ${entry.file}`).join('\n')}\n`,
  );
  return entries;
}

function generateReleaseManifest(
  rootDirectory,
  inputDirectory,
  outputDirectory,
  environment = process.env,
) {
  const matrix = readJson(
    path.join(rootDirectory, 'release/artifact-matrix.json'),
  );
  const packageMetadata = readJson(path.join(rootDirectory, 'package.json'));
  const sourceSha = getSourceSha(rootDirectory, environment);
  const buildRunId = /^[0-9]+$/.test(environment.GITHUB_RUN_ID || '')
    ? environment.GITHUB_RUN_ID
    : 'local';
  fs.mkdirSync(outputDirectory, { recursive: true });

  const artifacts = [];
  const sboms = [];
  const matchedIds = new Set();
  for (const file of walkFiles(inputDirectory)) {
    const name = path.basename(file);
    const relative = safeRelative(outputDirectory, file);
    const hash = sha256File(file);
    const size = fs.statSync(file).size;
    const sbomDefinition = matrix.sboms.find(entry => entry.file === name);
    if (sbomDefinition) {
      const bom = readJson(file);
      if (bom.bomFormat !== 'CycloneDX' || bom.specVersion !== '1.6') {
        throw new Error(`SBOM is not CycloneDX 1.6: ${relative}`);
      }
      sboms.push({
        component: sbomDefinition.component,
        format: 'CycloneDX',
        specVersion: '1.6',
        file: relative,
        sha256: hash,
        size,
      });
      continue;
    }

    const definition = classifyArtifact(file, matrix);
    if (definition) {
      matchedIds.add(definition.id);
      artifacts.push({
        id: definition.id,
        component: definition.component,
        kind: definition.kind,
        file: relative,
        sha256: hash,
        size,
        mediaType: definition.mediaType,
        environment: definition.environment,
        signing: definition.signing,
        productionReady: definition.productionReady,
      });
      continue;
    }

    const evidence = foundationEvidence(file);
    if (evidence) {
      artifacts.push({
        ...evidence,
        component: 'foundation',
        file: relative,
        sha256: hash,
        size,
        environment: 'foundation',
        signing: 'not-applicable',
        productionReady: false,
      });
      continue;
    }
    throw new Error(`Unrecognized file in artifact input: ${relative}`);
  }

  for (const definition of matrix.artifacts.filter(
    entry => entry.requiredInFoundationRun,
  )) {
    if (!matchedIds.has(definition.id)) {
      throw new Error(
        `Required foundation artifact is missing: ${definition.id}`,
      );
    }
  }
  for (const definition of matrix.sboms) {
    if (!sboms.some(entry => entry.component === definition.component)) {
      throw new Error(
        `Required foundation SBOM is missing: ${definition.component}`,
      );
    }
  }

  const manifest = {
    schemaVersion: 2,
    release: {
      version: packageMetadata.version,
      releaseId: `airmax-foundation-${packageMetadata.version}-${sourceSha.slice(0, 12)}-${buildRunId}`,
      tag: null,
      channel: 'foundation',
      lifecycleState: 'foundation',
      sourceSha,
      sourceRef: environment.GITHUB_REF || 'refs/heads/local',
      repository: environment.GITHUB_REPOSITORY || 'local/airmax',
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
    promotion: {
      state: 'not-promoted',
      records: [],
    },
    rollback: {
      state: 'not-assessed',
      predecessorReleaseId: null,
      decisionRecordRef: null,
      applicationCompatibility: 'not-assessed',
      databaseCompatibility: 'not-assessed',
      mobileStrategy: 'not-assessed',
    },
    build: {
      provider:
        environment.GITHUB_ACTIONS === 'true' ? 'github-actions' : 'local',
      workflow: environment.GITHUB_WORKFLOW || 'local-artifact-foundation',
      runId: environment.GITHUB_RUN_ID || null,
      runNumber: environment.GITHUB_RUN_NUMBER || null,
      runAttempt: environment.GITHUB_RUN_ATTEMPT || null,
      createdAt: getBuildTimestamp(environment),
    },
    artifacts: artifacts.sort((left, right) =>
      left.file.localeCompare(right.file),
    ),
    sboms: sboms.sort((left, right) =>
      left.component.localeCompare(right.component),
    ),
    constraints: {
      externalPublished: false,
      productionSigningUsed: false,
      deployable: false,
    },
  };
  assertSanitizedJson(manifest);

  const manifestFile = path.join(outputDirectory, 'release-manifest.json');
  const checksumFile = path.join(outputDirectory, 'SHA256SUMS');
  if (fs.existsSync(checksumFile)) fs.unlinkSync(checksumFile);
  writeJson(manifestFile, manifest);
  writeChecksums(outputDirectory, checksumFile);
  return { checksumFile, manifest, manifestFile };
}

function run() {
  const rootDirectory = path.resolve(__dirname, '../..');
  const arguments_ = parseArguments(process.argv.slice(2));
  if (!arguments_.input || !arguments_.output) {
    throw new Error('--input and --output are required.');
  }
  const input = path.resolve(rootDirectory, arguments_.input);
  const output = path.resolve(rootDirectory, arguments_.output);
  generateReleaseManifest(rootDirectory, input, output);
  console.log(
    `Generated sanitized release manifest and SHA256SUMS in ${output}.`,
  );
}

if (require.main === module) run();

module.exports = {
  classifyArtifact,
  generateReleaseManifest,
  writeChecksums,
};
