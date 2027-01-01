"""HTTP lookups against the registries and the GitHub API."""

import json
import os
import urllib.error
import urllib.request
from typing import Any

USER_AGENT = 'spreen-bump'


class Client:
    """Caches every response for the run: a table row, the dependency graph
    and the release notes all read the same documents. A lookup that fails
    yields an empty result, which only leaves its part of the description
    out."""

    def __init__(self, *, token: str | None = None, timeout: int = 30) -> None:
        self._token = token or os.environ.get('GH_TOKEN') \
            or os.environ.get('GITHUB_TOKEN') or ''
        self._timeout = timeout
        self._cache: dict[str, str] = {}

    def text(self, url: str) -> str:
        if url not in self._cache:
            self._cache[url] = self._fetch(url)
        return self._cache[url]

    def json(self, url: str) -> Any:
        try:
            return json.loads(self.text(url))
        except ValueError:
            return None

    def github(self, path: str) -> Any:
        return self.json(f'https://api.github.com/{path}')

    def exists(self, url: str) -> bool:
        return self.text(url) != ''

    def _fetch(self, url: str) -> str:
        request = urllib.request.Request(
            url, headers={'User-Agent': USER_AGENT})
        if url.startswith('https://api.github.com/'):
            request.add_header('Accept', 'application/vnd.github+json')
            if self._token:
                # Unredirected, so that the token never follows a redirect.
                request.add_unredirected_header(
                    'Authorization', f'Bearer {self._token}')
        try:
            with urllib.request.urlopen(
                    request, timeout=self._timeout) as response:
                body: bytes = response.read()
        except (OSError, urllib.error.URLError, ValueError):
            return ''
        return body.decode('utf-8', errors='replace')
