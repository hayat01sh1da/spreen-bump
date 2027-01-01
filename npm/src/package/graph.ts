import { byBytes } from '../text.ts';
import { MANAGER } from './entry.ts';
import type { Entry } from './entry.ts';
import type { Lockfile } from './lockfile.ts';

const MAX_NODES = 60;

const STYLES = {
  major: 'fill:#ffebe9,stroke:#cf222e,color:#1f2328',
  minor: 'fill:#fff8c5,stroke:#9a6700,color:#1f2328',
  patch: 'fill:#dafbe1,stroke:#1a7f37,color:#1f2328',
  added: 'fill:#ddf4ff,stroke:#0969da,color:#1f2328',
  removed: 'fill:#f6f8fa,stroke:#6e7781,stroke-dasharray:4 3,color:#1f2328',
  requirement: 'fill:#fbefff,stroke:#8250df,color:#1f2328',
  context: 'fill:#ffffff,stroke:#d0d7de,color:#57606a',
};

type Edge = readonly [from: string, to: string];

/**
 * Mermaid flowchart from each declared dependency down to every updated
 * package it pulls in, along the shortest path through the pnpm-lock.yaml.
 * Empty when no updated package is transitive, or when there are too many.
 */
export function renderGraph({ entries, lockfile: { declared, requirers } }: {
  entries: readonly Entry[]; lockfile: Lockfile;
}): string {
  const nodes = new Map(entries.flatMap((entry) => entry.names.map((name) => [name, entry.label] as const)));
  const label = (name: string): string => nodes.get(name) ?? name;
  const transitive = entries.filter((entry) => entry.new && !entry.isRequirement).flatMap(({ names }) => names)
    .filter((name) => name !== MANAGER && !declared.includes(name));
  const edges = new Map(transitive.flatMap((name) => pathTo(name, declared, requirers))
    .map(([from, to]): Edge => [label(from), label(to)]).filter(([from, to]) => from !== to)
    .map((edge) => [edge.join('\n'), edge]));
  const labels = [...new Set([...entries.map((entry) => entry.label), ...[...edges.values()].flat()])].sort(byBytes);
  if (edges.size === 0 || labels.length > MAX_NODES) return '';

  const id = (name: string): string => `n${labels.indexOf(name) + 1}`;
  return ['flowchart LR\n', ...[
    ...labels.map((name) => `${id(name)}${node(name, entries)}`),
    ...[...edges].sort(([one], [other]) => byBytes(one, other)).map(([, [from, to]]) => `${id(from)} --> ${id(to)}`),
    ...Object.entries(STYLES).map(([name, style]) => `classDef ${name} ${style}`),
  ].map((line) => `  ${line}\n`)].join('');
}

function node(label: string, entries: readonly Entry[]): string {
  const entry = entries.find((candidate) => candidate.label === label);
  if (!entry) return `["${label}"]:::context`;

  const times = entry.names.length > 1 ? ` ×${entry.names.length}` : '';
  return `["${label}${times}<br/>${entry.old || 'none'} → ${entry.new || 'none'}"]:::${entry.style}`;
}

/** Breadth first from the package up to the nearest declared one. */
function pathTo(name: string, declared: readonly string[], requirers: ReadonlyMap<string, string[]>): Edge[] {
  const below = new Map([[name, '']]);
  const queue = [name];
  for (const current of queue) {
    for (const parent of requirers.get(current) ?? []) {
      if (below.has(parent)) continue;

      below.set(parent, current);
      if (declared.includes(parent)) return walkDown(parent, below);

      queue.push(parent);
    }
  }
  return (requirers.get(name) ?? []).slice(0, 1).map((parent) => [parent, name]);
}

function walkDown(start: string, below: ReadonlyMap<string, string>): Edge[] {
  const edges: Edge[] = [];
  let from = start;
  for (let child = below.get(from); child; child = below.get(from)) {
    edges.push([from, child]);
    from = child;
  }
  return edges;
}
