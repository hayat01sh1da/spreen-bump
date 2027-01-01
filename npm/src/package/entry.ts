import { compareVersions } from '../semver.ts';
import { byBytes } from '../text.ts';
import type { Lockfile } from './lockfile.ts';

export const MANAGER = 'pnpm';

const LEVELS = ['Major', 'Minor'];
/** From this many packages on, a scope that moves in lockstep shares one row. */
const GROUP_SIZE = 3;

export interface EntryOptions {
  names: readonly string[];
  old: string;
  new: string;
  isRequirement?: boolean;
}

/**
 * One changed package, or several of one scope that moved between the same two
 * versions, such as the platform builds `@esbuild/*`. An empty version stands
 * for its absence.
 */
export class Entry {
  readonly names: readonly string[];
  readonly old: string;
  readonly new: string;
  readonly isRequirement: boolean;

  /** Every difference between two lockfiles, sorted by name. */
  static between({ before, after }: { before: Lockfile; after: Lockfile }): Entry[] {
    const locks = [before, after];
    const names = new Set([
      MANAGER, ...locks.flatMap(({ versions, requirements }) => [...versions.keys(), ...requirements.keys()]),
    ]);
    const entries = [...names]
      .sort((one, other) => byBytes(one.toLowerCase(), other.toLowerCase()) || byBytes(one, other))
      .flatMap((name) => entriesOf(name, before, after));
    return collapse(entries, new Set(after.declared));
  }

  constructor({ names, old, new: version, isRequirement = false }: EntryOptions) {
    this.names = names;
    this.old = old;
    this.new = version;
    this.isRequirement = isRequirement;
  }

  /** The name of the package, for a group the one of its first package. */
  get name(): string {
    return this.names[0] ?? '';
  }

  /** The name, or what the names of a group have in common. */
  get label(): string {
    return this.names.length === 1 ? this.name : `${commonPrefix(this.names)}*`;
  }

  get what(): string {
    if (this.isRequirement) return 'Version requirement update';
    if (!this.old) return 'Newly added';
    if (!this.new) return 'Removed';

    return `${this.#level}-level update`;
  }

  /** The class of the entry in the diagrams. */
  get style(): string {
    if (this.isRequirement) return 'requirement';
    if (!this.old) return 'added';
    if (!this.new) return 'removed';

    return this.#level.toLowerCase();
  }

  get #level(): string {
    const [olds, news] = [this.old.split('.'), this.new.split('.')];
    return LEVELS.find((_, index) => olds[index] !== news[index]) ?? 'Patch';
  }
}

function entriesOf(name: string, before: Lockfile, after: Lockfile): Entry[] {
  const [olds, news] = [before, after].map(({ manager, versions }) => (
    name === MANAGER && manager ? [manager] : versions.get(name) ?? []
  ));
  const gone = (olds ?? []).filter((version) => !news?.includes(version)).sort(compareVersions);
  const come = (news ?? []).filter((version) => !olds?.includes(version)).sort(compareVersions);
  if (gone.length > 0 || come.length > 0) {
    return Array.from({ length: Math.max(gone.length, come.length) }, (_, index) => (
      new Entry({ names: [name], old: gone[index] ?? '', new: come[index] ?? '' })
    ));
  }
  // No version change: the lockfile may still have caught up with the range in package.json.
  const [old, now] = [before, after].map(({ requirements }) => requirements.get(name) ?? '');
  return old === now ? [] : [new Entry({ names: [name], old: old ?? '', new: now ?? '', isRequirement: true })];
}

function collapse(entries: readonly Entry[], declared: ReadonlySet<string>): Entry[] {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const scope = entry.name.startsWith('@') && !declared.has(entry.name) && !entry.isRequirement;
    const key = [scope ? entry.name.split('/')[0] : entry.name, entry.old, entry.new].join(' ');
    groups.set(key, [...groups.get(key) ?? [], entry]);
  }
  return [...groups.values()].flatMap((group) => {
    const [head] = group;
    if (!head || group.length < GROUP_SIZE) return group;

    return [new Entry({ names: group.map(({ name }) => name), old: head.old, new: head.new })];
  });
}

function commonPrefix(names: readonly string[]): string {
  const [head = ''] = names;
  const length = Array.from(head).findIndex((_, index) => names.some((name) => name[index] !== head[index]));
  return length < 0 ? head : head.slice(0, length);
}
