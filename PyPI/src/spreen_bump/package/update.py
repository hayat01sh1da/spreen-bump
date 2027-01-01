"""Updates the pip libraries of one application."""

import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path, PurePosixPath

from .documents import mirror_environment, mirror_manager
from ..error import BumpError
from .lockfile import Lockfile
from .registry import normalize
from ..repository import Repository

DISTRIBUTION = 'spreen-bump'

# `name[extra]==1.2.3`, with whatever follows (a marker or a comment) kept.
_PIN = re.compile(
    r'^(\s*([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?)==[^\s;#]+')
_NAME = re.compile(r'^\s*([A-Za-z0-9][A-Za-z0-9._-]*)', re.M)

_EDGES_SCRIPT = '''
import re
from importlib.metadata import distributions
for dist in distributions():
    for requirement in dist.requires or []:
        match = re.match(r"\\s*([A-Za-z0-9][A-Za-z0-9._-]*)", requirement)
        if match and not re.search(r"\\bextra\\s*==", requirement):
            print(dist.metadata["Name"], match.group(1))
'''


def target_python() -> str:
    """The interpreter whose environment is updated. It is looked up on PATH
    rather than taken from sys.executable, because pipx runs this tool in an
    environment of its own."""
    return shutil.which('python') or shutil.which('python3') \
        or sys.executable


class PackageUpdate:
    """Upgrades pip and every library in requirements.txt, regenerates
    requirements.lock, mirrors the versions to requirements.txt, and mirrors
    them to the Environment sections of the READMEs that document them."""

    def __init__(self, *, repository: Repository, directory: str = '.',
                 python: str | None = None) -> None:
        self.repository = repository
        self.directory = PurePosixPath(directory.replace(os.sep, '/'))
        if self.directory.is_absolute() or '..' in self.directory.parts:
            raise BumpError(
                '--directory must be a path inside the repository')
        self.python = python or target_python()
        self.manifest = str(self.directory / 'requirements.txt')
        self.lockfile = str(self.directory / 'requirements.lock')
        self.mirrored: list[str] = []
        if repository.read(self.manifest) is None:
            raise BumpError(f'{self.manifest} was not found')

    @property
    def changed(self) -> bool:
        return any(self.repository.committed(path)
                   != (self.repository.read(path) or '')
                   for path in (self.manifest, self.lockfile))

    def run(self, skip_toolchain: bool = False) -> bool:
        if not skip_toolchain:
            self._pip('install', '--upgrade', 'pip')
        self._upgrade_libraries()
        self._write_lockfile()
        self._mirror_to_manifest()
        self.mirror_to_documents()
        return self.changed

    def locked(self) -> Lockfile:
        return Lockfile(self.repository.read(self.lockfile) or '')

    def previously_locked(self) -> Lockfile:
        return Lockfile(self.repository.committed(self.lockfile))

    def declared(self) -> set[str]:
        content = self.repository.read(self.manifest) or ''
        return {normalize(name) for name in _NAME.findall(content)}

    def requirers(self) -> dict[str, list[str]]:
        """Library -> the libraries that require it. requirements.lock is
        flat, so the environment it was installed into is asked."""
        try:
            result = subprocess.run(
                [self.python, '-c', _EDGES_SCRIPT],
                capture_output=True, text=True)
        except OSError:
            return {}
        parents: dict[str, set[str]] = {}
        locked = self.locked().versions
        for line in result.stdout.splitlines():
            parent, child = map(normalize, line.split())
            if parent != child and parent in locked:
                parents.setdefault(child, set()).add(parent)
        return {child: sorted(names) for child, names in parents.items()}

    def mirror_to_documents(self) -> None:
        """Mirrors the versions on disk to the copies written for humans. A
        copy that drifted in an earlier run is corrected too, even when
        today's run upgrades nothing."""
        versions = self.locked().versions
        pip = versions.pop('pip', None)
        for path in self._documents():
            content = self.repository.read(path)
            if content is None:
                continue
            updated = content
            if PurePosixPath(path).name == 'README.md':
                updated = mirror_environment(
                    content=updated, versions=versions)
            if pip:
                updated = mirror_manager(
                    content=updated, label='pip', version=pip)
            if updated != content:
                self.repository.write(path=path, content=updated)
                self.mirrored.append(path)

    def _documents(self) -> list[str]:
        """The files in the application's directory and in every directory
        above it, so that two applications of one repository never overwrite
        each other's versions."""
        directories = [self.directory, *self.directory.parents]
        return self.repository.visible_files(*sorted({
            str(directory / name) for directory in directories
            for name in ('README.md', 'package.json')}))

    def _upgrade_libraries(self) -> None:
        content = self.repository.read(self.manifest) or ''
        relaxed = '\n'.join(_PIN.sub(r'\1', line)
                            for line in content.split('\n'))
        # Next to the manifest, so that a relative `-r other.txt` resolves.
        folder = self.repository.root / self.directory
        descriptor, path = tempfile.mkstemp(
            prefix='.requirements-', suffix='.txt', dir=folder)
        try:
            with os.fdopen(descriptor, 'w', encoding='utf-8') as file:
                file.write(relaxed)
            self._pip('install', '--upgrade', '-r', Path(path).name)
        finally:
            os.unlink(path)

    def _write_lockfile(self) -> None:
        """This tool may be installed next to the libraries it updates, and
        must not lock itself into the project."""
        arguments = ['freeze']
        if DISTRIBUTION not in self.declared():
            arguments += ['--exclude', DISTRIBUTION]
        frozen = self._pip(*arguments, capture=True)
        version = self._pip('--version', capture=True).split()[1]
        lines = [line for line in frozen.splitlines()
                 if not line.startswith('pip==')]
        self.repository.write(
            path=self.lockfile, content='\n'.join(
                [*lines, f'pip=={version}']) + '\n')

    def _mirror_to_manifest(self) -> None:
        locked = self.locked().versions

        def pin(match: re.Match[str]) -> str:
            version = locked.get(normalize(match[2]))
            return f'{match[1]}=={version}' if version else match[0]

        content = self.repository.read(self.manifest) or ''
        self.repository.write(path=self.manifest, content='\n'.join(
            _PIN.sub(pin, line) for line in content.split('\n')))

    def _pip(self, *arguments: str, capture: bool = False) -> str:
        command = [self.python, '-m', 'pip', *arguments]
        if not capture:
            print('$ ' + ' '.join(command), flush=True)
        try:
            result = subprocess.run(
                command, cwd=self.repository.root / self.directory,
                stdout=subprocess.PIPE if capture else None, text=True)
        except OSError as error:
            raise BumpError(f'Could not run {self.python}: {error}') \
                from error
        if result.returncode != 0:
            raise BumpError(f'`{" ".join(command)}` failed with exit status '
                            f'{result.returncode}')
        return result.stdout or ''
