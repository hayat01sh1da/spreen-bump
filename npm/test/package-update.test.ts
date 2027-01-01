import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';
import { PackageUpdate, Registry, renderPackageReport, SpreenBumpError } from '../src/index.ts';
import { FakeClient, StringOutput, Workspace } from './helper.ts';

const MANIFEST = `{
  "dependencies": {
    "express": "^5.1.0"
  },
  "devDependencies": {
    "typescript": "~5.9.0"
  },
  "packageManager": "pnpm@12.0.0+sha512.a"
}
`;

const LOCK = `lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      express:
        specifier: ^5.1.0
        version: 5.1.0
    devDependencies:
      typescript:
        specifier: ~5.9.0
        version: 5.9.2

packages:

  debug@4.4.0:
    resolution: {integrity: sha512-a}

  express@5.1.0:
    resolution: {integrity: sha512-b}

  ms@2.1.2:
    resolution: {integrity: sha512-c}

  typescript@5.9.2:
    resolution: {integrity: sha512-d}

snapshots:

  debug@4.4.0:
    dependencies:
      ms: 2.1.2

  express@5.1.0:
    dependencies:
      debug: 4.4.0

  ms@2.1.2: {}

  typescript@5.9.2: {}
`;

const README = '## 1. Environment\n\n- TypeScript 5.9.2\n- pnpm 12.0.0  \n- Docker 28.x\n\n## 2. Notes\n\n' +
  '- typescript 5.9.2\n';

const VERSIONS = ['5.1.0', '5.1.1', '5.2.0-beta.1', '5.2.0', '5.3.0'];
const RESPONSES = {
  'https://registry.npmjs.org/express/latest': {
    description: 'Fast, minimalist web framework. Loved by many.',
    repository: { url: 'git+https://github.com/expressjs/express.git' },
  },
  'https://registry.npmjs.org/express': { versions: Object.fromEntries(VERSIONS.map((version) => [version, {}])) },
  'https://api.github.com/repos/expressjs/express/releases?per_page=100': [{
    tag_name: 'v5.2.0', html_url: 'https://r.test/5.2.0', published_at: '2026-02-01T00:00:00Z', draft: false,
    body: '* Add typed params by @dougwilson in https://github.com/expressjs/express/pull/1\n',
  }],
};

const workspace = new Workspace();

beforeEach(() => {
  workspace.commit({
    'app/package.json': MANIFEST, 'app/pnpm-lock.yaml': LOCK, 'app/README.md': README, 'other/README.md': README,
  });
});

function createUpdate(directory = 'app'): PackageUpdate {
  return new PackageUpdate({ repository: workspace.repository, directory, io: new StringOutput() });
}

function report(client = new FakeClient()): Promise<string> {
  return renderPackageReport({ update: createUpdate(), registry: new Registry(client), label: 'npm' });
}

/** Puts a stand-in for `pnpm` on PATH that logs its arguments and installs the given files. */
function withFakePnpm(files: { lock: string; manifest?: string; status?: number }, run: () => void): string[] {
  const bin = mkdtempSync(join(tmpdir(), 'spreen-bump-bin-'));
  const { PATH } = process.env;
  try {
    writeFileSync(join(bin, 'lock'), files.lock);
    writeFileSync(join(bin, 'manifest'), files.manifest ?? MANIFEST);
    writeFileSync(join(bin, 'pnpm'), `#!/bin/sh\necho "pnpm $*" >> '${bin}/log'\ncp '${bin}/lock' pnpm-lock.yaml\n` +
      `cp '${bin}/manifest' package.json\nexit ${files.status ?? 0}\n`);
    chmodSync(join(bin, 'pnpm'), 0o755);
    process.env.PATH = `${bin}:${PATH}`;
    run();
    return readFileSync(join(bin, 'log'), 'utf8').trim().split('\n');
  } finally {
    process.env.PATH = PATH;
    rmSync(bin, { recursive: true, force: true });
  }
}

test('a run updates the packages and the documents', () => {
  const update = createUpdate();
  const log = withFakePnpm({
    lock: LOCK.replaceAll('5.9.2', '5.9.3'), manifest: MANIFEST.replace('12.0.0', '12.1.0'),
  }, () => { update.run(); });

  assert.deepEqual(log, ['pnpm self-update', 'pnpm update']);
  assert.ok(update.isChanged);
  assert.deepEqual(update.mirrored, ['app/README.md']);
  assert.equal(workspace.read('app/README.md'), README.replace('5.9.2', '5.9.3').replace('12.0.0', '12.1.0'));
  assert.equal(workspace.read('other/README.md'), README);
});

test('a run can skip the toolchain', () => {
  const update = createUpdate();

  assert.deepEqual(withFakePnpm({ lock: LOCK }, () => { update.run({ skipToolchain: true }); }), ['pnpm update']);
  assert.ok(!update.isChanged);
});

test('a failure restores the files', () => {
  withFakePnpm({ lock: '', manifest: '{}', status: 1 }, () => {
    assert.throws(() => { createUpdate().run({ skipToolchain: true }); }, { message: '`pnpm update` failed' });
  });

  assert.equal(workspace.read('app/package.json'), MANIFEST);
  assert.equal(workspace.read('app/pnpm-lock.yaml'), LOCK);
});

test('the directory has to hold a lockfile inside of the repository', () => {
  for (const directory of ['..', 'app/../..', '/tmp', 'other']) {
    assert.throws(() => createUpdate(directory), SpreenBumpError, directory);
  }
});

test('the report explains every change', async () => {
  workspace.write({
    'app/pnpm-lock.yaml': LOCK.replaceAll('5.1.0', '5.2.0').replaceAll('2.1.2', '2.1.3')
      .replaceAll('debug@4.4.0', 'debug@5.0.0').replace('~5.9.0', '~5.9.2'),
    'app/package.json': MANIFEST.replace('12.0.0', '12.0.1'),
  });
  const body = await report(new FakeClient(RESPONSES));

  for (const part of [
    '|[`ms`](https://www.npmjs.com/package/ms) |`2.1.2` |`2.1.3` |' +
      '**Patch-level update.** Transitive dependency, required by `debug`.',
    '**Minor-level update.** Direct dependency declared in `package.json`.<br />Fast, minimalist web framework.' +
      '<br />**Includes 2 releases:** `5.1.1`, `5.2.0` (2026-02-01).<br />**What\'s new:**<br />• Add typed params',
    '[Compare `v5.1.0...v5.2.0`](https://github.com/expressjs/express/compare/v5.1.0...v5.2.0)',
    '|`~5.9.0` |`~5.9.2` |**Version requirement update.**',
    '|[`pnpm`](https://www.npmjs.com/package/pnpm) |`12.0.0` |`12.0.1` |**Patch-level update.** Package manager.',
    '  n1 --> n3\n  n2 --> n1\n',
    'x-axis ["Major", "Minor", "Patch", "Requirement"]',
    '<summary><code>express</code> 5.1.0 → 5.2.0</summary>',
    '5 package changes in `app/pnpm-lock.yaml`.  ',
  ]) assert.ok(body.includes(part), `${part} is missing in:\n${body}`);
});

test('the report without changes', async () => {
  const body = await report();

  assert.ok(body.includes('No dependency changes detected'));
  assert.ok(!body.includes('mermaid'));
});
