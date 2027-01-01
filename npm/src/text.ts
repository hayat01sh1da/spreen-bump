/** The lines of a text without their line breaks. */
export function linesOf(text: string): string[] {
  return text === '' ? [] : text.replace(/\n$/, '').split('\n');
}

/** The first characters of a text, counted the way people count them, not in UTF-16 units. */
export function first({ text, count }: { text: string; count: number }): string {
  return Array.from(text).slice(0, count).join('');
}

/** Orders strings by their bytes, whatever the locale. */
export function byBytes(one: string, other: string): number {
  return Buffer.compare(Buffer.from(one), Buffer.from(other));
}

/** A pattern that matches the text itself. */
export function escapeRegExp(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
}

/** How often each value occurs, in the order of the first occurrences. */
export function tally(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}
