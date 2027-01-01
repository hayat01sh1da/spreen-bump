import { barChart, codeList, mermaid, plural, table, workflowRunLink } from '../markdown.ts';
import { byBytes, tally } from '../text.ts';
import { Entry, MANAGER } from './entry.ts';
import { renderGraph } from './graph.ts';
import type { Lockfile } from './lockfile.ts';
import type { Registry } from './registry.ts';
import { Row } from './row.ts';
import type { Update } from './update.ts';

const NOTES_BUDGET = 12_000;
const LOOKUP_LIMIT = 40;

const TITLES = {
  major: 'Major',
  minor: 'Minor',
  patch: 'Patch',
  added: 'Newly added',
  removed: 'Removed',
  requirement: 'Requirement',
};

/** The pull request description of a package update. */
export async function renderReport({ update, registry, label }: {
  update: Update; registry: Registry; label: string;
}): Promise<string> {
  const { locked, manifest, lockfile } = update;
  const workflow = `Daily Dependencies Update - ${label}`;
  const entries = Entry.between({ before: update.previouslyLocked, after: locked });
  const rows: Row[] = [];
  for (const entry of entries) {
    rows.push(await Row.load({ entry, registry, kind: kindOf(entry, locked), isDetailed: rows.length < LOOKUP_LIMIT }));
  }
  const sections = [tableOf(rows), graphOf(entries, update), chartOf(entries), notesOf(rows, locked.declared)];

  return `## 1. Overview

This pull request was created automatically by the ${workflow} workflow.  
It updates pnpm and every package in \`${manifest}\` to the latest version its range allows.  
The updated versions are mirrored to the Environment section of every README.md that documents them.  

## 2. Key Changes & Differences

${sections.filter(Boolean).join('\n')}
## 3. Summary

${plural({ count: entries.length, noun: 'package change' })} in \`${lockfile}\`.  
Major upgrades stay manual.  
Please make sure that all CI workflows pass before merging this pull request.  

## 4. References

${workflowRunLink(workflow)}- [pnpm update documentation](https://pnpm.io/cli/update)
- [npm](https://www.npmjs.com/)
`;
}

function tableOf(rows: readonly Row[]): string {
  const cells = rows.length > 0 ? rows.map((row) => row.cells) : [['', '', '', 'No dependency changes detected']];
  return table({ headings: ['Packages', 'Before', 'After', 'Changes & Differences'], rows: cells });
}

function kindOf(entry: Entry, { declared, requirers }: Lockfile): string {
  if (entry.isRequirement) {
    return '`pnpm-lock.yaml` now records the range written in `package.json`; the resolved version of the package ' +
      'does not change.';
  }
  if (entry.name === MANAGER) return 'Package manager.';
  if (declared.includes(entry.name)) return 'Direct dependency declared in `package.json`.';

  const names = entry.names.map((name) => name.split('/').at(-1) ?? name);
  const group = names.length > 1
    ? `${names.length} packages of one scope moving in lockstep: ${codeList(names)}. `
    : '';
  if (!entry.new) return `${group}Transitive dependency that nothing requires any more.`;

  return `${group}Transitive dependency${requiredBy(requirers.get(entry.name) ?? [])}.`;
}

function requiredBy(requirers: readonly string[]): string {
  const parents = [...requirers].sort(byBytes);
  if (parents.length === 0) return '';
  if (parents.length <= 3) return `, required by ${codeList(parents)}`;

  return `, required by ${parents.slice(0, 3).map((name) => `\`${name}\``).join(', ')} and ${parents.length - 3} more`;
}

function graphOf(entries: readonly Entry[], { locked, manifest, lockfile }: Update): string {
  const flowchart = renderGraph({ entries, lockfile: locked });
  if (!flowchart) return '';

  return `**Dependency graph**: how each updated package is reached from the ones declared in \`${manifest}\`, \
along the shortest path through \`${lockfile}\` (an arrow points from a package to one it requires).  

${mermaid(flowchart)}
🟥 Major · 🟨 Minor · 🟩 Patch · 🟦 Newly added · ⬜ Removed, or unchanged on the path  
`;
}

function chartOf(entries: readonly Entry[]): string {
  if (entries.length < 3) return '';

  const counts = tally(entries.map(({ style }) => style));
  const bars = Object.entries(TITLES).map(([style, title]) => [title, counts.get(style) ?? 0] as const)
    .filter(([, count]) => count > 0);
  const chart = mermaid(barChart({ counts: bars, unit: 'Packages' }));
  return `**Updates by semver level**: ${entries.length} changed packages.  \n\n${chart}`;
}

/** The full notes of the declared dependencies, while the budget lasts. */
function notesOf(rows: readonly Row[], declared: readonly string[]): string {
  let quoted = '';
  const skipped: string[] = [];
  for (const { entry, notes } of rows) {
    if (entry.name !== MANAGER && !declared.includes(entry.name)) continue;

    if (quoted.length + notes.length <= NOTES_BUDGET) quoted += notes;
    else skipped.push(entry.name);
  }
  return [
    quoted && `**Release notes of the declared dependencies**\n\n${quoted}`,
    skipped.length > 0 && "_Release notes left out to keep the description within GitHub's size limit: " +
      `${codeList(skipped)}. Follow the links in the table._\n`,
  ].filter(Boolean).join('\n');
}
