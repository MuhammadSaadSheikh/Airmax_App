const fs = require('node:fs');
const path = require('node:path');

const {
  deterministicUuid,
  getBuildTimestamp,
  getSourceSha,
  parseArguments,
  readJson,
  writeJson,
} = require('./artifact-utils');

function npmNameFromPath(packagePath, entry) {
  if (entry.name) return entry.name;
  const marker = 'node_modules/';
  const index = packagePath.lastIndexOf(marker);
  return index >= 0 ? packagePath.slice(index + marker.length) : packagePath;
}

function npmPurl(name, version) {
  const encoded = name.startsWith('@')
    ? `%40${name.slice(1).split('/').map(encodeURIComponent).join('/')}`
    : encodeURIComponent(name);
  return `pkg:npm/${encoded}@${encodeURIComponent(version)}`;
}

function integrityHashes(integrity) {
  if (typeof integrity !== 'string') return undefined;
  const hashes = [];
  for (const value of integrity.split(/\s+/)) {
    const match = /^(sha256|sha384|sha512)-(.+)$/.exec(value);
    if (!match) continue;
    try {
      hashes.push({
        alg: match[1].toUpperCase().replace('SHA', 'SHA-'),
        content: Buffer.from(match[2], 'base64').toString('hex'),
      });
    } catch {
      // Ignore malformed optional integrity metadata; npm ci remains authoritative.
    }
  }
  return hashes.length > 0 ? hashes : undefined;
}

function npmComponents(lockfile) {
  const lock = readJson(lockfile);
  const components = [];
  for (const [packagePath, entry] of Object.entries(lock.packages || {})) {
    if (!packagePath || !entry.version || entry.link) continue;
    const fullName = npmNameFromPath(packagePath, entry);
    if (!fullName) continue;
    const scoped = /^@([^/]+)\/(.+)$/.exec(fullName);
    const purl = npmPurl(fullName, entry.version);
    const component = {
      type: 'library',
      'bom-ref': purl,
      name: scoped ? scoped[2] : fullName,
      version: entry.version,
      purl,
      properties: [
        { name: 'airmax:ecosystem', value: 'npm' },
        { name: 'airmax:source', value: path.basename(lockfile) },
      ],
    };
    if (scoped) component.group = scoped[1];
    const hashes = integrityHashes(entry.integrity);
    if (hashes) component.hashes = hashes;
    if (typeof entry.license === 'string') {
      component.licenses = [{ license: { name: entry.license } }];
    }
    components.push(component);
  }
  return components;
}

function podComponents(lockfile) {
  const content = fs.readFileSync(lockfile, 'utf8');
  const podsSection = content.split('\nDEPENDENCIES:')[0];
  const components = [];
  for (const line of podsSection.split('\n')) {
    const match = /^  - ([^ (:/]+)(?:\/[^ (]+)? \(([^)]+)\)/.exec(line);
    if (!match || /[<>=~]/.test(match[2])) continue;
    const name = match[1];
    const version = match[2];
    const purl = `pkg:cocoapods/${encodeURIComponent(name)}@${encodeURIComponent(version)}`;
    components.push({
      type: 'library',
      'bom-ref': purl,
      name,
      version,
      purl,
      properties: [{ name: 'airmax:ecosystem', value: 'cocoapods' }],
    });
  }
  return components;
}

function gemComponents(lockfile) {
  const content = fs.readFileSync(lockfile, 'utf8');
  const section = content.match(/\n  specs:\n([\s\S]*?)\nPLATFORMS\n/);
  if (!section) return [];
  const components = [];
  for (const line of section[1].split('\n')) {
    const match = /^    ([a-zA-Z0-9_.-]+) \(([^), ]+)/.exec(line);
    if (!match) continue;
    const [, name, version] = match;
    const purl = `pkg:gem/${encodeURIComponent(name)}@${encodeURIComponent(version)}`;
    components.push({
      type: 'library',
      'bom-ref': purl,
      name,
      version,
      purl,
      properties: [{ name: 'airmax:ecosystem', value: 'rubygems' }],
    });
  }
  return components;
}

function androidToolchainComponents(rootDirectory) {
  const wrapper = fs.readFileSync(
    path.join(
      rootDirectory,
      'android/gradle/wrapper/gradle-wrapper.properties',
    ),
    'utf8',
  );
  const build = fs.readFileSync(
    path.join(rootDirectory, 'android/build.gradle'),
    'utf8',
  );
  const components = [];
  const gradle = /gradle-([0-9.]+)-bin\.zip/.exec(wrapper)?.[1];
  if (gradle) {
    components.push({
      type: 'framework',
      'bom-ref': `pkg:generic/gradle@${gradle}`,
      name: 'gradle',
      version: gradle,
      purl: `pkg:generic/gradle@${gradle}`,
    });
  }
  for (const [name, pattern] of [
    ['android-build-tools', /buildToolsVersion\s*=\s*"([^"]+)"/],
    ['android-ndk', /ndkVersion\s*=\s*"([^"]+)"/],
    ['kotlin', /kotlinVersion\s*=\s*"([^"]+)"/],
  ]) {
    const version = pattern.exec(build)?.[1];
    if (!version) continue;
    components.push({
      type: 'framework',
      'bom-ref': `pkg:generic/${name}@${version}`,
      name,
      version,
      purl: `pkg:generic/${name}@${version}`,
    });
  }
  return components;
}

function deduplicateComponents(components) {
  const unique = new Map();
  for (const component of components) {
    if (!unique.has(component['bom-ref']))
      unique.set(component['bom-ref'], component);
  }
  return [...unique.values()].sort((left, right) =>
    left['bom-ref'].localeCompare(right['bom-ref']),
  );
}

function createBom({
  component,
  application,
  components,
  sourceSha,
  timestamp,
  coverage,
}) {
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    serialNumber: `urn:uuid:${deterministicUuid(`${sourceSha}:${component}`)}`,
    version: 1,
    metadata: {
      timestamp,
      component: {
        type: 'application',
        'bom-ref': `pkg:generic/${application.name}@${application.version}?component=${component}`,
        name: `${application.name}-${component}`,
        version: application.version,
        properties: [
          { name: 'airmax:source-sha', value: sourceSha },
          { name: 'airmax:dependency-coverage', value: coverage },
        ],
      },
      tools: {
        components: [
          {
            type: 'application',
            name: 'airmax-artifact-foundation',
            version: '1',
          },
        ],
      },
    },
    components: deduplicateComponents(components),
  };
}

function generateSboms(
  rootDirectory,
  outputDirectory,
  environment = process.env,
) {
  const sourceSha = getSourceSha(rootDirectory, environment);
  const timestamp = getBuildTimestamp(environment);
  const application = readJson(path.join(rootDirectory, 'package.json'));
  const mobileNpm = npmComponents(
    path.join(rootDirectory, 'package-lock.json'),
  );
  const definitions = [
    {
      component: 'backend',
      components: npmComponents(
        path.join(rootDirectory, 'server/package-lock.json'),
      ),
      coverage: 'npm-lockfile-v3',
    },
    {
      component: 'admin',
      components: npmComponents(
        path.join(rootDirectory, 'admin/package-lock.json'),
      ),
      coverage: 'npm-lockfile-v3',
    },
    {
      component: 'android',
      components: [...mobileNpm, ...androidToolchainComponents(rootDirectory)],
      coverage:
        'npm-lockfile-v3-and-pinned-android-toolchain; resolved Gradle graph pending',
    },
    {
      component: 'ios',
      components: [
        ...mobileNpm,
        ...podComponents(path.join(rootDirectory, 'ios/Podfile.lock')),
        ...gemComponents(path.join(rootDirectory, 'Gemfile.lock')),
      ],
      coverage: 'npm-lockfile-v3-cocoapods-lock-and-gem-lock',
    },
  ];

  fs.mkdirSync(outputDirectory, { recursive: true });
  const files = [];
  for (const definition of definitions) {
    const file = path.join(
      outputDirectory,
      `airmax-${definition.component}.cdx.json`,
    );
    writeJson(
      file,
      createBom({ ...definition, application, sourceSha, timestamp }),
    );
    files.push(file);
  }
  return files;
}

function run() {
  const rootDirectory = path.resolve(__dirname, '../..');
  const arguments_ = parseArguments(process.argv.slice(2));
  const output = path.resolve(
    rootDirectory,
    arguments_.output || 'build/artifacts/sbom',
  );
  const files = generateSboms(rootDirectory, output);
  console.log(`Generated ${files.length} CycloneDX SBOMs in ${output}.`);
}

if (require.main === module) run();

module.exports = {
  createBom,
  generateSboms,
  gemComponents,
  npmComponents,
  podComponents,
};
