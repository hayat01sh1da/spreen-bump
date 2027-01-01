"""Quotes third-party release notes in a pull request description.

Release notes are third-party text, so they are defused before they reach the
pull request: @-mentions get a zero-width space (no notifications), and issue
references point at redirect.github.com (no backlinks in upstream issues), the
way Dependabot does it. Hostile notes must not stall the run either, so no
pattern may take time that grows with the square of a line's length."""

import re
from collections.abc import Iterator

ZERO_WIDTH_SPACE = '\u200b'
MAX_LINES = 40
MAX_HIGHLIGHT = 120
MAX_BULLET = 1000

_MENTION = r'@[\w-]+(?:\[bot\])?'

# A bullet together with the indented lines it wraps onto.
_BULLET = re.compile(
    r'^ ?[*-][ \t]+'
    r'(.+(?:\n(?=[ \t]{2})(?![ \t]{2}[*-][ \t])[ \t]*\S.*)*)', re.M)

# What a highlight drops: contributor credits, links, hashes, issue numbers.
_STRIPPED: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r'\n[ \t]*'), ' '),
    (re.compile(rf'\s+by {_MENTION}(?:(?:,|,? and) {_MENTION})*'
                r'(?: in \S+)?\s*$'), ''),
    (re.compile(r'\s+in https?://\S+\s*$'), ''),
    (re.compile(r'\\?\[\[?`?[0-9a-f]{7,40}`?\]?(?:\([^)]*\))?\]\s*-\s*'), ''),
    (re.compile(r'\[([^\]]*)\]\([^)]*\)'), r'\1'),
    (re.compile(r'\[([^\]]+)\]\[[^\]]*\]'), r'\1'),
    (re.compile(rf'\(\s*{_MENTION}(?:\s*(?:,|and)\s*{_MENTION})*\s*\)'), ''),
    (re.compile(r'<[^>]+>'), ''),
    (re.compile(r'_?\*\*_?'), ''),
    (re.compile(r'^(?:#\d+|GH-\d+|gh-\d+)(?:,\s*#\d+)*\s*[:\-]\s*'), ''),
    (re.compile(r'\(\s*(?:#\d+|GH-\d+)(?:,\s*#\d+)*\s*\)'), ''),
    (re.compile(r'\s+'), ' '),
    (re.compile(r'^\s+|\s+$'), ''),
    (re.compile(r'\s+([.,;])'), r'\1'),
    (re.compile(r'[,;:]$'), ''),
]

# Chores, so that the first highlights are the ones worth reading.
_SKIPPED = [
    re.compile(r'first contribution|full changelog|dependabot|renovate|'
               r'pre-commit|sponsor|^revert\b', re.I),
    re.compile(r'^(?:chore|ci|build|deps|test|tests|docs|style|refactor)'
               r'(?:\([^)]*\))?!?:', re.I),
    re.compile(r'^\[(?:build|ci|test|tests|docs?|chore|deps)\]', re.I),
    re.compile(r'^(?:bump|update|upgrade)\b.*\b(?:from|to)\s+v?\d', re.I),
]

_LAYOUT = re.compile(
    r'^\s*</?(?:p|div|picture|source|img|br|a|td|tr)\b[^>]*>\s*$', re.I)
_SPONSORS = re.compile(r'^#{1,6}\s.*sponsors?\s*$', re.I)
_HEADING = re.compile(r'^#{1,6}\s+(\S(?:.*[^\s#])?).*$')
_LINKED_MENTION = re.compile(
    r'\[@([\w-]+)\]\(https://github\.com/[\w-]+/?\)')
_ISSUE_URL = re.compile(
    r'https://github\.com/([\w.-]+/[\w.-]+)/(issues|pull|discussions)/')
# Existing links and Redmine references (`Bug #22188` is a bugs.ruby-lang.org
# ticket, not a GitHub issue) pass through untouched.
_KEPT = (r'(\[[^\[\]]*\]\([^()]*(?:\([^()]*\)[^()]*)*\)'
         r'|\b(?:Bug|Feature|Misc) #\d+)')
_REPOSITORY_ISSUE = re.compile(
    _KEPT + r'|(?<![\w/.\[-])([\w.-]{1,39}/[\w.-]{1,100})#(\d+)\b')
_ISSUE = re.compile(_KEPT + r'|(?<![\w/&\[#-])#(\d+)\b(?!\])')


def highlights(notes: str) -> list[str]:
    """The bullet points of release notes, one condensed line each."""
    found: list[str] = []
    for bullet in _BULLET.findall(notes.replace('\r', '')):
        line = _condense(bullet)
        if line and line not in found:
            found.append(line)
    return found


def _condense(bullet: str) -> str:
    line = bullet[:MAX_BULLET]
    for pattern, replacement in _STRIPPED:
        line = pattern.sub(replacement, line)
    if len(line) < 8 or any(skip.search(line) for skip in _SKIPPED):
        return ''
    line = re.sub(r'@(?=[A-Za-z0-9])', '@' + ZERO_WIDTH_SPACE, line)
    line = line.replace('|', '\\|').replace('<', '&lt;')
    if len(line) > MAX_HIGHLIGHT:
        line = re.sub(r'^(.{1,117})\s.*$', r'\1', line)[:117]
        if line.count('`') % 2:
            line += '`'
        line += '…'
    return line


def to_markdown(*, notes: str, repository: str) -> str:
    """Release notes made safe to embed: headings become bold lines so the
    template outline stays intact, and long notes are cut off without leaving
    a code fence or a <details> element open."""
    kept: list[str] = []
    details = more = 0
    fenced = False
    for line in _without_layout(notes):
        if not line.strip() and (not kept or not kept[-1].strip()):
            continue
        if len(kept) >= MAX_LINES:
            more += 1
            continue
        if re.match(r'\s*(?:```|~~~)', line):
            fenced = not fenced
        elif not fenced:
            line = _defuse(line, repository)
            details += len(re.findall(r'<details\b', line, re.I))
            details -= len(re.findall(r'</details>', line, re.I))
        kept.append(line)
    if fenced:
        kept.append('```')
    kept.extend(['</details>'] * details)
    if more:
        kept.extend(['', f'_… {more} more lines in the full release notes._'])
    return ''.join(f'{line}\n' for line in kept)


def _without_layout(notes: str) -> Iterator[str]:
    """Sponsor banners and other layout HTML carry nothing to review. Code
    fences are passed through as they are."""
    tables = 0
    fenced = False
    for line in _without_comments(notes.replace('\r', '').splitlines()):
        if not tables and re.match(r'\s*(?:```|~~~)', line):
            fenced = not fenced
        elif not fenced:
            if re.search(r'<table\b', line, re.I):
                tables += 1
            if tables:
                if re.search(r'</table>', line, re.I):
                    tables -= 1
                continue
            if _LAYOUT.search(line) or _SPONSORS.search(line):
                continue
        yield line


def _without_comments(lines: list[str]) -> Iterator[str]:
    """A comment that spans lines could be cut off before its end, which would
    hide the rest of the pull request description."""
    commented = fenced = False
    for line in lines:
        if commented:
            commented = '-->' not in line
            continue
        if re.match(r'\s*(?:```|~~~)', line):
            fenced = not fenced
        elif not fenced and line.lstrip().startswith('<!--'):
            commented = '-->' not in line
            if commented or line.rstrip().endswith('-->'):
                continue
        yield line


def _defuse(line: str, repository: str) -> str:
    redirect = 'https://redirect.github.com'
    line = _HEADING.sub(r'**\1**', line)
    line = _LINKED_MENTION.sub(r'@\1', line)
    line = _ISSUE_URL.sub(rf'{redirect}/\1/\2/', line)
    line = _REPOSITORY_ISSUE.sub(
        lambda m: m[1] or f'[{m[2]}#{m[3]}]({redirect}/{m[2]}/issues/{m[3]})',
        line)
    line = _ISSUE.sub(
        lambda m: m[1] or f'[#{m[2]}]({redirect}/{repository}/issues/{m[2]})',
        line)
    return re.sub(r'(?<![\w`/])@(?=[A-Za-z0-9])', '@' + ZERO_WIDTH_SPACE,
                  line)
