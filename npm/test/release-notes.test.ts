import assert from 'node:assert/strict';
import { test } from 'node:test';
import { highlights, toMarkdown } from '../src/release-notes.ts';

test('highlights drop credits and chores', () => {
  const notes = `* Add a faster parser by @octocat in https://github.com/o/r/pull/1
* Bump rake from 13.0 to 13.1
* docs: fix a typo in the guide
* [#12](https://x.test): Fix \`a|b\` for @someone
`;

  assert.deepEqual(highlights(notes), ['Add a faster parser', 'Fix `a\\|b` for @\u200Bsomeone']);
});

test('highlights are truncated with balanced code', () => {
  const [line = ''] = highlights(`- \`${'word '.repeat(40)}\``);

  assert.ok(line.length <= 120);
  assert.ok(line.endsWith('`…'));
});

test('Markdown is defused', () => {
  const notes = '## Changes\r\n- Thanks @octocat, fixes #12 and o/r#3\n- https://github.com/o/r/issues/4\n- [#5](x)\n';
  const output = toMarkdown({ notes, repository: 'a/b' });

  assert.ok(output.includes(
    '**Changes**\n- Thanks @\u200Boctocat, fixes [#12](https://redirect.github.com/a/b/issues/12)',
  ));
  assert.ok(output.includes('[o/r#3](https://redirect.github.com/o/r/issues/3)'));
  assert.ok(output.includes('https://redirect.github.com/o/r/issues/4'));
  assert.ok(output.includes('- [#5](x)\n'));
});

test('long Markdown closes fences and details', () => {
  const notes = `<details>\n\`\`\`\n${'@code\n'.repeat(60)}\`\`\`\n</details>\n`;
  const output = toMarkdown({ notes, repository: 'a/b' });

  assert.ok(output.includes('@code\n```\n</details>\n\n_… 24 more lines in the full release notes._\n'));
});

test('layout HTML is dropped outside of fences', () => {
  assert.equal(
    toMarkdown({ notes: '<table>\n<tr>\nad\n</table>\n\n\nText\n```\n<br>\n```\n', repository: 'a/b' }),
    'Text\n```\n<br>\n```\n',
  );
});

test('comments are dropped outside of fences', () => {
  const notes = '<!-- one -->\nText\n<!-- two\nlines -->\n```\n<!-- code\n```\n<!-- kept --> tail\n<!-- open\nhidden\n';

  assert.equal(toMarkdown({ notes, repository: 'a/b' }), 'Text\n```\n<!-- code\n```\n<!-- kept --> tail\n');
});

test('headings become bold lines', () => {
  assert.equal(
    toMarkdown({ notes: '# One ##\n## Two #a  \n### ###\n#four\n', repository: 'a/b' }),
    '**One**\n**Two #a**\n**#**\n#four\n',
  );
});

test('hostile notes do not stall', { timeout: 10_000 }, () => {
  const size = 50_000;
  const spaces = ' '.repeat(size);
  const lines = [
    '['.repeat(size), '[]('.repeat(size), `# a${spaces}x`, `# ${spaces}x`, `- ${'<'.repeat(size)}`,
    `- ${'['.repeat(size)}`, `- a\n${spaces}\n`, `- a${spaces}b`, '-'.repeat(size),
  ];
  for (const line of lines) {
    highlights(line);
    toMarkdown({ notes: line, repository: 'a/b' });
  }
});
