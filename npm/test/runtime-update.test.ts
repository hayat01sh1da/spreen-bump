import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderRuntimeReport, RuntimeUpdate, SpreenBumpError } from '../src/index.ts';
import { BUILDS_URL, TAGS_URL } from '../src/runtime/update.ts';
import { FakeClient, Workspace } from './helper.ts';

const BUILDS = {
  [BUILDS_URL]: [
    { version: 'v26.1.0', date: '2026-05-01', npm: '12.1.0', v8: '14.6', security: false, lts: false },
    { version: 'v27.0.0-rc.1' },
    { version: 'v24.9.0', date: '2026-04-01' },
    { version: 'v24.2.0', date: '2026-03-01', npm: '12.0.0', v8: '14.6', security: true, lts: 'Krypton' },
    { version: 'v24.1.0', date: '2026-02-01', npm: '11.9.0', v8: '14.5' },
  ],
};

const NOTES = `## 2026-03-01, Version 24.2.0 'Krypton' (LTS), @octocat

### Notable Changes

* CVE-2026-1 is fixed

### Commits

* \\[[\`0a1b2c3d4e\`](https://x.test/1)] - **doc**: fix a typo (Someone) [#1](https://x.test/1)
* \\[[\`1a1b2c3d4e\`](https://x.test/2)] - **http**: keep the socket open (Someone) [#2](https://x.test/2)
* \\[[\`2a1b2c3d4e\`](https://x.test/3)] - **(SEMVER-MINOR)** **fs,lib**: add a glob cache (A B) [#3](https://x.test/3)
`;

const workspace = new Workspace();

async function bump(responses: Record<string, unknown> = BUILDS): Promise<RuntimeUpdate> {
  const update = new RuntimeUpdate({ repository: workspace.repository, client: new FakeClient(responses) });
  await update.run();
  return update;
}

test('every copy moves to the newest stable release', async () => {
  workspace.commit({
    '.node-version': 'v24.1.0\n', 'app/.nvmrc': '24.1.0\n',
    'app/README.md': '- Node.js v24.1.0\r\n- @types/node 24.1.0\n- Other 24.1.0\n',
    'app/package.json': '{\n  "description": "* Node.js v24.1.0",\n  "engines": {\n    "node": "24.1.0"\n  }\n}\n',
    'app/pnpm-lock.yaml': 'node 24.1.0\n', 'action.yml': 'node-version: "24.1.0"\n',
    'CHANGELOG.md': 'Node.js 24.1.0\n', '.github/workflows/ci.yml': 'node-version: 24.1.0\n',
  });
  const update = await bump();

  assert.equal(update.new, '26.1.0');
  assert.deepEqual(update.releases, ['24.2.0', '24.9.0', '26.1.0']);
  assert.equal(workspace.read('.node-version'), 'v26.1.0\n');
  assert.equal(workspace.read('app/README.md'), '- Node.js v26.1.0\r\n- @types/node 24.1.0\n- Other 24.1.0\n');
  assert.match(workspace.read('app/package.json'), /Node\.js v26\.1\.0[^]*"node": "26\.1\.0"/);
  assert.equal(workspace.read('action.yml'), 'node-version: "26.1.0"\n');
  assert.deepEqual([...update.changes.keys()].sort(), [
    '.node-version', 'action.yml', 'app/.nvmrc', 'app/README.md', 'app/package.json',
  ]);
});

test('table columns stay aligned', async () => {
  workspace.commit({
    '.node-version': '24.1.0\n', 'SECURITY.md': '| Node.js 24.1.0 (x)   | a |\n| Node.js             | b |\n',
  });
  await bump({ [BUILDS_URL]: [{ version: 'v24.1.10' }] });

  assert.equal(workspace.read('SECURITY.md'), '| Node.js 24.1.10 (x)  | a |\n| Node.js             | b |\n');
});

test('the bump waits for the Docker image', async () => {
  workspace.commit({ '.node-version': '24.1.0\n', 'Dockerfile': 'FROM node:24.1.0-slim\n' });
  const update = await bump({
    ...BUILDS, [`${TAGS_URL}26.1.0`]: '{}', [`${TAGS_URL}24.9.0`]: '{}', [`${TAGS_URL}24.9.0-slim`]: '{}',
  });

  assert.equal(update.new, '24.9.0');
  assert.equal(workspace.read('Dockerfile'), 'FROM node:24.9.0-slim\n');
  assert.match(update.notices[0] ?? '', /Skipped Node\.js 26\.1\.0/);
});

test('an up-to-date pin changes nothing', async () => {
  workspace.commit({ '.node-version': 'v26.1.0\n' });

  assert.ok(!(await bump()).isChanged);
  assert.equal(workspace.read('.node-version'), 'v26.1.0\n');
});

test('failures are reported', async () => {
  await assert.rejects(bump(), /No Node\.js version is pinned/);

  workspace.commit({ '.node-version': 'lts/*\n' });
  await assert.rejects(bump(), /Unsupported Node\.js version pin: "lts\/\*"/);

  workspace.commit({ '.node-version': '24.1.0\n' });
  await assert.rejects(bump({}), SpreenBumpError);
});

test('the report explains the bump', async () => {
  workspace.commit({ '.node-version': 'v24.1.0\n', 'README.md': '## 1. Environment\n\n- Node.js v24.1.0\n' });
  const update = await bump({
    ...BUILDS, 'https://api.github.com/repos/nodejs/node/releases/tags/v24.2.0': { tag_name: 'v24.2.0', body: NOTES },
  });
  const body = await renderRuntimeReport({ update, label: 'npm' });

  for (const part of [
    'automatically by the Daily Runtime Update - npm workflow.  ',
    '|[v24.2.0](https://nodejs.org/en/blog/release/v24.2.0) |2026-03-01 |**Security release** (LTS Krypton) |3 |',
    '|npm |`11.9.0` |`12.1.0` |**Updated** |',
    '|`README.md` |`- Node.js v24.1.0` |`- Node.js v26.1.0` |**Documentation**<br />Line 3: The Environment',
    "What's new:\n\n- fs: add a glob cache\n- http: keep the socket open\n",
    'x-axis ["doc", "fs", "http"]',
    'notable changes (2026-03-01)\n\n* CVE-2026-1 is fixed\n',
    'across 2 files (1 version pin, 1 documentation file), taking in 3 releases.  ',
    'crosses from the 24 series into 26',
  ]) assert.ok(body.includes(part), `${part} is missing in:\n${body}`);
  assert.equal(body.match(/^## \d\. /gm)?.length, 4);
});

test('the report stays within the size limit of GitHub', async () => {
  const versions = Array.from({ length: 60 }, (_, index) => `24.${index + 2}.0`);
  const body = `### Notable Changes\n\n${`${'word '.repeat(20)}\n`.repeat(30)}`;
  workspace.commit({ '.node-version': 'v24.1.0\n' });
  const update = await bump({
    [BUILDS_URL]: versions.map((version) => ({ version: `v${version}` })),
    ...Object.fromEntries(versions.map((version) => (
      [`https://api.github.com/repos/nodejs/node/releases/tags/v${version}`, { body }]
    ))),
  });
  const report = await renderRuntimeReport({ update, label: 'npm' });

  assert.ok(report.length < 65_536);
  assert.match(report, /The notes of \d+ older releases are left out/);
  assert.match(report, /releases\/tag\/v24\.61\.0\)\*\* notable changes/);
});
