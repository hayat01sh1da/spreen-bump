import { basename } from 'node:path/posix';
import { plural, table } from '../markdown.ts';
import { first, tally } from '../text.ts';
import { VERSION_FILES } from './update.ts';
import type { Change, Update } from './update.ts';

const MAX_CODE = 90;

const NOUNS = {
  'Version pin': 'version pin',
  'Action runtime': 'action input',
  'Container image': 'container image',
  'Package metadata': 'package manifest',
  'Documentation': 'documentation file',
  'Other': 'other file',
};

type Category = keyof typeof NOUNS;

/**
 * The table and the diagram of the files a runtime bump rewrote, with what
 * each copy of the version controls.
 */
export class Files {
  readonly #update: Update;
  readonly #old: string;
  readonly #new: string;

  constructor(update: Update) {
    this.#update = update;
    this.#old = update.spell(update.old);
    this.#new = update.spell(update.new);
  }

  get count(): number {
    return this.#update.changes.size;
  }

  /** "2 version pins, 1 container image" */
  get breakdown(): string {
    return [...this.#categories]
      .map(([category, paths]) => plural({ count: paths.length, noun: NOUNS[category] })).join(', ');
  }

  get table(): string {
    const rows = [...this.#update.changes].map(([path, changes]) => this.#row(path, changes));
    return table({ headings: ['Files', 'Before', 'After', 'Changes & Differences'], rows });
  }

  /** The bump fanning out to every copy, grouped by what the copy controls. */
  get diagram(): string {
    let node = 0;
    const groups = [...this.#categories].flatMap(([category, paths], index) => [
      `  subgraph g${index + 1}["${category}"]`,
      ...paths.map((path) => `    f${node += 1}["${path}"]`),
      '  end',
      `  bump --> g${index + 1}`,
    ]);
    return [
      'flowchart LR', `  bump(["Node.js ${this.#old} → ${this.#new}"]):::bump`, ...groups,
      '  classDef bump fill:#ddf4ff,stroke:#0969da,color:#1f2328',
    ].map((line) => `${line}\n`).join('');
  }

  get #categories(): Map<Category, string[]> {
    return groupBy([...this.#update.changes.keys()], categoryOf);
  }

  /** Identical rewrites share one before/after pair, and every distinct role lists the lines it covers. */
  #row(path: string, changes: readonly Change[]): string[] {
    const pairs = [...tally(changes.map((change) => codePair(change).join('\n')))];
    const cells = [0, 1].map((side) => pairs.map(([pair, times]) => (
      `${pair.split('\n')[side]}${times > 1 ? ` ×${times}` : ''}`
    )).join('<br />'));
    const roles = [...groupBy(changes, (change) => this.#role(path, change.after))].map(([role, covered]) => (
      `<br />${covered.length === 1 ? 'Line' : 'Lines'} ${covered.map(({ line }) => line).join(', ')}: ${role}`
    ));
    return [`\`${path}\``, ...cells, `**${categoryOf(path)}**${roles.join('')}`];
  }

  /** What the copy of the version on this line controls. */
  #role(path: string, line: string): string {
    switch (categoryOf(path)) {
      case 'Version pin':
        return 'The pinned version: actions/setup-node installs it in CI, and nodenv, fnm or mise switch to it ' +
          'locally. Every other copy follows it.';
      case 'Action runtime':
        return 'The `node-version` input the composite action passes to actions/setup-node, so every workflow that ' +
          `uses the action runs on Node.js ${this.#new}.`;
      case 'Container image':
        return basename(path) === 'Dockerfile.production'
          ? `Base image or build argument of the production image; the next deploy runs on Node.js ${this.#new}.`
          : 'Base image or build argument of the development image; containers run Node.js ' +
            `${this.#new} once the image is rebuilt.`;
      case 'Package metadata':
        return line.includes('"node":')
          ? `\`engines.node\`: package managers now expect Node.js ${this.#new}.`
          : 'The `description` field, which documents the runtime the package is developed on.';
      case 'Documentation':
        return this.#documentRole(path, line);
      default:
        return 'A copy of the version kept equal to the pin.';
    }
  }

  #documentRole(path: string, line: string): string {
    if (basename(path) === 'SECURITY.md') {
      return `The supported-versions table now names Node.js ${this.#new}; its columns are re-padded so the table ` +
        'stays aligned.';
    }
    return /^\s*[-*]\s/.test(line)
      ? 'The Environment section that tells readers which runtime to install.'
      : 'A documented copy of the version.';
  }
}

function categoryOf(path: string): Category {
  const name = basename(path);
  if (VERSION_FILES.includes(name)) return 'Version pin';
  if (/^action\.ya?ml$/.test(name)) return 'Action runtime';
  if (name.includes('Dockerfile')) return 'Container image';
  if (name === 'package.json') return 'Package metadata';

  return name.endsWith('.md') ? 'Documentation' : 'Other';
}

function groupBy<Key, Value>(values: readonly Value[], keyOf: (value: Value) => Key): Map<Key, Value[]> {
  const groups = new Map<Key, Value[]>();
  for (const value of values) groups.set(keyOf(value), [...groups.get(keyOf(value)) ?? [], value]);
  return groups;
}

/**
 * A rewritten line before and after. A long line is shown from a little before
 * its first difference, so the version that moved is in view.
 */
function codePair(change: Change): [before: string, after: string] {
  const [was, now] = [Array.from(change.before.trim()), Array.from(change.after.trim())];
  const difference = was.findIndex((char, index) => char !== now[index]);
  const start = Math.max(was.length, now.length) > MAX_CODE ? Math.max(0, difference - 30) : 0;
  return [codeSpan(was, start), codeSpan(now, start)];
}

/** Part of a line as an inline code span that survives a table cell. */
function codeSpan(chars: readonly string[], start: number): string {
  const shown = `${start > 0 ? '…' : ''}${chars.slice(start).join('')}`;
  const fits = first({ text: shown, count: MAX_CODE }) === shown;
  const cut = fits ? shown : `${first({ text: shown, count: MAX_CODE - 3 })}…`;
  const text = cut.replaceAll('|', '\\|');
  return text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``;
}
