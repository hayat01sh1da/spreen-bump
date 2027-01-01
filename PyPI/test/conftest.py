import json
import os
import re
import shutil
import subprocess
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from spreen_bump.client import Client
from spreen_bump.repository import Repository


@pytest.fixture(autouse=True)
def __cleanup_caches__() -> Iterator[None]:
    yield
    cache_dir = re.compile(r'^(?:__pycache__|\.pytest_cache|\.mypy_cache)$')
    for root, dirs, _ in os.walk('.'):
        for name in list(dirs):
            if cache_dir.match(name):
                shutil.rmtree(os.path.join(root, name), ignore_errors=True)
                dirs.remove(name)


class FakeClient(Client):
    """Answers lookups from a table instead of the network."""

    def __init__(self, responses: dict[str, Any] | None = None) -> None:
        super().__init__(token='')
        self.responses = responses or {}

    def text(self, url: str) -> str:
        response = self.responses.get(url, '')
        return response if isinstance(response, str) else json.dumps(response)


class Project(Repository):
    """A throwaway git repository."""

    def git(self, *arguments: str) -> None:
        subprocess.run(['git', '-C', str(self.root), *arguments], check=True)

    def commit(self, files: dict[str, str]) -> None:
        for path, content in files.items():
            (self.root / path).parent.mkdir(parents=True, exist_ok=True)
            self.write(path=path, content=content)
        self.git('add', '--all')
        self.git('-c', 'user.name=test', '-c',
                 'user.email=test@example.invalid', '-c',
                 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Fixture')


@pytest.fixture
def project(tmp_path: Path) -> Project:
    created = Project(str(tmp_path))
    created.git('init', '--quiet')
    return created
