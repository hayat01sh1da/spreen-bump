import { escapeRegExp } from '../text.ts';

/**
 * A full version, so that a deliberate range such as `- pnpm 12.x` matches
 * nothing and stays as it is.
 */
const VERSION = '\\d+(?:\\.\\d+)*(?:-[\\w.]+)?';

/**
 * Rewrites the `- <label> X.Y.Z` bullets and the `<label> X.Y.Z` inside a
 * package.json description. Line endings and trailing spaces survive.
 */
export function mirrorManager({ content, label, version }: {
  content: string; label: string; version: string;
}): string {
  const name = escapeRegExp(label);
  const bullet = new RegExp(`^([ \\t]*[-*][ \\t]+${name}[ \\t]+v?)${VERSION}(?=[ \\t\\r]*$)`);
  const mention = new RegExp(`(\\b${name}[ \\t]+v?)${VERSION}(?![\\w.]*\\w)`, 'g');
  const replace = (_: string, lead: string): string => `${lead}${version}`;
  return content.split('\n').map((line) => (
    /"description"\s*:/.test(line) ? line.replace(mention, replace) : line.replace(bullet, replace)
  )).join('\n');
}

/**
 * Rewrites the package bullets of the Environment sections only, because a
 * package name is likelier than a package manager's to turn up in prose or in
 * quoted output. The package `typescript` rewrites the bullet `- TypeScript 5.9.3`.
 */
export function mirrorEnvironment({ content, versions }: {
  content: string; versions: ReadonlyMap<string, string>;
}): string {
  let inside = false;
  return content.split('\n').map((line) => {
    if (/^#+ /.test(line)) inside = /^#+ .*Environment\s*$/.test(line);
    return inside ? mirrorBullet(line, versions) : line;
  }).join('\n');
}

const BULLET = new RegExp(`^([ \\t]*[-*][ \\t]+([\\w.@/-]+)[ \\t]+v?)(${VERSION})(?=[ \\t\\r]*$)`);

function mirrorBullet(line: string, versions: ReadonlyMap<string, string>): string {
  return line.replace(BULLET, (_, lead: string, name: string, version: string) => (
    `${lead}${versions.get(name.toLowerCase()) ?? version}`
  ));
}
