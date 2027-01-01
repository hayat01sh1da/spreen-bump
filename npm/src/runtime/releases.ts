import { mapping, text } from '../client.ts';
import { barChart, mermaid, plural, table } from '../markdown.ts';
import { highlights, toMarkdown } from '../release-notes.ts';
import { byBytes, linesOf, tally } from '../text.ts';
import type { Update } from './update.ts';

const MAX_HIGHLIGHTS = 8;
const MAX_BARS = 10;
const NOTES_BUDGET = 30_000;

/** The components Node.js brings along, by their names on nodejs.org. */
const COMPONENTS = { npm: 'npm', v8: 'V8', uv: 'libuv', openssl: 'OpenSSL', zlib: 'zlib' };

/** Subsystems that readers of the highlights can do without. */
const CHORES = new Set(['doc', 'test', 'build', 'tools', 'benchmark', 'meta', 'deps']);

/** What a commit line starts with: its hash, and marks for a new feature or a revert. */
const COMMIT =
  /^\* \\\[\[`[0-9a-f]+`\]\([^)]*\)\] - (\*\*\(SEMVER-(?:MINOR|MAJOR)\)\*\* )?(?:_\*\*Revert\*\*_ "?)?/;

interface Commit {
  subsystem: string;
  message: string;
  isFeature: boolean;
}

/** One Node.js release with the commits its notes list. */
interface Release {
  version: string;
  date: string;
  kind: string;
  /** The notable changes, empty when the notes list none. */
  notable: string;
  commits: Commit[];
}

/** What changed in Node.js itself: every release a runtime bump takes in. */
export class Releases {
  readonly #update: Update;
  readonly #releases: readonly Release[];

  static async load(update: Update): Promise<Releases> {
    const releases: Release[] = [];
    for (const version of update.releases) releases.push(await lookUp(update, version));
    return new Releases(update, releases);
  }

  private constructor(update: Update, releases: readonly Release[]) {
    this.#update = update;
    this.#releases = releases;
  }

  get count(): number {
    return this.#releases.length;
  }

  render(): string {
    return [this.#table(), this.#components(), this.#highlights(), this.#histogram(), this.#notes()]
      .filter(Boolean).join('\n');
  }

  get #commits(): Commit[] {
    return this.#releases.flatMap(({ commits }) => commits);
  }

  #table(): string {
    const rows = this.#releases.map(({ version, date, kind, commits }) => (
      [`[v${version}](https://nodejs.org/en/blog/release/v${version})`, date, kind, String(commits.length)]
    ));
    return table({ headings: ['Release', 'Date', 'Kind', 'Commits'], rows });
  }

  /** What else moves along with the runtime. */
  #components(): string {
    const [old, now] = [this.#update.old, this.#update.new].map((version) => mapping(this.#update.builds.get(version)));
    const rows = Object.entries(COMPONENTS).flatMap(([key, name]) => {
      const [was, is] = [text(old?.[key]), text(now?.[key])];
      if (!was && !is) return [];

      return [[name, `\`${was || '-'}\``, `\`${is || '-'}\``, was === is ? 'Unchanged' : '**Updated**']];
    });
    if (rows.length === 0) return '';

    return `Components bundled with Node.js:\n\n${
      table({ headings: ['Component', 'Before', 'After', 'Changes & Differences'], rows })}`;
  }

  /** New features first. */
  #highlights(): string {
    const commits = this.#commits.filter(({ subsystem }) => !CHORES.has(subsystem))
      .sort((one, other) => Number(other.isFeature) - Number(one.isFeature));
    const picks = highlights(commits.map(({ subsystem, message }) => `- ${subsystem}: ${message}`).join('\n'));
    if (picks.length === 0) return '';

    const hidden = picks.length - MAX_HIGHLIGHTS;
    const lines = [
      ...picks.slice(0, MAX_HIGHLIGHTS), ...(hidden > 0 ? [`… and ${hidden} more in the release notes.`] : []),
    ];
    return `What's new:\n\n${lines.map((line) => `- ${line}\n`).join('')}`;
  }

  #histogram(): string {
    const counts = [...tally(this.#commits.map(({ subsystem }) => subsystem))]
      .sort(([one, mine], [other, yours]) => yours - mine || byBytes(one, other));
    if (counts.length < 2) return '';

    const rest = counts.slice(MAX_BARS).reduce((sum, [, count]) => sum + count, 0);
    const bars = [...counts.slice(0, MAX_BARS), ...(rest > 0 ? [['Other', rest] as const] : [])];
    return `Commits by subsystem:\n\n${mermaid(barChart({ counts: bars, unit: 'Commits', horizontal: true }))}`;
  }

  /** The notable changes, the newest releases first in line for the budget. */
  #notes(): string {
    let length = 0;
    const quoted = this.#releases.filter(({ notable }) => notable.trim()).map(({ version, date, notable }) => (
      `**[v${version}](https://github.com/nodejs/node/releases/tag/v${version})** notable changes (${date})\n\n` +
        toMarkdown({ notes: notable, repository: 'nodejs/node' })
    ));
    const kept = quoted.reverse().filter((note) => (length += note.length) <= NOTES_BUDGET).reverse();
    if (kept.length === 0) return '';

    const hidden = quoted.length - kept.length;
    const older = plural({ count: hidden, noun: 'older release' });
    const rest = hidden > 0
      ? `\n_The notes of ${older} are left out to keep the description within the size ` +
        'limit of GitHub. Follow the links in the table._\n'
      : '';
    return `<details>\n<summary>Release notes</summary>\n\n${kept.join('\n')}${rest}\n</details>\n`;
  }
}

async function lookUp(update: Update, version: string): Promise<Release> {
  const build = mapping(update.builds.get(version));
  const release = mapping(await update.client.github(`repos/nodejs/node/releases/tags/v${version}`));
  const lines = linesOf(text(release.body).replaceAll('\r', ''));
  return {
    version,
    date: text(build.date) || '-',
    kind: kindOf(version, build),
    notable: notableIn(lines),
    commits: lines.flatMap((line) => parseCommit(line) ?? []),
  };
}

function kindOf(version: string, { security, lts }: Record<string, unknown>): string {
  const suffix = text(lts) && ` (LTS ${text(lts)})`;
  if (security === true) return `**Security release**${suffix}`;

  return `${version.endsWith('.0.0') ? `**First release of the ${parseInt(version, 10)} series**` : 'Regular release'}${
    suffix}`;
}

/** The lines below the heading "Notable changes", up to the list of commits. */
function notableIn(lines: readonly string[]): string {
  const start = lines.findIndex((line) => /^### Notable changes/i.test(line));
  if (start < 0) return '';

  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('### Commits'));
  return rest.slice(0, end < 0 ? undefined : end).join('\n');
}

/** A line such as `* \[[`sha`](url)] - **(SEMVER-MINOR)** **subsystem**: message (author) [#n](url)`. */
function parseCommit(line: string): Commit | undefined {
  const head = COMMIT.exec(line);
  const [start, subsystems, rest] = /^\*\*([^*]+)\*\*: (.*)$/.exec(line.slice(head?.[0].length)) ?? [];
  if (!head || start === undefined) return undefined;

  return {
    subsystem: (subsystems ?? '').replaceAll('\\', '').split(',', 1)[0] ?? '',
    message: (rest ?? '').split(' [#', 1)[0]?.replace(/ \([^()]*\)$/, '') ?? '',
    isFeature: head[1] !== undefined,
  };
}
