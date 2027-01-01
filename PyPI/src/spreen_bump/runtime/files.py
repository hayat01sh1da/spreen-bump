"""The files a runtime bump rewrote."""

import re
from collections import Counter
from pathlib import PurePosixPath

from .. import markdown
from .update import VERSION_FILE, Change, RuntimeUpdate

MAX_CODE = 90

_NOUNS = {
    'Version pin': 'version pin',
    'Action runtime': 'action input',
    'Container image': 'container image',
    'Package metadata': 'package manifest',
    'Documentation': 'documentation file',
    'Other': 'other file',
}


class RuntimeFiles:
    """The table and the diagram of the rewritten files, with what each copy
    of the version controls."""

    def __init__(self, update: RuntimeUpdate) -> None:
        self.update = update
        self._categories: dict[str, list[str]] = {}
        for path in update.changes:
            self._categories.setdefault(_category(path), []).append(path)

    @property
    def count(self) -> int:
        return len(self.update.changes)

    def breakdown(self) -> str:
        """`2 version pins, 1 container image`"""
        return ', '.join(markdown.plural(count=len(paths),
                                         noun=_NOUNS[category])
                         for category, paths in self._categories.items())

    def table(self) -> str:
        return markdown.table(
            headings=['Files', 'Before', 'After', 'Changes & Differences'],
            rows=[self._row(path, changes)
                  for path, changes in self.update.changes.items()])

    def diagram(self) -> str:
        """The bump fanning out to every copy, grouped by what the copy
        controls."""
        lines = ['flowchart LR',
                 f'  bump(["Python {self.update.old} → {self.update.new}"])'
                 ':::bump']
        node = 0
        for group, (category, paths) in enumerate(
                self._categories.items(), start=1):
            lines.append(f'  subgraph g{group}["{category}"]')
            for path in paths:
                node += 1
                lines.append(f'    f{node}["{path}"]')
            lines += ['  end', f'  bump --> g{group}']
        lines.append(
            '  classDef bump fill:#ddf4ff,stroke:#0969da,color:#1f2328')
        return '\n'.join(lines) + '\n'

    def _row(self, path: str, changes: list[Change]) -> list[str]:
        """Identical rewrites (the same sample output quoted five times)
        share one before/after pair, and every distinct role lists the lines
        it covers."""
        pairs = Counter(_code_pair(change) for change in changes)
        before, after = (
            '<br />'.join(pair[side] + (f' ×{times}' if times > 1 else '')
                          for pair, times in pairs.items())
            for side in (0, 1))
        roles: dict[str, list[str]] = {}
        for change in changes:
            roles.setdefault(self._role(path, change.after), []).append(
                str(change.line))
        description = f'**{_category(path)}**'
        for role, lines in roles.items():
            noun = 'Line' if len(lines) == 1 else 'Lines'
            description += f'<br />{noun} {", ".join(lines)}: {role}'
        return [f'`{path}`', before, after, description]

    def _role(self, path: str, line: str) -> str:
        """What the copy of the version on this line controls."""
        category = _category(path)
        if category == 'Version pin':
            return ('The pinned version: actions/setup-python installs it in '
                    'CI and pyenv, asdf or mise switch to it locally. Every '
                    'other copy follows it.')
        if category == 'Action runtime':
            return ('The `python-version` input the composite action passes '
                    'to actions/setup-python, so every workflow that uses '
                    f'the action runs on Python {self.update.new}.')
        if category == 'Container image':
            return self._image_role(path)
        if category == 'Package metadata':
            return ('The `description` field, which documents the runtime '
                    'the package is developed on.')
        if category == 'Documentation':
            return self._document_role(path, line)
        return 'A copy of the version kept equal to the pin.'

    def _image_role(self, path: str) -> str:
        if PurePosixPath(path).name == 'Dockerfile.production':
            return ('Base image or build argument of the production image; '
                    f'the next deploy runs on Python {self.update.new}.')
        return ('Base image or build argument of the development image; '
                f'containers run Python {self.update.new} once the image is '
                'rebuilt.')

    def _document_role(self, path: str, line: str) -> str:
        if PurePosixPath(path).name == 'SECURITY.md':
            return ('The supported-versions table now names Python '
                    f'{self.update.new}; its columns are re-padded so the '
                    'table stays aligned.')
        if re.search(r'platform\s.*--\sPython', line):
            return ('Sample test output quoted in the README, kept equal to '
                    'what a test run prints now.')
        if re.match(r'\s*[-*]\s', line):
            return ('The Environment section that tells readers which '
                    'runtime to install.')
        return 'A documented copy of the version.'


def _category(path: str) -> str:
    name = PurePosixPath(path).name
    if 'Dockerfile' in name:
        return 'Container image'
    if name.endswith('.md'):
        return 'Documentation'
    return {VERSION_FILE: 'Version pin',
            'action.yml': 'Action runtime',
            'action.yaml': 'Action runtime',
            'package.json': 'Package metadata'}.get(name, 'Other')


def _code_pair(change: Change) -> tuple[str, str]:
    """A rewritten line before and after. A long line is shown from a little
    before its first difference, so the version that moved is in view."""
    was, now = change.before.strip(), change.after.strip()
    start = 0
    if max(len(was), len(now)) > MAX_CODE:
        same = next((i for i, (a, b) in enumerate(zip(was, now)) if a != b),
                    min(len(was), len(now)))
        start = max(same - 30, 0)
    return _code_span(was, start), _code_span(now, start)


def _code_span(text: str, start: int) -> str:
    """Part of a line as an inline code span that survives a table cell."""
    if start > 0:
        text = '…' + text[start:]
    if len(text) > MAX_CODE:
        text = text[:MAX_CODE - 3] + '…'
    text = text.replace('|', '\\|')
    return f'`` {text} ``' if '`' in text else f'`{text}`'
