import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Lockfile } from '../src/package/lockfile.ts';

const LOCKFILE = `---
lockfileVersion: '9.0'

importers:

  .:
    packageManagerDependencies:
      pnpm:
        specifier: 12.0.0
        version: 12.0.0

packages:

  pnpm@12.0.0:
    resolution: {integrity: sha512-a}

---
lockfileVersion: '9.0'

importers:

  .:
    devDependencies:
      '@babel/core':
        specifier: ^7.0.0
        version: 7.1.0(react@19.0.0)

packages:

  '@babel/core@7.1.0':
    resolution: {integrity: sha512-b}

  react-is@18.3.1:
    resolution: {integrity: sha512-c}

  react-is@19.0.0:
    resolution: {integrity: sha512-d}

snapshots:

  '@babel/core@7.1.0(react@19.0.0)':
    dependencies:
      react-is: 19.0.0(react@19.0.0)
      react-is-18: react-is@18.3.1
    optionalDependencies:
      '@babel/core': 7.1.0

  react-is@18.3.1: {}

  react-is@19.0.0: {}
`;

test('the parts of a lockfile', () => {
  const lockfile = new Lockfile({ lockfile: LOCKFILE.replaceAll('\n', '\r\n'), manifest: JSON.stringify({
    packageManager: 'pnpm@12.0.0+sha512.a', devDependencies: { '@babel/core': '^7.0.0' },
  }) });

  assert.deepEqual([...lockfile.versions], [['@babel/core', ['7.1.0']], ['react-is', ['18.3.1', '19.0.0']]]);
  assert.deepEqual([...lockfile.requirements], [['@babel/core', '^7.0.0']]);
  assert.deepEqual([...lockfile.requirers], [['react-is', ['@babel/core']]]);
  assert.deepEqual([lockfile.manager, lockfile.declared], ['12.0.0', ['@babel/core']]);
});

test('missing files are empty', () => {
  const { versions, manager, declared } = new Lockfile({ lockfile: '', manifest: '' });

  assert.deepEqual([versions.size, manager, declared], [0, '', []]);
});
