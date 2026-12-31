import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersions, isPrerelease } from '../src/semver.ts';

test('versions are ordered the way semver.org does', () => {
  const versions = [
    '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1',
    '1.0.0', '1.0.9', '1.0.10', '1.2.0', '10.0.0',
  ];

  assert.deepEqual([...versions].reverse().sort(compareVersions), versions);
  assert.equal(compareVersions('1.0.0+a', '1.0.0+b'), 0);
});

test('pre-releases are recognised', () => {
  assert.ok(isPrerelease('1.0.0-rc.1'));
  assert.ok(!isPrerelease('1.0.0+build-1'));
});
