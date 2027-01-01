import { basename } from 'node:path/posix';
import { mapping, text } from '../client.ts';
import type { Client } from '../client.ts';
import { SpreenBumpError } from '../error.ts';
import type { Repository } from '../repository.ts';
import { compareVersions } from '../semver.ts';
import { escapeRegExp } from '../text.ts';

/** One rewritten line. */
export interface Change {
  line: number;
  before: string;
  after: string;
}

/** What nodejs.org says about a release, such as its date and the version of npm it brings. */
export type Build = Record<string, unknown>;

export const VERSION_FILES: readonly string[] = ['.node-version', '.nvmrc'];
export const BUILDS_URL = 'https://nodejs.org/dist/index.json';
export const TAGS_URL = 'https://hub.docker.com/v2/repositories/library/node/tags/';

const STABLE = /^\d+\.\d+\.\d+$/;
const IMAGE = /\bnode:[0-9$]|\bNODE_VERSION=/;
const ACTION_PIN = /^ *node-version: *["']?(v?[0-9.]+)/m;
/** Text that precedes a Node.js version wherever it is documented or pinned. */
const PREFIXES = /(?<![/@\w-])[Nn]ode(?:\.js)? v?|\bnode:|\bnode-version: ["']?v?|\bNODE_VERSION=v?|"node": "v?/.source;

/**
 * Finds the newest stable release actions/setup-node can install, new series
 * included, and moves the version files together with every human-facing copy:
 * Dockerfile images and ARGs, README.md, SECURITY.md and package.json.
 * CHANGELOG.md keeps its history, and .github/workflows/ is left alone because
 * GITHUB_TOKEN cannot push workflow changes.
 */
export class Update {
  readonly client: Client;
  readonly old: string;
  readonly notices: string[] = [];
  /** The rewritten lines of each file. */
  readonly changes = new Map<string, Change[]>();
  /** The releases of nodejs.org by version. */
  readonly builds = new Map<string, Build>();
  readonly #repository: Repository;
  readonly #prefix: string;
  #new: string;

  constructor({ repository, client }: { repository: Repository; client: Client }) {
    this.#repository = repository;
    this.client = client;
    const pin = this.#pinnedVersion();
    this.#prefix = pin.startsWith('v') ? 'v' : '';
    this.old = pin.slice(this.#prefix.length);
    this.#new = this.old;
  }

  async run(): Promise<void> {
    await this.#loadBuilds();
    this.#new = await this.#newestVersion();
    if (!this.isChanged) return;

    for (const path of this.#candidateFiles()) this.#rewrite(path);
  }

  get new(): string {
    return this.#new;
  }

  get isChanged(): boolean {
    return this.new !== this.old;
  }

  /** The version the way the repository spells it, with or without a leading `v`. */
  spell(version: string): string {
    return `${this.#prefix}${version}`;
  }

  /** Every release the bump takes in: old < version <= new, oldest first. */
  get releases(): string[] {
    return [...this.builds.keys()].sort(compareVersions).filter((version) => (
      compareVersions(version, this.old) > 0 && compareVersions(version, this.new) <= 0
    ));
  }

  /** A composite action pins its runtime in action.yml instead of a version file. */
  #pinnedVersion(): string {
    const version = VERSION_FILES.map((path) => this.#repository.read(path)?.trim()).find((pin) => pin !== undefined) ??
      ACTION_PIN.exec(this.#repository.read('action.yml') ?? '')?.[1];
    if (version === undefined) {
      throw new SpreenBumpError(
        `No Node.js version is pinned: neither ${VERSION_FILES.join(', ')} nor a node-version in action.yml was found`,
      );
    }
    if (!STABLE.test(version.replace(/^v/, ''))) {
      throw new SpreenBumpError(`Unsupported Node.js version pin: ${JSON.stringify(version)}`);
    }
    return version;
  }

  async #loadBuilds(): Promise<void> {
    const builds = await this.client.json({ url: BUILDS_URL });
    if (!Array.isArray(builds)) throw new SpreenBumpError(`Could not read the Node.js releases from ${BUILDS_URL}`);

    for (const build of builds.map(mapping)) {
      const version = text(build.version).replace(/^v/, '');
      if (STABLE.test(version)) this.builds.set(version, build);
    }
  }

  async #newestVersion(): Promise<string> {
    const newer = [...this.builds.keys()].filter((version) => compareVersions(version, this.old) > 0);
    for (const version of newer.sort(compareVersions).reverse()) {
      if (await this.#isUsable(version)) return version;
    }
    return this.old;
  }

  async #isUsable(version: string): Promise<boolean> {
    if (!this.#needsImage() || await this.#isImagePublished(version)) return true;

    this.notices.push(
      `Skipped Node.js ${version}: node:${version} and node:${version}-slim are not both available on Docker Hub yet.`,
    );
    return false;
  }

  #needsImage(): boolean {
    return this.#repository.trackedFiles('*Dockerfile*').some((path) => IMAGE.test(this.#repository.read(path) ?? ''));
  }

  /** A failed lookup counts as unpublished: the next daily run tries again. */
  async #isImagePublished(version: string): Promise<boolean> {
    return await this.client.exists(`${TAGS_URL}${version}`) && await this.client.exists(`${TAGS_URL}${version}-slim`);
  }

  #candidateFiles(): string[] {
    return this.#repository.trackedFiles().filter((path) => (
      !path.startsWith('.github/workflows/') && basename(path) !== 'CHANGELOG.md' &&
        !/(?:\.lock|-lock\.json|-lock\.yaml)$/.test(path)
    ));
  }

  #rewrite(path: string): void {
    const content = this.#repository.read(path);
    if (!content?.includes(this.old)) return;

    const isPin = VERSION_FILES.includes(basename(path));
    const before = content.split('\n');
    const after = before.map((line) => (
      isPin ? replacePin(line, this.old, this.new) : replaceVersion(line, this.old, this.new)
    ));
    const changes = before.map((line, index) => ({ line: index + 1, before: line, after: after[index] ?? '' }))
      .filter((change) => change.before !== change.after);
    if (changes.length === 0) return;

    this.#repository.write({ path, content: after.join('\n') });
    this.changes.set(path, changes);
  }
}

function replacePin(line: string, old: string, version: string): string {
  return line.replace(new RegExp(`(?<![\\d.])${escapeRegExp(old)}(?![\\d.])`), version);
}

/**
 * Replaces the version after each known prefix. In a markdown table row the
 * padding before the next `|` absorbs the change in length, so the columns
 * stay aligned.
 */
function replaceVersion(line: string, old: string, version: string): string {
  const known = `(${PREFIXES})${escapeRegExp(old)}(?![0-9])`;
  const row = /^\s*\|/.test(line)
    ? line.replace(new RegExp(`${known}([^|]*)\\|`, 'g'), (_, prefix: string, rest: string) => (
      `${prefix}${version}${pad(rest, version.length - old.length)}|`
    ))
    : line;
  return row.replace(new RegExp(known, 'g'), (_, prefix: string) => `${prefix}${version}`);
}

/** The rest of a cell with its padding made shorter or longer, unless too little of it would be left. */
function pad(rest: string, growth: number): string {
  const text = rest.trimEnd();
  const width = rest.length - text.length - growth;
  return text.length === rest.length || width < 1 ? rest : `${text}${' '.repeat(width)}`;
}
