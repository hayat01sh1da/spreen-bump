import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { CLI, VERSION } from '../src/index.ts';
import { BUILDS_URL } from '../src/runtime/update.ts';
import { FakeClient, StringOutput, Workspace } from './helper.ts';

const MANIFEST = '{"dependencies":{"ms":"^2.1.0"}}\n';
const LOCK = 'packages:\n\n  ms@2.1.2:\n    resolution: {integrity: sha512-a}\n';

const workspace = new Workspace();

async function start(...argv: string[]): Promise<[status: number, out: string, err: string]> {
  const [stdout, stderr] = [new StringOutput(), new StringOutput()];
  const client = new FakeClient({ [BUILDS_URL]: [{ version: 'v26.1.0' }] });
  const status = await CLI.start({ argv, client, stdout, stderr });
  return [status, stdout.text, stderr.text];
}

test('the version and the help', async () => {
  assert.deepEqual(await start('--version'), [0, `${VERSION}\n`, '']);
  assert.match((await start('--help'))[1], /^Usage: bump-node \(runtime \| packages\) \[options\]/);
});

test('a command is required', async () => {
  assert.deepEqual(await start(), [1, '', 'Specify a command: runtime or packages\n']);
  assert.deepEqual(await start('gems'), [1, '', 'Specify a command: runtime or packages\n']);
  assert.deepEqual(await start('runtime', 'extra'), [1, '', 'Unexpected arguments: extra\n']);
  assert.deepEqual(await start('--nope'), [1, '', 'invalid option: --nope\n']);
});

test('errors are one line', async () => {
  assert.deepEqual(await start('packages'), [1, '', 'package.json was not found\n']);
});

test('a runtime bump writes the body and the outputs', async () => {
  workspace.commit({ '.node-version': 'v26.0.0\n' });
  process.env.GITHUB_OUTPUT = join(workspace.root, 'outputs');

  assert.deepEqual(await start('runtime', '--body', 'body.md', '--label', 'npm'), [
    0, 'Bumped Node.js v26.0.0 -> v26.1.0 in:\n  .node-version\n', '',
  ]);
  assert.equal(workspace.read('outputs'), 'changed=true\nold=v26.0.0\nnew=v26.1.0\n');
  assert.ok(workspace.read('body.md').includes('by the Daily Runtime Update - npm workflow.'));
});

test('a report of the packages changes nothing', async () => {
  workspace.commit({ 'package.json': MANIFEST, 'pnpm-lock.yaml': LOCK });
  workspace.write({ 'pnpm-lock.yaml': LOCK.replace('2.1.2', '2.1.3') });
  process.env.GITHUB_OUTPUT = join(workspace.root, 'outputs');

  assert.deepEqual(await start('packages', '--report-only', '--body', 'body.md'), [0, 'Updated pnpm-lock.yaml.\n', '']);
  assert.equal(workspace.read('outputs'), 'changed=true\n');
  assert.ok(workspace.read('body.md').includes('|`2.1.2` |`2.1.3` |'));
});
