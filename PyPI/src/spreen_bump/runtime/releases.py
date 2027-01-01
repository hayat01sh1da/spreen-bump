"""What changed in Python itself."""

import html
import re
from collections import Counter
from dataclasses import dataclass

from .. import markdown
from ..release_notes import highlights, to_markdown
from .update import RuntimeUpdate

RELEASES_URL = ('https://www.python.org/api/v2/downloads/release/'
                '?is_published=true')
CHANGELOG_URL = 'https://docs.python.org/release/{}/whatsnew/changelog.html'
MAX_HIGHLIGHTS = 8
MAX_BARS = 10


@dataclass(frozen=True, kw_only=True)
class Release:
    """One Python release with the changes its changelog lists."""
    version: str
    date: str
    # (section title, text) of each changelog entry.
    entries: list[tuple[str, str]]

    @property
    def url(self) -> str:
        anchor = self.version.replace('.', '-')
        return f'{CHANGELOG_URL.format(self.version)}#python-{anchor}-final'

    @property
    def kind(self) -> str:
        security = len(self.texts('Security'))
        if security:
            suffix = '' if security == 1 else 'es'
            return f'**Includes {security} security fix{suffix}**'
        if self.version.endswith('.0'):
            series = self.version.rpartition('.')[0]
            return f'**First release of the {series} series**'
        return 'Bug-fix release'

    def texts(self, *titles: str) -> list[str]:
        return [text for title, text in self.entries if title in titles]


class RuntimeReleases:
    """Every release a runtime bump takes in."""

    def __init__(self, update: RuntimeUpdate) -> None:
        published = update.client.json(RELEASES_URL)
        dates = {entry.get('name'): (entry.get('release_date') or '')[:10]
                 for entry in published or [] if isinstance(entry, dict)}
        # The changelog of the newest release also carries every older one.
        page = update.client.text(CHANGELOG_URL.format(update.new))
        self.releases = [
            Release(version=version,
                    date=dates.get(f'Python {version}') or '-',
                    entries=_parse_entries(page, version))
            for version in update.releases()]

    @property
    def count(self) -> int:
        return len(self.releases)

    def render(self) -> str:
        sections = [self._table(), self._highlights(), self._histogram(),
                    self._notes()]
        return '\n'.join(section for section in sections if section)

    def _table(self) -> str:
        return markdown.table(
            headings=['Release', 'Date', 'Kind', 'Changelog entries'],
            rows=[[f'[{r.version}]({r.url})', r.date, r.kind,
                   str(len(r.entries))]
                  for r in self.releases])

    def _highlights(self) -> str:
        """Security fixes first, then the core and library changes."""
        listed: list[str] = []
        for release in self.releases:
            listed += [f'- Security: {text}'
                       for text in release.texts('Security')]
            listed += [f'- {text}' for text in release.texts(
                'Core and Builtins', 'Core and builtins', 'Library')]
        picks = highlights('\n'.join(listed))
        if not picks:
            return ''
        lines = picks[:MAX_HIGHLIGHTS]
        hidden = len(picks) - len(lines)
        if hidden:
            lines.append(f'… and {hidden} more in the release notes.')
        return "What's new:\n\n" + ''.join(f'- {line}\n' for line in lines)

    def _histogram(self) -> str:
        """The entries per area, largest first, the tail folded into
        "Other"."""
        counts = Counter(html.unescape(title) for release in self.releases
                         for title, _ in release.entries)
        if len(counts) < 2:
            return ''
        ranked = sorted(counts.items(), key=lambda item: (-item[1], item[0]))
        bars = ranked[:MAX_BARS]
        other = sum(count for _, count in ranked[MAX_BARS:])
        if other:
            bars.append(('Other', other))
        return 'Changelog entries by area:\n\n' + markdown.mermaid(
            markdown.bar_chart(counts=bars, unit='Entries', horizontal=True))

    def _notes(self) -> str:
        """The security fixes in full."""
        quoted = []
        for release in self.releases:
            fixes = release.texts('Security')
            if fixes:
                notes = to_markdown(
                    notes='\n'.join(f'- {fix}' for fix in fixes),
                    repository='python/cpython')
                quoted.append(f'**[{release.version}]({release.url})** '
                              f'security fixes ({release.date})\n\n{notes}')
        if not quoted:
            return ''
        return ('<details>\n<summary>Release notes</summary>\n\n'
                + '\n'.join(quoted) + '\n</details>\n')


def _parse_entries(page: str, version: str) -> list[tuple[str, str]]:
    anchor = re.escape('python-' + version.replace('.', '-') + '-final')
    section = re.search(
        rf'<section id="{anchor}">(.*?)(?=<section id="python-\d|\Z)',
        page, re.S)
    if section is None:
        return []
    entries = []
    for title, items in re.findall(
            r'<h3>(.*?)<a class="headerlink".*?</h3>(.*?)(?=<h3>|\Z)',
            section[1], re.S):
        for item in re.findall(r'<li><p>(.*?)</p>', items, re.S):
            # Decoded except for `<`, which would read as a tag in markdown.
            text = html.unescape(re.sub(r'<[^>]+>', '', item))
            text = text.replace('<', '&lt;')
            text = re.sub(r'\s+', ' ', text)
            entries.append((title, re.sub(r'^gh-\d+:\s*', '', text)))
    return entries
