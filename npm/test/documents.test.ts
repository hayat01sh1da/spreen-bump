import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mirrorEnvironment, mirrorManager } from '../src/package/documents.ts';

test('the version of the package manager is mirrored', () => {
  assert.equal(
    mirrorManager({
      content: '- pnpm 12.0.0  \r\n* pnpm v12.0.0-rc.1\n- pnpm 12.x\npnpm 12.0.0 is used\n',
      label: 'pnpm',
      version: '12.1.0',
    }),
    '- pnpm 12.1.0  \r\n* pnpm v12.1.0\n- pnpm 12.x\npnpm 12.0.0 is used\n',
  );
  assert.equal(
    mirrorManager({
      content: '"description": "* pnpm 12.0.0 * pnpm 12.0.x",\n"packageManager": "pnpm@12.0.0"',
      label: 'pnpm',
      version: '12.1.0',
    }),
    '"description": "* pnpm 12.1.0 * pnpm 12.0.x",\n"packageManager": "pnpm@12.0.0"',
  );
});

test('packages are only mirrored inside the Environment section', () => {
  const versions = new Map([['typescript', '6.0.3'], ['@types/node', '26.0.0']]);

  assert.equal(
    mirrorEnvironment({ content: '## 1. Environment\n\n- TypeScript 5.9.3\n- @types/node 25.0.0\n- Docker 28\n\n' +
      '## 2. Notes\n\n- TypeScript 5.9.3\n', versions }),
    '## 1. Environment\n\n- TypeScript 6.0.3\n- @types/node 26.0.0\n- Docker 28\n\n## 2. Notes\n\n- TypeScript 5.9.3\n',
  );
});
