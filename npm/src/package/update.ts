import { spawnSync } from 'node:child_process';
import { basename, isAbsolute, join, normalize } from 'node:path/posix';
import { SpreenBumpError } from '../error.ts';
import type { Repository } from '../repository.ts';
import type { Output } from '../streams.ts';
import { mirrorEnvironment, mirrorManager } from './documents.ts';
import { Lockfile } from './lockfile.ts';

export interface UpdateOptions {
  repository: Repository;
  /** Directory that holds package.json, relative to the root of the repository. */
  directory?: string;
  /** Receives the commands that run. */
  io?: Output;
}

/**
 * Updates the packages of one application: pnpm itself, every package within
 * the range package.json allows, and the copies of their versions in the
 * Environment sections of the READMEs that document them.
 */
export class Update {
  readonly manifest: string;
  readonly lockfile: string;
  /** The documents the versions were mirrored to. */
  readonly mirrored: string[] = [];
  readonly #repository: Repository;
  readonly #directory: string;
  readonly #io: Output;

  constructor({ repository, directory = '.', io = process.stdout }: UpdateOptions) {
    this.#repository = repository;
    this.#io = io;
    this.#directory = normalize(`${directory}/`).slice(0, -1) || '/';
    if (isAbsolute(directory) || this.#directory.split('/').includes('..')) {
      throw new SpreenBumpError('--directory must be a path inside the repository');
    }
    this.manifest = join(this.#directory, 'package.json');
    this.lockfile = join(this.#directory, 'pnpm-lock.yaml');
    for (const path of [this.manifest, this.lockfile]) {
      if (repository.read(path) === undefined) throw new SpreenBumpError(`${path} was not found`);
    }
  }

  run({ skipToolchain = false } = {}): void {
    this.#restoreOnFailure(() => {
      if (!skipToolchain) this.#execute('pnpm', 'self-update');
      this.#execute('pnpm', 'update');
    });
    this.mirrorToDocuments();
  }

  get isChanged(): boolean {
    return [this.manifest, this.lockfile].some((path) => (
      this.#repository.committed(path) !== this.#repository.read(path)
    ));
  }

  get locked(): Lockfile {
    return new Lockfile({
      lockfile: this.#repository.read(this.lockfile) ?? '', manifest: this.#repository.read(this.manifest) ?? '',
    });
  }

  get previouslyLocked(): Lockfile {
    return new Lockfile({
      lockfile: this.#repository.committed(this.lockfile), manifest: this.#repository.committed(this.manifest),
    });
  }

  /**
   * Mirrors the versions on disk. A copy that drifted in an earlier run is
   * corrected too, even when today's run upgrades nothing.
   */
  mirrorToDocuments(): void {
    const { manager, versions } = this.locked;
    const single = new Map([...versions].filter(([, found]) => found.length === 1).map(([name, [version = '']]) => (
      [name.toLowerCase(), version]
    )));
    for (const path of this.#documents()) {
      const content = this.#repository.read(path);
      if (content === undefined) continue;

      const current = basename(path) === 'README.md' ? mirrorEnvironment({ content, versions: single }) : content;
      const updated = manager ? mirrorManager({ content: current, label: 'pnpm', version: manager }) : current;
      if (updated === content) continue;

      this.#repository.write({ path, content: updated });
      this.mirrored.push(path);
    }
  }

  /**
   * The files in the application's directory and in every directory above it,
   * so that two applications of one repository never overwrite each other's
   * versions.
   */
  #documents(): string[] {
    const parts = this.#directory === '.' ? [] : this.#directory.split('/');
    const folders = ['.', ...parts.map((_, index) => parts.slice(0, index + 1).join('/'))];
    return this.#repository.visibleFiles(
      ...folders.flatMap((folder) => ['README.md', 'package.json'].map((name) => join(folder, name))),
    );
  }

  /** A failed update must not leave half of its changes behind. */
  #restoreOnFailure(run: () => void): void {
    const paths = [this.manifest, this.lockfile, join(this.#directory, 'pnpm-workspace.yaml')];
    const originals = paths.map((path) => [path, this.#repository.read(path)] as const);
    try {
      run();
    } catch (error) {
      for (const [path, content] of originals) if (content !== undefined) this.#repository.write({ path, content });
      throw error;
    }
  }

  #execute(command: string, ...args: string[]): void {
    this.#io.write(`$ ${[command, ...args].join(' ')}\n`);
    const { status } = spawnSync(command, args, {
      cwd: join(this.#repository.root, this.#directory),
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    if (status !== 0) throw new SpreenBumpError(`\`${[command, ...args].join(' ')}\` failed`);
  }
}
