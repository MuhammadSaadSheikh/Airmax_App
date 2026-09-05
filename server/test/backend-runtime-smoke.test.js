require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MODULE_METADATA } = require('@nestjs/common/constants');
const { AppModule } = require('../dist/app.module.js');

test('application root loads every Phase 4.2 smoke-test module', () => {
  const imports = Reflect.getMetadata(MODULE_METADATA.IMPORTS, AppModule) ?? [];
  const moduleNames = new Set(imports.map(module => module.name));

  for (const expected of [
    'AuthModule',
    'CustomersModule',
    'PackagesModule',
    'InvoicesModule',
    'PaymentsModule',
    'ComplaintsModule',
    'TechniciansModule',
  ]) {
    assert.equal(moduleNames.has(expected), true, `${expected} is not loaded`);
  }
});
