"""The git working tree the updates run in."""

import subprocess
from pathlib import Path

from .error import BumpError


class Repository:
    def __init__(self, root: str = '.') -> None:
        self.root = Path(root)

    def tracked_files(self, *pathspecs: str) -> list[str]:
        return self._list('ls-files', '-z', '--', *pathspecs)

    def visible_files(self, *pathspecs: str) -> list[str]:
        """Tracked files plus the ones not committed yet; .gitignore is
        honoured, so node_modules and vendor stay out."""
        return sorted(set(self._list(
            'ls-files', '-z', '--cached', '--others', '--exclude-standard',
            '--', *pathspecs)))

    def committed(self, path: str) -> str:
        """The content of <path> at HEAD, empty when it is not there."""
        result = subprocess.run(
            ['git', '-C', str(self.root), 'show', f'HEAD:./{path}'],
            capture_output=True)
        if result.returncode != 0:
            return ''
        return result.stdout.decode('utf-8', errors='replace')

    def read(self, path: str) -> str | None:
        """The text of <path>, None when it is missing or binary. Undecodable
        bytes and line endings survive a write unchanged."""
        try:
            content = (self.root / path).read_bytes()
        except OSError:
            return None
        if b'\0' in content:
            return None
        return content.decode('utf-8', errors='surrogateescape')

    def write(self, *, path: str, content: str) -> None:
        (self.root / path).write_bytes(
            content.encode('utf-8', errors='surrogateescape'))

    def _list(self, *arguments: str) -> list[str]:
        result = subprocess.run(
            ['git', '-C', str(self.root), *arguments], capture_output=True)
        if result.returncode != 0:
            message = result.stderr.decode('utf-8', errors='replace').strip()
            raise BumpError(message or 'git ls-files failed')
        output = result.stdout.decode('utf-8', errors='surrogateescape')
        return [path for path in output.split('\0') if path]
