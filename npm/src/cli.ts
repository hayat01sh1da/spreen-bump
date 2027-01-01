import { appendFileSync, writeFileSync } from 'node:fs';
import { Client } from './client.ts';
import { SpreenBumpError } from './error.ts';
import { OptionParser, ParseError } from './option-parser.ts';
import { Registry } from './package/registry.ts';
import { renderReport as renderPackageReport } from './package/report.ts';
import { Update as PackageUpdate } from './package/update.ts';
import { Repository } from './repository.ts';
import { renderReport as renderRuntimeReport } from './runtime/report.ts';
import { Update as RuntimeUpdate } from './runtime/update.ts';
import type { Streams } from './streams.ts';
import { isSystemError } from './system-error.ts';
import { VERSION } from './version.ts';

export interface CLIOptions extends Streams {
  /** The arguments after the name of the command. */
  argv: readonly string[];
  client: Client;
}

/** Command line interface behind the `bump-node` executable: `bump-node runtime` and `bump-node packages`. */
export class CLI {
  readonly #argv: readonly string[];
  readonly #client: Client;
  readonly #streams: Streams;
  readonly #parser: OptionParser;
  readonly #commands = new Map([
    ['runtime', () => this.#bumpRuntime()],
    ['packages', () => this.#updatePackages()],
  ]);
  #directory = '.';
  #label = 'Node.js';
  #body: string | undefined;
  #skipToolchain = false;
  #reportOnly = false;
  #text = '';

  /** Returns the exit status. */
  static start(options: Partial<CLIOptions> = {}): Promise<number> {
    return new CLI(options).run();
  }

  constructor(options: Partial<CLIOptions> = {}) {
    this.#argv = options.argv ?? process.argv.slice(2);
    this.#client = options.client ?? new Client();
    this.#streams = { stdout: options.stdout ?? process.stdout, stderr: options.stderr ?? process.stderr };
    this.#parser = this.#createParser();
  }

  async run(): Promise<number> {
    try {
      const rest = this.#parser.parse(this.#argv);
      if (this.#text) this.#print(this.#text);
      else await this.#commandFor(rest)();
      return 0;
    } catch (error) {
      if (error instanceof SpreenBumpError || error instanceof ParseError || isSystemError(error)) {
        this.#streams.stderr.write(`${error.message}\n`);
        return 1;
      }
      throw error;
    }
  }

  #commandFor([name = '', ...rest]: readonly string[]): () => Promise<void> {
    if (rest.length > 0) throw new SpreenBumpError(`Unexpected arguments: ${rest.join(' ')}`);

    const command = this.#commands.get(name);
    if (!command) throw new SpreenBumpError(`Specify a command: ${[...this.#commands.keys()].join(' or ')}`);

    return command;
  }

  async #bumpRuntime(): Promise<void> {
    const update = new RuntimeUpdate({ repository: new Repository(), client: this.#client });
    await update.run();
    for (const notice of update.notices) this.#print(`::notice::${notice}\n`);
    const [old, now] = [update.spell(update.old), update.spell(update.new)];
    if (update.isChanged) {
      const paths = [...update.changes.keys()].map((path) => `  ${path}\n`);
      this.#print(`Bumped Node.js ${old} -> ${now} in:\n${paths.join('')}`);
      if (this.#body) writeFileSync(this.#body, await renderRuntimeReport({ update, label: this.#label }));
    } else {
      this.#print(`No newer Node.js release to bump ${old} to.\n`);
    }
    writeOutputs({ changed: update.isChanged, old, new: now });
  }

  async #updatePackages(): Promise<void> {
    const update = new PackageUpdate({
      repository: new Repository(), directory: this.#directory, io: this.#streams.stdout,
    });
    if (!this.#reportOnly) update.run({ skipToolchain: this.#skipToolchain });
    for (const path of update.mirrored) this.#print(`Mirrored the updated versions to ${path}\n`);
    if (this.#body) {
      const registry = new Registry(this.#client);
      writeFileSync(this.#body, await renderPackageReport({ update, registry, label: this.#label }));
    }
    this.#print(update.isChanged ? `Updated ${update.lockfile}.\n` : 'No dependency changes detected.\n');
    writeOutputs({ changed: update.isChanged || update.mirrored.length > 0 });
  }

  #print(text: string): void {
    this.#streams.stdout.write(text);
  }

  #createParser(): OptionParser {
    const parser = new OptionParser(`Usage: bump-node (${[...this.#commands.keys()].join(' | ')}) [options]`);
    return parser
      .on({
        flag: '--body PATH',
        description: 'Write the pull request description to PATH',
        handler: (value) => { this.#body = value; },
      })
      .on({
        flag: '--label LABEL',
        description: 'Ecosystem in the workflow name the description quotes (default: Node.js)',
        handler: (value) => { this.#label = value; },
      })
      .on({
        flag: '--directory DIR',
        description: 'packages: directory that holds package.json (default: .)',
        handler: (value) => { this.#directory = value; },
      })
      .on({
        flag: '--skip-toolchain',
        description: 'packages: leave pnpm as installed',
        handler: () => { this.#skipToolchain = true; },
      })
      .on({
        flag: '--report-only',
        description: 'packages: only describe the changes already in the working tree',
        handler: () => { this.#reportOnly = true; },
      })
      .on({
        flag: '--version',
        description: 'Print the version',
        handler: () => { this.#text = `${VERSION}\n`; },
      })
      .on({
        flag: '-h, --help',
        description: 'Print this help',
        handler: () => { this.#text = parser.toString(); },
      });
  }
}

/** Step outputs for the workflow that opens the pull request. */
function writeOutputs(outputs: Record<string, string | boolean>): void {
  const path = process.env.GITHUB_OUTPUT;
  if (path) appendFileSync(path, Object.entries(outputs).map(([key, value]) => `${key}=${String(value)}\n`).join(''));
}
