import time

from spreen_bump.release_notes import highlights, to_markdown


def test_highlights_drop_credits_and_chores() -> None:
    notes = '''* Add a faster parser by @octocat in https://github.com/o/r/pull/1
* Bump rake from 13.0 to 13.1
* docs: fix a typo in the guide
* [#12](https://x.test): Fix `a|b` for @someone
'''
    assert highlights(notes) == [
        'Add a faster parser', 'Fix `a\\|b` for @\u200bsomeone']


def test_highlights_are_truncated_with_balanced_code() -> None:
    line = highlights('- `' + 'word ' * 40 + '`')[0]
    assert len(line) <= 120
    assert line.endswith('`…')


def test_markdown_is_defused() -> None:
    output = to_markdown(
        notes='## Changes\r\n- Thanks @octocat, fixes #12 and o/r#3\n'
        '- https://github.com/o/r/issues/4\n- Bug #22188\n', repository='a/b')
    redirect = 'https://redirect.github.com'
    assert output.startswith(
        '**Changes**\n- Thanks @\u200boctocat, fixes '
        f'[#12]({redirect}/a/b/issues/12)')
    assert f'[o/r#3]({redirect}/o/r/issues/3)' in output
    assert f'{redirect}/o/r/issues/4' in output
    assert '- Bug #22188\n' in output


def test_long_markdown_closes_fences_and_details() -> None:
    output = to_markdown(
        notes='<details>\n```\n' + '@code\n' * 60 + '```\n</details>\n',
        repository='a/b')
    assert output.endswith(
        '@code\n```\n</details>\n\n'
        '_… 24 more lines in the full release notes._\n')


def test_layout_html_is_dropped_outside_fences() -> None:
    notes = '<table>\n<tr>\nad\n</table>\n\n\nText\n```\n<br>\n```\n'
    assert to_markdown(
        notes=notes, repository='a/b') == 'Text\n```\n<br>\n```\n'


def test_comments_are_dropped_outside_fences() -> None:
    notes = ('<!-- one -->\nText\n<!-- two\nlines -->\n```\n<!-- code\n```\n'
             '<!-- kept --> tail\n<!-- open\nhidden\n')
    assert to_markdown(notes=notes, repository='a/b') == (
        'Text\n```\n<!-- code\n```\n<!-- kept --> tail\n')


def test_headings_become_bold_lines() -> None:
    notes = '# One ##\n## Two #a  \n### ###\n#four\n'
    assert to_markdown(notes=notes, repository='a/b') == (
        '**One**\n**Two #a**\n**#**\n#four\n')


def test_hostile_notes_do_not_stall() -> None:
    size = 50_000
    gap = ' ' * size
    start = time.monotonic()
    for line in ('[' * size, '[](' * size, f'# a{gap}x', f'# {gap}x',
                 '- ' + '<' * size, '- ' + '[' * size, f'- a\n{gap}\n',
                 f'- a{gap}b', '-' * size):
        highlights(line)
        to_markdown(notes=line, repository='a/b')
    assert time.monotonic() - start < 10
