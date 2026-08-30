const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function sha256File(file) {
  return crypto
    .createHash('sha256')
    .update(fs.readFileSync(file))
    .digest('hex');
}

function walkFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    const stat = fs.lstatSync(absolute);
    if (stat.isSymbolicLink()) {
      throw new Error(
        `Artifact input must not contain symbolic links: ${absolute}`,
      );
    }
    if (stat.isDirectory()) files.push(...walkFiles(absolute));
    else if (stat.isFile()) files.push(absolute);
  }
  return files.sort();
}

function safeRelative(root, file) {
  const relative = path.relative(root, file).split(path.sep).join('/');
  if (!relative || relative.startsWith('../') || path.isAbsolute(relative)) {
    throw new Error(`File is outside the approved artifact root: ${file}`);
  }
  if (!/^[a-zA-Z0-9._/-]+$/.test(relative)) {
    throw new Error(
      `Artifact path contains unsupported characters: ${relative}`,
    );
  }
  return relative;
}

function getSourceSha(rootDirectory, environment = process.env) {
  const configured = environment.GITHUB_SHA;
  const value = configured
    ? configured.trim().toLowerCase()
    : execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: rootDirectory,
        encoding: 'utf8',
      })
        .trim()
        .toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(value)) {
    throw new Error(
      'Source SHA must be a full 40-character lowercase Git SHA.',
    );
  }
  return value;
}

function getBuildTimestamp(environment = process.env) {
  const value = environment.AIRMAX_BUILD_TIMESTAMP || new Date().toISOString();
  const timestamp = new Date(value);
  if (!value || Number.isNaN(timestamp.valueOf())) {
    throw new Error('AIRMAX_BUILD_TIMESTAMP must be an ISO-8601 timestamp.');
  }
  return timestamp.toISOString();
}

function parseArguments(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];
    if (!key?.startsWith('--') || value === undefined) {
      throw new Error(`Invalid argument sequence near ${key || '<empty>'}.`);
    }
    values[key.slice(2)] = value;
  }
  return values;
}

function assertSanitizedJson(value, location = '$') {
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      assertSanitizedJson(entry, `${location}[${index}]`),
    );
    return;
  }
  if (!value || typeof value !== 'object') return;

  for (const [key, entry] of Object.entries(value)) {
    if (
      /(?:password|secret|token|credential|database.?url|keystore|private.?key)/i.test(
        key,
      )
    ) {
      throw new Error(
        `Sensitive metadata key is forbidden at ${location}.${key}.`,
      );
    }
    assertSanitizedJson(entry, `${location}.${key}`);
  }
}

function deterministicUuid(value) {
  const hash = crypto.createHash('sha256').update(value).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

module.exports = {
  assertSanitizedJson,
  deterministicUuid,
  getBuildTimestamp,
  getSourceSha,
  parseArguments,
  readJson,
  safeRelative,
  sha256File,
  walkFiles,
  writeJson,
};
