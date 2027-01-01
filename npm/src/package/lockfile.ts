import { mapping, text } from '../client.ts';
import { linesOf } from '../text.ts';

/** The parts of a pnpm-lock.yaml and its package.json an update report needs. */
export class Lockfile {
  /** The resolved versions of each package; several can be installed next to each other. */
  readonly versions = new Map<string, string[]>();
  /** The ranges written in package.json. */
  readonly requirements = new Map<string, string>();
  /** The packages that depend on a package. */
  readonly requirers = new Map<string, string[]>();
  /** The version of pnpm, empty when package.json does not pin it. */
  readonly manager: string;
  /** The names of the dependencies package.json declares. */
  readonly declared: string[];

  constructor({ lockfile, manifest }: { lockfile: string; manifest: string }) {
    const fields = parse(manifest);
    this.manager = /^pnpm@([^+]+)/.exec(text(fields.packageManager))?.[1] ?? '';
    this.declared = ['dependencies', 'devDependencies', 'optionalDependencies']
      .flatMap((kind) => Object.keys(mapping(fields[kind])));
    for (const document of lockfile.replaceAll('\r', '').split(/^---$/m)) {
      // pnpm lists itself, one package per platform, in a document of its own.
      if (!/^ {4}packageManagerDependencies:/m.test(document)) this.#read(document);
    }
  }

  #read(document: string): void {
    let section = '';
    let parent = '';
    for (const line of linesOf(document)) {
      const [, indent = '', quotedName = '', value = ''] = /^( *)('[^']*'|[^\s':]+):(?: (.*))?$/.exec(line) ?? [];
      const name = unquote(quotedName);
      if (!name) continue;

      if (indent.length === 0) section = name;
      else if (section === 'packages' && indent.length === 2) this.#addVersion(name);
      else if (section === 'importers' && indent.length === 6) parent = name;
      else if (section === 'importers' && name === 'specifier') this.requirements.set(parent, unquote(value));
      else if (section === 'snapshots' && indent.length === 2) parent = nameOf(name) || name;
      else if (section === 'snapshots' && indent.length === 6) this.#addRequirer(nameOf(value) || name, parent);
    }
  }

  #addVersion(id: string): void {
    const name = nameOf(id);
    const version = id.slice(name.length + 1);
    if (/^\d/.test(version)) this.versions.set(name, [...this.versions.get(name) ?? [], version]);
  }

  #addRequirer(name: string, parent: string): void {
    const parents = this.requirers.get(name) ?? [];
    if (name !== parent && !parents.includes(parent)) this.requirers.set(name, [...parents, parent]);
  }
}

/** The name in `name@version(peers)`, empty when the text holds only a version. */
function nameOf(id: string): string {
  return /^'?((?:@[^/@()]+\/)?[^/@()]+)@/.exec(id)?.[1] ?? '';
}

function unquote(text: string): string {
  return text.replaceAll("'", '');
}

function parse(manifest: string): Record<string, unknown> {
  try {
    return mapping(JSON.parse(manifest));
  } catch {
    return {};
  }
}
