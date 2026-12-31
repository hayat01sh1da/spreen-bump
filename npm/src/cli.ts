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
  static start(argv: readonly string[] = process.argv.slice(2), options: Partial<CLIOptions> = {}): Promise<number> {
    return new CLI(argv, options).run();
  }

  constructor(argv: readonly string[], options: Partial<CLIOptions> = {}) {
    this.#argv = argv;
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
    const update = new RuntimeUpdate(new Repository(), this.#client);
    await update.run();
    for (const notice of update.notices) this.#print(`::notice::${notice}\n`);
    const [old, now] = [update.spell(update.old), update.spell(update.new)];
    if (update.isChanged) {
      const paths = [...update.changes.keys()].map((path) => `  ${path}\n`);
      this.#print(`Bumped Node.js ${old} -> ${now} in:\n${paths.join('')}`);
      if (this.#body) writeFileSync(this.#body, await renderRuntimeReport(update, this.#label));
    } else {
      this.#print(`No newer Node.js release to bump ${old} to.\n`);
    }
    writeOutputs({ changed: update.isChanged, old, new: now });
  }

  async #updatePackages(): Promise<void> {
    const update = new PackageUpdate(new Repository(), { directory: this.#directory, io: this.#streams.stdout });
    if (!this.#reportOnly) update.run({ skipToolchain: this.#skipToolchain });
    for (const path of update.mirrored) this.#print(`Mirrored the updated versions to ${path}\n`);
    if (this.#body) {
      writeFileSync(this.#body, await renderPackageReport(update, new Registry(this.#client), this.#label));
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
      .on('--body PATH', 'Write the pull request description to PATH', (value) => { this.#body = value; })
      .on('--label LABEL', 'Ecosystem in the workflow name the description quotes (default: Node.js)', (value) => {
        this.#label = value;
      })
      .on('--directory DIR', 'packages: directory that holds package.json (default: .)', (value) => {
        this.#directory = value;
      })
      .on('--skip-toolchain', 'packages: leave pnpm as installed', () => { this.#skipToolchain = true; })
      .on('--report-only', 'packages: only describe the changes already in the working tree', () => {
        this.#reportOnly = true;
      })
      .on('--version', 'Print the version', () => { this.#text = `${VERSION}\n`; })
      .on('-h, --help', 'Print this help', () => { this.#text = parser.toString(); });
  }
}

/** Step outputs for the workflow that opens the pull request. */
function writeOutputs(outputs: Record<string, string | boolean>): void {
  const path = process.env.GITHUB_OUTPUT;
  if (path) appendFileSync(path, Object.entries(outputs).map(([key, value]) => `${key}=${String(value)}\n`).join(''));
}
