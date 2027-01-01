"""Bumps the pinned Python version and every documented copy of it."""

import re
from dataclasses import dataclass
from pathlib import PurePosixPath

from ..client import Client
from ..error import BumpError
from ..repository import Repository
from ..version_order import is_stable, sort_key

VERSION_FILE = '.python-version'
MANIFEST_URL = ('https://raw.githubusercontent.com/actions/python-versions/'
                'main/versions-manifest.json')
TAGS_URL = 'https://hub.docker.com/v2/repositories/library/python/tags/'

# Text that precedes a Python version wherever it is documented or pinned.
_PREFIXES = (r'(?:\bC?[Pp]ython[ :]|\bpython-version: ["\']?|'
             r'\bPYTHON_VERSION=)')
_ACTION_PIN = re.compile(r'^ *python-version: *["\']?([0-9.]+)', re.M)
_IMAGE = re.compile(r'\bpython:[0-9$]|\bPYTHON_VERSION=')


@dataclass(frozen=True, kw_only=True)
class Change:
    """One rewritten line."""
    line: int
    before: str
    after: str


class RuntimeUpdate:
    """Finds the newest stable release actions/setup-python can install, new
    minor series included, and moves the version files together with every
    human-facing copy: Dockerfile images and ARGs, the `python-version` input
    of action.yml, README.md, SECURITY.md and sample test output.
    CHANGELOG.md keeps its history, and .github/workflows/ is left alone
    because GITHUB_TOKEN cannot push workflow changes."""

    def __init__(self, *, repository: Repository, client: Client) -> None:
        self.repository = repository
        self.client = client
        self.old = self._pinned_version()
        self.new = self.old
        self.notices: list[str] = []
        self.changes: dict[str, list[Change]] = {}
        self._installable: list[str] | None = None

    @property
    def changed(self) -> bool:
        return self.new != self.old

    def run(self) -> bool:
        self.new = self._newest_version()
        if self.changed:
            for path in self._candidate_files():
                self._rewrite(path)
        return self.changed

    def installable_versions(self) -> list[str]:
        if self._installable is None:
            manifest = self.client.json(MANIFEST_URL)
            if not isinstance(manifest, list):
                raise BumpError(
                    f'Could not read the Python releases from {MANIFEST_URL}')
            self._installable = [
                entry['version'] for entry in manifest
                if entry.get('stable') and is_stable(entry['version'])]
        return self._installable

    def releases(self) -> list[str]:
        """Every release the bump takes in: old < version <= new."""
        low, high = sort_key(self.old), sort_key(self.new)
        versions = {*self.installable_versions(), self.new}
        return sorted(
            (v for v in versions if low < sort_key(v) <= high), key=sort_key)

    def _pinned_version(self) -> str:
        """A composite action pins its runtime in action.yml instead of a
        version file."""
        content = self.repository.read(VERSION_FILE)
        if content is not None:
            version = content.strip()
        else:
            pin = _ACTION_PIN.search(self.repository.read('action.yml') or '')
            if pin is None:
                raise BumpError(
                    f'No Python version is pinned: neither {VERSION_FILE} '
                    'nor a python-version in action.yml was found')
            version = pin[1]
        if not is_stable(version):
            raise BumpError(f'Unsupported Python version pin: {version!r}')
        return version

    def _newest_version(self) -> str:
        needs_image = self._needs_image()
        newer = [v for v in self.installable_versions()
                 if sort_key(v) > sort_key(self.old)]
        for version in sorted(newer, key=sort_key, reverse=True):
            if not needs_image or self._image_published(version):
                return version
            self.notices.append(
                f'Skipped Python {version}: python:{version} and '
                f'python:{version}-slim are not both available on Docker Hub '
                'yet.')
        return self.old

    def _needs_image(self) -> bool:
        return any(
            _IMAGE.search(self.repository.read(path) or '')
            for path in self.repository.tracked_files('*Dockerfile*'))

    def _image_published(self, version: str) -> bool:
        """A failed lookup counts as unpublished: the next daily run tries
        again."""
        return all(self.client.exists(TAGS_URL + tag)
                   for tag in (version, f'{version}-slim'))

    def _candidate_files(self) -> list[str]:
        return [path for path in self.repository.tracked_files()
                if not path.startswith('.github/workflows/')
                and PurePosixPath(path).name != 'CHANGELOG.md'
                and not path.endswith(('.lock', '-lock.json', '-lock.yaml'))]

    def _rewrite(self, path: str) -> None:
        content = self.repository.read(path)
        if content is None or self.old not in content:
            return
        pinned = PurePosixPath(path).name == VERSION_FILE
        before = content.split('\n')
        after = [self._replace_pin(line) if pinned
                 else self.replace_version(line) for line in before]
        changes = [Change(line=number, before=was, after=now)
                   for number, (was, now)
                   in enumerate(zip(before, after), start=1) if was != now]
        if changes:
            self.repository.write(path=path, content='\n'.join(after))
            self.changes[path] = changes

    def _replace_pin(self, line: str) -> str:
        pattern = rf'(?<![\d.]){re.escape(self.old)}(?![\d.])'
        return re.sub(pattern, self.new, line, count=1)

    def replace_version(self, line: str) -> str:
        """Replaces the version after each known prefix. In a markdown table
        row the padding before the next `|` absorbs the change in length, so
        the columns stay aligned."""
        version = rf'({_PREFIXES}){re.escape(self.old)}(?![0-9])'
        if re.match(r'\s*\|', line):
            line = re.sub(version + r'([^|]*?)( *)\|', self._pad, line)
        return re.sub(version, lambda m: m[1] + self.new, line)

    def _pad(self, match: re.Match[str]) -> str:
        prefix, rest, padding = match.groups()
        width = len(padding) - (len(self.new) - len(self.old))
        if padding and width >= 1:
            padding = ' ' * width
        return f'{prefix}{self.new}{rest}{padding}|'
