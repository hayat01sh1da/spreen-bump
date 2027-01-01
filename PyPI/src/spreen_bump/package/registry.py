"""What PyPI and GitHub say about a library."""

import re
from dataclasses import dataclass
from typing import Any

from ..client import Client
from ..version_order import sort_key

_GITHUB = re.compile(
    r'github\.com[/:]([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)', re.I)
_NOT_AN_OWNER = re.compile(r'(?:sponsors|orgs|apps|marketplace)/', re.I)


def normalize(name: str) -> str:
    """PyPI treats `-`, `_` and `.` alike and ignores case."""
    return re.sub(r'[-_.]+', '-', name).lower()


@dataclass(frozen=True, kw_only=True)
class GitHubRelease:
    tag: str
    url: str
    date: str
    body: str


class Registry:
    def __init__(self, client: Client) -> None:
        self.client = client

    @staticmethod
    def url(name: str) -> str:
        return f'https://pypi.org/project/{normalize(name)}/'

    def summary(self, name: str) -> str:
        return condense(str(self._info(name).get('summary') or ''))

    def source_repository(self, name: str) -> str:
        """`owner/repo` on GitHub from the URLs the library lists, source
        code first. Empty when it is not hosted there."""
        urls = self._project_urls(name)
        ranked = sorted(urls, key=lambda label: not re.search(
            'source|repo|code', label, re.I))
        candidates = [urls[label] for label in ranked]
        candidates.append(self._info(name).get('home_page') or '')
        for candidate in candidates:
            found = _GITHUB.search(candidate)
            if found and not _NOT_AN_OWNER.match(found[1]):
                return found[1].removesuffix('.git')
        return ''

    def changelog_url(self, name: str) -> str:
        for label, url in self._project_urls(name).items():
            if re.search('change|release|history|news', label, re.I):
                return url
        return ''

    def releases_between(self, *, name: str, old: str,
                         new: str) -> list[tuple[str, str]]:
        """(version, date) of every release with old < version <= new, oldest
        first. Pre-releases are skipped unless <new> is one itself."""
        published = self._document(name).get('releases') or {}
        low, high = sort_key(old), sort_key(new)
        found = {
            version: str(files[0].get('upload_time') or '')[:10]
            for version, files in published.items()
            if files and low < sort_key(version) <= high
            and (re.search('[A-Za-z]', new)
                 or not re.search('[A-Za-z]', version))}
        found.setdefault(new, '')
        return sorted(found.items(), key=lambda item: sort_key(item[0]))

    def github_release(self, *, repository: str, name: str,
                       version: str) -> GitHubRelease | None:
        """Tags come in many shapes (v1.2.3, 1.2.3, name-v1.2.3), so any tag
        that ends in the version matches, preferring one that names the
        library."""
        releases = self.client.github(
            f'repos/{repository}/releases?per_page=100')
        if not isinstance(releases, list):
            return None
        tag = re.compile(rf'(?:^|[^0-9A-Za-z.])v?{re.escape(version)}$')
        matches = [release for release in releases
                   if not release.get('draft')
                   and tag.search(release['tag_name'])]
        if not matches:
            return None
        chosen = next((release for release in matches
                       if name.lower() in release['tag_name'].lower()),
                      matches[0])
        return GitHubRelease(
            tag=chosen['tag_name'], url=chosen['html_url'],
            date=(chosen.get('published_at') or '')[:10],
            body=chosen.get('body') or '')

    def _document(self, name: str) -> dict[str, Any]:
        document = self.client.json(f'https://pypi.org/pypi/{name}/json')
        return document if isinstance(document, dict) else {}

    def _info(self, name: str) -> dict[str, Any]:
        return self._document(name).get('info') or {}

    def _project_urls(self, name: str) -> dict[str, str]:
        return self._info(name).get('project_urls') or {}


def condense(description: str) -> str:
    """The first sentence of a summary, safe for a table cell."""
    text = re.sub(r'\s+', ' ', description).strip().replace('|', '\\|')
    first, separator, _ = text.partition('. ')
    if separator and len(first) >= 19:
        text = first + '.'
    if len(text) > 200:
        text = text[:197].rstrip() + '...'
    return text if not text or text.endswith('.') else text + '.'
