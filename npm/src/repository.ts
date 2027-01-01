import { spawnSync } from 'node:child_process';
import { isUtf8 } from 'node:buffer';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SpreenBumpError } from './error.ts';
import { byBytes } from './text.ts';

/** The git working tree the updates run in. */
export class Repository {
  readonly root: string;

  constructor(root = '.') {
    this.root = root;
  }

  trackedFiles(...pathspecs: string[]): string[] {
    return this.#list('ls-files', '-z', '--', ...pathspecs);
  }

  /**
   * Tracked files plus the ones not committed yet; .gitignore is honoured, so
   * node_modules and vendor stay out.
   */
  visibleFiles(...pathspecs: string[]): string[] {
    const files = this.#list('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...pathspecs);
    return [...new Set(files)].sort(byBytes);
  }

  /** The content of the file at HEAD, empty when it is not there. */
  committed(path: string): string {
    const { status, stdout } = this.#git('show', `HEAD:./${path}`);
    return status === 0 ? stdout : '';
  }

  /** The text of the file, undefined when it is missing, binary or not UTF-8. */
  read(path: string): string | undefined {
    const full = join(this.root, path);
    if (!statSync(full, { throwIfNoEntry: false })?.isFile()) return undefined;

    const content = readFileSync(full);
    return isUtf8(content) && !content.includes(0) ? content.toString() : undefined;
  }

  write({ path, content }: { path: string; content: string }): void {
    writeFileSync(join(this.root, path), content);
  }

  #list(...args: string[]): string[] {
    const { status, stdout, stderr } = this.#git(...args);
    if (status !== 0) throw new SpreenBumpError(stderr.trim());

    return stdout.split('\0').filter(Boolean);
  }

  #git(...args: string[]): { status: number | null; stdout: string; stderr: string } {
    const options = { encoding: 'utf8', maxBuffer: Infinity } as const;
    const { error, ...result } = spawnSync('git', ['-C', this.root, ...args], options);
    if (error) throw new SpreenBumpError('git is not installed');

    return result;
  }
}
