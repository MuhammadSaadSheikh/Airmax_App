#!/usr/bin/env node
'use strict';

// Fails CI when `pod install` changed ios/Podfile.lock, i.e. the committed
// lockfile is stale. React Native's prebuilt-binary pods are the exception:
// their podspecs embed the machine's download cache path (for example
// /Users/runner/Library/Caches/ReactNative), so their checksums differ on
// every machine and can never match a lockfile written elsewhere. This is why
// CI cannot use `pod install --deployment`.

const { execFileSync } = require('node:child_process');

const LOCKFILE = 'ios/Podfile.lock';
const MACHINE_DEPENDENT_PODS = ['hermes-engine', 'React-Core-prebuilt'];

function unexpectedChanges(diff) {
  const allowed = new RegExp(
    `^[+-]  (?:${MACHINE_DEPENDENT_PODS.join('|')}): [0-9a-f]{40}$`,
  );
  return diff
    .split('\n')
    .filter(line => /^[+-]/.test(line) && !/^(?:\+\+\+|---) /.test(line))
    .filter(line => !allowed.test(line));
}

function main() {
  const diff = execFileSync(
    'git',
    ['diff', '--unified=0', '--no-color', '--', LOCKFILE],
    { encoding: 'utf8' },
  );
  const changes = unexpectedChanges(diff);
  if (changes.length) {
    console.error(
      `${LOCKFILE} is out of date: run \`bundle exec pod install\` with the project's Ruby and commit it.`,
    );
    console.error(changes.join('\n'));
    process.exit(1);
  }
  console.log(`${LOCKFILE} matches the committed lockfile.`);
}

if (require.main === module) main();

module.exports = { unexpectedChanges, MACHINE_DEPENDENT_PODS };
