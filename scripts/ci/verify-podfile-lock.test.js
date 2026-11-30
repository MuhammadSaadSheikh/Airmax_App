'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { unexpectedChanges } = require('./verify-podfile-lock');

const sha = character => character.repeat(40);

const diff = lines =>
  [
    'diff --git a/ios/Podfile.lock b/ios/Podfile.lock',
    '--- a/ios/Podfile.lock',
    '+++ b/ios/Podfile.lock',
    '@@ -10 +10 @@ SPEC CHECKSUMS:',
    ...lines,
  ].join('\n');

test('an unchanged lockfile passes', () => {
  assert.deepEqual(unexpectedChanges(''), []);
});

test('machine-dependent prebuilt checksums are ignored', () => {
  assert.deepEqual(
    unexpectedChanges(
      diff([
        `-  hermes-engine: ${sha('a')}`,
        `+  hermes-engine: ${sha('b')}`,
        `-  React-Core-prebuilt: ${sha('c')}`,
        `+  React-Core-prebuilt: ${sha('d')}`,
      ]),
    ),
    [],
  );
});

test('any other pod checksum, version or dependency change fails', () => {
  const changes = unexpectedChanges(
    diff([
      `-  RNScreens: ${sha('a')}`,
      `+  RNScreens: ${sha('b')}`,
      '-  - Yoga (0.0.0)',
      '+  - Yoga (0.0.1)',
      `+  hermes-engine: ${sha('e')}`,
    ]),
  );
  assert.equal(changes.length, 4);
  assert.ok(changes.every(line => !line.includes('hermes-engine')));
});

test('the exception cannot hide a version change of the prebuilt pods', () => {
  assert.equal(
    unexpectedChanges(
      diff(['-  - hermes-engine (0.86.1)', '+  - hermes-engine (0.86.2)']),
    ).length,
    2,
  );
});
