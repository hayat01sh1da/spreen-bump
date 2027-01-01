import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Entry } from '../src/package/entry.ts';
import { Lockfile } from '../src/package/lockfile.ts';

function lock(...ids: string[]): Lockfile {
  return new Lockfile({ lockfile: `packages:\n${ids.map((id) => `  '${id}':\n`).join('')}`, manifest: '' });
}

function changes(before: Lockfile, after: Lockfile): string[] {
  return Entry.between({ before, after })
    .map(({ label, old, new: version, what }) => `${label} ${old}>${version} ${what}`);
}

test('the first number that differs gives the level', () => {
  const [before, after] = [
    lock('a@1.0.0', 'b@1.0.0', 'c@1.0.0', 'd@1.0.0'), lock('a@2.0.0', 'b@1.1.0', 'c@1.0.1', 'e@1.0.0'),
  ];

  assert.deepEqual(changes(before, after), [
    'a 1.0.0>2.0.0 Major-level update', 'b 1.0.0>1.1.0 Minor-level update', 'c 1.0.0>1.0.1 Patch-level update',
    'd 1.0.0> Removed', 'e >1.0.0 Newly added',
  ]);
});

test('versions next to each other are compared one by one', () => {
  assert.deepEqual(changes(lock('a@1.0.0', 'a@2.0.0'), lock('a@1.0.1', 'a@2.0.0')), [
    'a 1.0.0>1.0.1 Patch-level update',
  ]);
});

test('a scope that moves in lockstep shares one entry', () => {
  const names = ['@esbuild/linux-arm64', '@esbuild/linux-x64', '@esbuild/linux-arm'];

  assert.deepEqual(
    changes(lock(...names.map((name) => `${name}@1.0.0`)), lock(...names.map((name) => `${name}@1.1.0`))),
    ['@esbuild/linux-* 1.0.0>1.1.0 Minor-level update'],
  );
});
