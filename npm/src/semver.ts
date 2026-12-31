import { byBytes } from './text.ts';

/** Whether a version is a pre-release such as `1.0.0-rc.1`. */
export function isPrerelease(version: string): boolean {
  return withoutBuild(version).includes('-');
}

/** Orders versions from the oldest to the newest, by the rules of semver.org. */
export function compareVersions(one: string, other: string): number {
  const [[mine, myTag], [yours, yourTag]] = [split(one), split(other)];
  const difference = compareParts(mine, yours);
  if (difference !== 0 || myTag === yourTag) return difference;
  if (!myTag || !yourTag) return myTag ? -1 : 1;

  return compareParts(myTag, yourTag);
}

function withoutBuild(version: string): string {
  return version.split('+', 1)[0] ?? '';
}

function split(version: string): [release: string, tag: string] {
  const [release = '', ...tag] = withoutBuild(version).split('-');
  return [release, tag.join('-')];
}

function compareParts(one: string, other: string): number {
  const [mine, yours] = [one.split('.'), other.split('.')];
  for (let index = 0; index < Math.max(mine.length, yours.length); index += 1) {
    const difference = comparePart(mine[index], yours[index]);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Numbers come before words, and a missing part comes before both. */
function comparePart(one: string | undefined, other: string | undefined): number {
  if (one === undefined || other === undefined) return Number(one !== undefined) - Number(other !== undefined);

  const [mine, yours] = [/^\d+$/.test(one), /^\d+$/.test(other)];
  if (mine && yours) return Number(one) - Number(other);

  return mine === yours ? byBytes(one, other) : Number(yours) - Number(mine);
}
