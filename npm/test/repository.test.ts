import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Repository, SpreenBumpError } from '../src/index.ts';
import { Workspace } from './helper.ts';

const workspace = new Workspace();

test('files are listed the way git sees them', () => {
  workspace.commit({ '.gitignore': 'dist/\n', 'b.txt': '', 'sub/ä b.txt': '' });
  workspace.write({ 'a.txt': '', 'dist/c.txt': '' });

  assert.deepEqual(workspace.repository.trackedFiles('*.txt'), ['b.txt', 'sub/ä b.txt']);
  assert.deepEqual(workspace.repository.visibleFiles('*.txt'), ['a.txt', 'b.txt', 'sub/ä b.txt']);
});

test('the committed content stays readable after a change', () => {
  workspace.commit({ 'a.txt': 'old' });
  workspace.repository.write({ path: 'a.txt', content: 'new' });

  assert.equal(workspace.repository.committed('a.txt'), 'old');
  assert.equal(workspace.repository.read('a.txt'), 'new');
  assert.equal(workspace.repository.committed('b.txt'), '');
});

test('only text is read', () => {
  workspace.write({ 'binary': 'a\0b', 'sub/a.txt': '' });

  for (const path of ['binary', 'sub', 'nowhere']) assert.equal(workspace.repository.read(path), undefined);
});

test('a failure of git is reported', () => {
  assert.throws(() => new Repository('/').trackedFiles(), SpreenBumpError);
});
