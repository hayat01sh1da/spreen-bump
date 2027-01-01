import { plural } from '../markdown.ts';
import { highlights, toMarkdown } from '../release-notes.ts';
import type { Entry } from './entry.ts';
import { urlOf } from './registry.ts';
import type { Registry, Release } from './registry.ts';

const MAX_RELEASES = 10;

interface Details {
  summary: string;
  repository: string;
  versions: readonly string[];
  /** The GitHub releases of the newest versions, newest first. */
  releases: ReadonlyMap<string, Release>;
  /** The GitHub release of the old version. */
  previous: Release | undefined;
}

export interface RowOptions {
  entry: Entry;
  registry: Registry;
  kind: string;
  isDetailed?: boolean;
}

/**
 * The table row of one changed package: why it is there, every release between
 * the two versions, the highlights of their notes, and links.
 */
export class Row {
  readonly entry: Entry;
  readonly #kind: string;
  readonly #details: Details;
  readonly #isDetailed: boolean;

  /** Looks the package up. Without details only its description is. */
  static async load({ entry, registry, kind, isDetailed = true }: RowOptions): Promise<Row> {
    const { name, old, new: version, isRequirement } = entry;
    const isReleased = !isRequirement && version !== '';
    const summary = isRequirement ? '' : await registry.summary(name);
    const repository = isReleased && isDetailed ? await registry.sourceRepository(name) : '';
    const versions = isReleased && isDetailed && old
      ? await registry.releasesBetween({ name, old, version }) : [version];
    const releases = new Map<string, Release>();
    for (const each of repository ? versions.slice(-MAX_RELEASES).reverse() : []) {
      const release = await registry.githubRelease({ repository, name, version: each });
      if (release) releases.set(each, release);
    }
    const previous = repository && old ? await registry.githubRelease({ repository, name, version: old }) : undefined;
    return new Row(entry, kind, { summary, repository, versions, releases, previous }, isDetailed);
  }

  private constructor(entry: Entry, kind: string, details: Details, isDetailed: boolean) {
    this.entry = entry;
    this.#kind = kind;
    this.#details = details;
    this.#isDetailed = isDetailed;
  }

  get cells(): string[] {
    const { label, name, old, new: version, what } = this.entry;
    const parts = [`**${what}.** ${this.#kind}`, this.#details.summary, ...this.#releaseDetails()];
    return [`[\`${label}\`](${urlOf(name)})`, code(old), code(version), parts.filter(Boolean).join('<br />')];
  }

  /** The full notes of every release, empty when none are published. */
  get notes(): string {
    const { releases, repository } = this.#details;
    if (releases.size === 0) return '';

    const { name, old, new: version } = this.entry;
    const quoted = [...releases.values()].map(({ tag, url, date, body }) => (
      `**[${tag}](${url})**${date && ` (${date})`}\n\n${toMarkdown({ notes: body, repository })}`
    ));
    return `<details>\n<summary><code>${name}</code> ${old || 'none'} → ${version}</summary>\n\n` +
      `${quoted.join('\n')}\n</details>\n`;
  }

  #releaseDetails(): string[] {
    if (this.entry.isRequirement || !this.entry.new) return [];
    if (!this.#isDetailed) return ['_Release details skipped: too many packages changed._'];

    return [this.#releaseList(), ...this.#highlights(), this.#links().join(' · ')];
  }

  #releaseList(): string {
    const { versions, releases } = this.#details;
    const dated = versions.map((version) => {
      const date = releases.get(version)?.date;
      return date ? `\`${version}\` (${date})` : `\`${version}\``;
    });
    const shown = dated.length > 4 ? `${dated[0]} … ${dated.at(-1)}` : dated.join(', ');
    if (!this.entry.old) return `**Release:** ${shown}.`;
    return `**Includes ${plural({ count: dated.length, noun: 'release' })}:** ${shown}.`;
  }

  #highlights(): string[] {
    const { repository, versions, releases } = this.#details;
    const picks = [...new Set([...releases.values()].flatMap(({ body }) => highlights(body)))];
    if (picks.length === 0) {
      return repository
        ? ["**What's new:** no GitHub release notes are published for " +
          `${versions.length === 1 ? 'this version' : 'these versions'}; see the links below.`]
        : [];
    }
    const lines = [
      ...picks.slice(0, 3), ...(picks.length > 3 ? [`… and ${picks.length - 3} more in the release notes.`] : []),
    ];
    return ["**What's new:**", ...lines.map((line) => `• ${line}`)];
  }

  #links(): string[] {
    const { repository, releases } = this.#details;
    const release = releases.get(this.entry.new);
    if (!release) return repository ? [`[Repository](https://github.com/${repository})`] : [];

    return [`[Release notes](${release.url})`, ...(this.entry.old ? [this.#compareLink(release)] : [])];
  }

  #compareLink(release: Release): string {
    const { repository, previous } = this.#details;
    const span = `${previous?.tag ?? release.tag.replace(this.entry.new, this.entry.old)}...${release.tag}`;
    return `[Compare \`${span}\`](https://github.com/${repository}/compare/${span})`;
  }
}

function code(version: string): string {
  return version ? `\`${version}\`` : '-';
}
