/** Markdown fragments shared by the two pull request descriptions. */
export function table({ headings, rows }: {
  headings: readonly string[]; rows: readonly (readonly string[])[];
}): string {
  const line = (cells: readonly string[]): string => `|${cells.join(' |')} |\n`;
  return `${line(headings)}|${':-|'.repeat(headings.length)}\n${rows.map(line).join('')}`;
}

export function mermaid(chart: string): string {
  return `\`\`\`mermaid\n${chart}\`\`\`\n`;
}

/** Joins the names as `a`, `b` and `c`. */
export function codeList(names: readonly string[]): string {
  const quoted = names.map((name) => `\`${name}\``);
  return [quoted.slice(0, -1).join(', '), ...quoted.slice(-1)].filter(Boolean).join(' and ');
}

export function plural({ count, noun }: { count: number; noun: string }): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function barChart({ counts, unit, horizontal = false }: {
  counts: readonly (readonly [label: string, count: number])[]; unit: string; horizontal?: boolean;
}): string {
  const values = counts.map(([, count]) => count);
  return [
    `xychart-beta${horizontal ? ' horizontal' : ''}\n`,
    `  x-axis [${counts.map(([label]) => `"${label.replaceAll('"', '')}"`).join(', ')}]\n`,
    `  y-axis "${unit}" 0 --> ${Math.max(1, ...values)}\n`,
    `  bar [${values.join(', ')}]\n`,
  ].join('');
}

/** A reference to the workflow run, empty outside GitHub Actions. */
export function workflowRunLink(workflow: string): string {
  const { GITHUB_RUN_ID, GITHUB_REPOSITORY = '', GITHUB_SERVER_URL = 'https://github.com' } = process.env;
  if (!GITHUB_RUN_ID) return '';

  return `- [${workflow} workflow run](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID})\n`;
}
