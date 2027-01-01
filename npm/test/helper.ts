import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach } from 'node:test';
import { Client, Repository } from '../src/index.ts';

/** Collects what is written to it. */
export class StringOutput {
  text = '';

  write(text: string): void {
    this.text += text;
  }
}

/** Answers lookups from a table instead of the network. */
export class FakeClient extends Client {
  readonly #responses: Record<string, unknown>;

  constructor(responses: Record<string, unknown> = {}) {
    super({ token: '' });
    this.#responses = responses;
  }

  override text({ url }: { url: string }): Promise<string> {
    const response = this.#responses[url] ?? '';
    return Promise.resolve(typeof response === 'string' ? response : JSON.stringify(response));
  }
}

/** A throwaway git repository per test, which is the current directory. */
export class Workspace {
  root = '';

  constructor() {
    const origin = process.cwd();
    beforeEach(() => {
      for (const name of ['GITHUB_OUTPUT', 'GITHUB_RUN_ID']) Reflect.deleteProperty(process.env, name);
      this.root = mkdtempSync(join(tmpdir(), 'spreen-bump-'));
      this.#git('init', '--quiet');
      process.chdir(this.root);
    });
    afterEach(() => {
      process.chdir(origin);
      rmSync(this.root, { recursive: true, force: true });
    });
  }

  get repository(): Repository {
    return new Repository(this.root);
  }

  read(path: string): string {
    return readFileSync(join(this.root, path), 'utf8');
  }

  write(files: Record<string, string>): void {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(this.root, path)), { recursive: true });
      writeFileSync(join(this.root, path), content);
    }
  }

  commit(files: Record<string, string>): void {
    this.write(files);
    this.#git('add', '--all');
    this.#git(
      '-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
      'commit', '--quiet', '--message', 'Fixture',
    );
  }

  #git(...args: string[]): void {
    execFileSync('git', ['-C', this.root, ...args]);
  }
}
