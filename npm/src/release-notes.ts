import { first, linesOf } from './text.ts';

/*
 * Quotes third-party release notes in a pull request description.
 *
 * Release notes are third-party text, so they are defused before they reach
 * the pull request: @-mentions get a zero-width space (no notifications), and
 * issue references point at redirect.github.com (no backlinks in upstream
 * issues), the way Dependabot does it. Hostile notes must not stall the run
 * either, so no pattern may take time that grows with the square of a line's
 * length.
 */

const ZERO_WIDTH_SPACE = '\u200B';
const REDIRECT = 'https://redirect.github.com';
const MAX_LINES = 40;
const MAX_HIGHLIGHT = 120;
const MAX_BULLET = 1000;

const MENTION = '@[\\w-]+(?:\\[bot\\])?';

/** A bullet together with the indented lines it wraps onto. */
const BULLET = /^ ?[*-][ \t]+(.+(?:\n(?=[ \t]{2})(?![ \t]{2}[*-][ \t])[ \t]*\S.*)*)/gm;

/** What a highlight drops: contributor credits, links, hashes, issue numbers. */
const STRIPPED: readonly (readonly [RegExp, string])[] = [
  [/\n[ \t]*/g, ' '],
  [new RegExp(`\\s+by ${MENTION}(?:(?:,|,? and) ${MENTION})*(?: in \\S+)?\\s*$`), ''],
  [/\s+in https?:\/\/\S+\s*$/, ''],
  [/\\?\[\[?`?[0-9a-f]{7,40}`?\]?(?:\([^)]*\))?\]\s*-\s*/g, ''],
  [/\[([^\]]*)\]\([^)]*\)/g, '$1'],
  [/\[([^\]]+)\]\[[^\]]*\]/g, '$1'],
  [new RegExp(`\\(\\s*${MENTION}(?:\\s*(?:,|and)\\s*${MENTION})*\\s*\\)`, 'g'), ''],
  [/<[^>]+>/g, ''],
  [/_?\*\*_?/g, ''],
  [/^(?:#\d+|GH-\d+|gh-\d+)(?:,\s*#\d+)*\s*[:-]\s*/, ''],
  [/\(\s*(?:#\d+|GH-\d+)(?:,\s*#\d+)*\s*\)/g, ''],
  [/\s+/g, ' '],
  [/^\s+|\s+$/g, ''],
  [/\s+([.,;])/g, '$1'],
  [/[,;:]$/, ''],
];

/** Chores, so that the first highlights are the ones worth reading. */
const SKIPPED = [
  /first contribution|full changelog|dependabot|renovate|pre-commit|sponsor|^revert\b/i,
  /^(?:chore|ci|build|deps|test|tests|docs|style|refactor)(?:\([^)]*\))?!?:/i,
  /^\[(?:build|ci|test|tests|docs?|chore|deps)\]/i,
  /^(?:bump|update|upgrade)\b.*\b(?:from|to)\s+v?\d/i,
];

const FENCE = /^\s*(?:```|~~~)/;
const LAYOUT = [
  /^\s*<\/?(?:p|div|picture|source|img|br|a|td|tr)\b[^>]*>\s*$/i,
  /^#{1,6}\s.*sponsors?\s*$/i,
];

/** Existing links pass through untouched. */
const KEPT = '\\[[^\\[\\]]*\\]\\([^()]*(?:\\([^()]*\\)[^()]*)*\\)';
const REPOSITORY_ISSUE = new RegExp(`${KEPT}|(?<![\\w/.\\[-])([\\w.-]{1,39}/[\\w.-]{1,100})#(\\d+)\\b`, 'g');
const ISSUE = new RegExp(`${KEPT}|(?<![\\w/&\\[#-])#(\\d+)\\b(?!\\])`, 'g');
const ISSUE_URL = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(issues|pull|discussions)\//g;

/** The bullet points of release notes, one condensed line each. */
export function highlights(notes: string): string[] {
  const bullets = [...notes.replaceAll('\r', '').matchAll(BULLET)].map(([, bullet = '']) => condense(bullet));
  return [...new Set(bullets.filter(Boolean))];
}

/** Empty when the bullet is not worth reading. */
function condense(bullet: string): string {
  const line = STRIPPED.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement), first({ text: bullet, count: MAX_BULLET }),
  );
  if (line.length < 8 || SKIPPED.some((pattern) => pattern.test(line))) return '';

  return truncate(line.replace(/@(?=[A-Za-z0-9])/g, `@${ZERO_WIDTH_SPACE}`).replaceAll('|', '\\|')
    .replaceAll('<', '&lt;'));
}

function truncate(line: string): string {
  if (first({ text: line, count: MAX_HIGHLIGHT }) === line) return line;

  const cut = first({ text: line.replace(/^(.{1,117})\s.*$/u, '$1'), count: 117 });
  return `${cut}${cut.split('`').length % 2 === 0 ? '`' : ''}…`;
}

/**
 * Release notes made safe to embed: headings become bold lines so the template
 * outline stays intact, and long notes are cut off without leaving a code
 * fence or a <details> element open.
 */
export function toMarkdown({ notes, repository }: { notes: string; repository: string }): string {
  const lines = squeeze(withoutLayout(withoutComments(linesOf(notes.replaceAll('\r', '')))));
  const kept = defuseAll(lines.slice(0, MAX_LINES), repository);
  const hidden = lines.length - kept.length;
  const rest = hidden > 0 ? ['', `_… ${hidden} more lines in the full release notes._`] : [];
  return [...kept, ...closingLines(kept), ...rest].map((line) => `${line}\n`).join('');
}

/** Sponsor banners and other layout HTML carry nothing to review. Code fences are passed through as they are. */
function withoutLayout(lines: readonly string[]): string[] {
  let fenced = false;
  let tables = 0;
  return lines.filter((line) => {
    if (tables === 0 && FENCE.test(line)) fenced = !fenced;
    if (fenced) return true;

    if (/<table\b/i.test(line)) tables += 1;
    const hidden = tables > 0 || LAYOUT.some((pattern) => pattern.test(line));
    if (tables > 0 && /<\/table>/i.test(line)) tables -= 1;
    return !hidden;
  });
}

/**
 * A comment that spans lines could be cut off before its end, which would
 * hide the rest of the pull request description.
 */
function withoutComments(lines: readonly string[]): string[] {
  let commented = false;
  let fenced = false;
  return lines.filter((line) => {
    if (commented) {
      commented = !line.includes('-->');
      return false;
    }
    if (FENCE.test(line)) fenced = !fenced;
    if (fenced || !line.trimStart().startsWith('<!--')) return true;

    commented = !line.includes('-->');
    return !commented && !line.trimEnd().endsWith('-->');
  });
}

/** Drops leading blank lines and collapses the other runs of them. */
function squeeze(lines: readonly string[]): string[] {
  return lines.filter((line, index) => line.trim() !== '' || (lines[index - 1] ?? '').trim() !== '');
}

function defuseAll(lines: readonly string[], repository: string): string[] {
  let fenced = false;
  return lines.map((line) => {
    const fence = FENCE.test(line);
    if (fence) fenced = !fenced;
    return fence || fenced ? line : defuse(line, repository);
  });
}

function closingLines(lines: readonly string[]): string[] {
  const fences = lines.filter((line) => FENCE.test(line)).length;
  const text = lines.join('\n');
  const details = (text.match(/<details\b/gi)?.length ?? 0) - (text.match(/<\/details>/gi)?.length ?? 0);
  return [...(fences % 2 === 1 ? ['```'] : []), ...Array<string>(Math.max(0, details)).fill('</details>')];
}

function defuse(line: string, repository: string): string {
  const heading = /^#{1,6}\s+(\S(?:.*[^\s#])?)/.exec(line)?.[1];
  return (heading ? `**${heading}**` : line)
    .replace(/\[@([\w-]+)\]\(https:\/\/github\.com\/[\w-]+\/?\)/g, '@$1')
    .replace(ISSUE_URL, `${REDIRECT}/$1/$2/`)
    .replace(REPOSITORY_ISSUE, (found, name?: string, number?: string) => (
      number ? `[${name}#${number}](${REDIRECT}/${name}/issues/${number})` : found
    ))
    .replace(ISSUE, (found, number?: string) => (
      number ? `[#${number}](${REDIRECT}/${repository}/issues/${number})` : found
    ))
    .replace(/(?<![\w`/])@(?=[A-Za-z0-9])/g, `@${ZERO_WIDTH_SPACE}`);
}
