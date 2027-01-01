"""The table row of one changed library."""

from functools import cached_property

from .. import markdown
from .entry import PackageEntry
from .registry import GitHubRelease, Registry
from ..release_notes import highlights, to_markdown

MAX_RELEASES = 10


class PackageRow:
    """Why the library is there, every release between the two versions, the
    highlights of their notes, and links."""

    def __init__(self, *, entry: PackageEntry, registry: Registry,
                 kind: str) -> None:
        self.entry = entry
        self.registry = registry
        self.kind = kind

    def cells(self, skipped: str = '') -> list[str]:
        """The four cells. The text in <skipped> takes the place of the
        release details."""
        entry = self.entry
        parts = [f'**{entry.what}.** {self.kind}',
                 self.registry.summary(entry.name)]
        if entry.new:
            parts += [skipped] if skipped else self._details()
        return [f'[`{entry.name}`]({self.registry.url(entry.name)})',
                f'`{entry.old}`' if entry.old else '-',
                f'`{entry.new}`' if entry.new else '-',
                '<br />'.join(part for part in parts if part)]

    def notes(self) -> str:
        """The full notes of every release, empty when none are
        published."""
        if not self.entry.new or not self._releases:
            return ''
        quoted = '\n'.join(
            f'**[{release.tag}]({release.url})**'
            + (f' ({release.date})' if release.date else '') + '\n\n'
            + to_markdown(notes=release.body, repository=self._repository)
            for release in self._releases.values())
        return (f'<details>\n<summary><code>{self.entry.name}</code> '
                f'{self.entry.old or "none"} → {self.entry.new}</summary>\n\n'
                f'{quoted}\n</details>\n')

    @cached_property
    def _repository(self) -> str:
        return self.registry.source_repository(self.entry.name)

    @cached_property
    def _versions(self) -> list[tuple[str, str]]:
        """(version, date) of every release the update takes in."""
        entry = self.entry
        if not entry.old:
            return [(entry.new, '')]
        return self.registry.releases_between(
            name=entry.name, old=entry.old, new=entry.new)

    @cached_property
    def _releases(self) -> dict[str, GitHubRelease]:
        """The GitHub releases of the newest versions, newest first."""
        found: dict[str, GitHubRelease] = {}
        if self._repository:
            for version, _ in reversed(self._versions[-MAX_RELEASES:]):
                release = self.registry.github_release(
                    repository=self._repository, name=self.entry.name,
                    version=version)
                if release:
                    found[version] = release
        return found

    def _details(self) -> list[str]:
        return [self._release_list(), *self._highlights(),
                ' · '.join(self._links())]

    def _release_list(self) -> str:
        dated = []
        for version, date in self._versions:
            if not date and version in self._releases:
                date = self._releases[version].date
            dated.append(f'`{version}`' + (f' ({date})' if date else ''))
        shown = ', '.join(dated) if len(dated) <= 4 \
            else f'{dated[0]} … {dated[-1]}'
        if not self.entry.old:
            return f'**Release:** {shown}.'
        count = markdown.plural(count=len(dated), noun='release')
        return (f'**Includes {count}:** '
                f'{shown}.')

    def _highlights(self) -> list[str]:
        # A dictionary, to drop the duplicates and keep the order.
        picks = list(dict.fromkeys(
            pick for release in self._releases.values()
            for pick in highlights(release.body)))
        if not picks:
            return [self._missing_notes()]
        lines = picks[:3]
        if len(picks) > 3:
            lines.append(f'… and {len(picks) - 3} more in the release notes.')
        return ["**What's new:**", *(f'• {line}' for line in lines)]

    def _missing_notes(self) -> str:
        if not self._repository:
            return ''
        these = 'this version' if len(self._versions) == 1 \
            else 'these versions'
        return ("**What's new:** no GitHub release notes are published for "
                f'{these}; see the links below.')

    def _links(self) -> list[str]:
        release = self._releases.get(self.entry.new)
        changelog = self.registry.changelog_url(self.entry.name)
        links = []
        if release:
            links.append(f'[Release notes]({release.url})')
            if self.entry.old:
                links.append(self._compare_link(release))
        if changelog and not (release and changelog == release.url):
            links.append(f'[Changelog]({changelog})')
        if self._repository and not links:
            links.append(
                f'[Repository](https://github.com/{self._repository})')
        return links

    def _compare_link(self, release: GitHubRelease) -> str:
        entry = self.entry
        previous = self.registry.github_release(
            repository=self._repository, name=entry.name, version=entry.old)
        old_tag = previous.tag if previous \
            else release.tag.replace(entry.new, entry.old)
        span = f'{old_tag}...{release.tag}'
        return (f'[Compare `{span}`](https://github.com/{self._repository}'
                f'/compare/{span})')
