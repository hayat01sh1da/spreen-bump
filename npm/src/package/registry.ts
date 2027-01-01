import { mapping, text } from '../client.ts';
import type { Client } from '../client.ts';
import { compareVersions, isPrerelease } from '../semver.ts';
import { escapeRegExp, first } from '../text.ts';

/** One GitHub release. */
export interface Release {
  tag: string;
  url: string;
  date: string;
  body: string;
}

const REGISTRY = 'https://registry.npmjs.org';
/** The compact document of a package, which lists its versions without the rest. */
const COMPACT = 'application/vnd.npm.install-v1+json';

/** What the npm registry and GitHub say about a package. */
export class Registry {
  readonly #client: Client;

  constructor(client: Client) {
    this.#client = client;
  }

  /** The first sentence of the package's description, safe for a table cell. */
  async summary(name: string): Promise<string> {
    const all = text((await this.#info(name)).description).replace(/\s+/g, ' ').trim().replaceAll('|', '\\|')
      .replaceAll('<', '&lt;');
    const sentence = /^.{19,}?\.(?= )/.exec(all)?.[0] ?? all;
    const fits = first({ text: sentence, count: 200 }) === sentence;
    const shown = fits ? sentence : `${first({ text: sentence, count: 197 }).trimEnd()}...`;
    return !shown || shown.endsWith('.') ? shown : `${shown}.`;
  }

  /** `owner/repo` on GitHub from what the package lists. Empty when it is not hosted there. */
  async sourceRepository(name: string): Promise<string> {
    const { repository, homepage } = await this.#info(name);
    const url = text(repository) || text(mapping(repository).url);
    const short = /^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(url)?.[1];
    const found = [short, ...[url, text(homepage)].map((each) => (
      /github\.com[/:]([\w.-]+\/[\w.-]+)/i.exec(each)?.[1]
    ))].find((slug) => slug && !/^(?:sponsors|orgs|apps|marketplace)\//i.test(slug));
    return found?.replace(/\.git$/, '') ?? '';
  }

  /**
   * Every release with old < version <= new, oldest first. Pre-releases are
   * skipped unless the new version is one itself.
   */
  async releasesBetween({ name, old, version }: { name: string; old: string; version: string }): Promise<string[]> {
    const { versions } = mapping(await this.#client.json({ url: `${REGISTRY}/${name}`, accept: COMPACT }));
    const found = Object.keys(mapping(versions)).filter((candidate) => (
      compareVersions(candidate, old) > 0 && compareVersions(candidate, version) <= 0 &&
        (!isPrerelease(candidate) || isPrerelease(version))
    ));
    return [...new Set([...found, version])].sort(compareVersions);
  }

  /**
   * Tags come in many shapes (v1.2.3, 1.2.3, @scope/name@1.2.3), so any tag
   * that ends in the version matches, preferring one that names the package.
   */
  async githubRelease({ repository, name, version }: {
    repository: string; name: string; version: string;
  }): Promise<Release | undefined> {
    const answer = await this.#client.github(`repos/${repository}/releases?per_page=100`);
    const releases = Array.isArray(answer) ? answer.map(mapping) : [];
    const tag = new RegExp(`(?:^|[^0-9A-Za-z.])v?${escapeRegExp(version)}$`);
    const matches = releases.filter(({ draft, tag_name }) => !draft && tag.test(text(tag_name)));
    const short = name.split('/').at(-1)?.toLowerCase() ?? '';
    const chosen = matches.find(({ tag_name }) => text(tag_name).toLowerCase().includes(short)) ?? matches[0];
    if (!chosen) return undefined;

    return {
      tag: text(chosen.tag_name), url: text(chosen.html_url), date: text(chosen.published_at).slice(0, 10),
      body: text(chosen.body),
    };
  }

  async #info(name: string): Promise<Record<string, unknown>> {
    return mapping(await this.#client.json({ url: `${REGISTRY}/${name}/latest` }));
  }
}

export function urlOf(name: string): string {
  return `https://www.npmjs.com/package/${name}`;
}
