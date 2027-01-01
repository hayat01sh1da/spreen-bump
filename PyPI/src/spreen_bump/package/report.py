"""The pull request description of a package update."""

from collections import Counter

from .. import markdown
from .entry import PackageEntry
from .graph import PackageGraph
from .row import PackageRow
from .update import PackageUpdate
from .registry import Registry

NOTES_BUDGET = 12000
LOOKUP_LIMIT = 40

# In the order the bar chart lists them.
TITLES = {
    'major': 'Major',
    'minor': 'Minor',
    'patch': 'Patch',
    'added': 'Newly added',
    'removed': 'Removed',
}


class PackageReport:
    def __init__(self, *, update: PackageUpdate, registry: Registry,
                 label: str) -> None:
        self.update = update
        self.workflow = f'Daily Dependencies Update - {label}'
        self.direct = update.declared()
        self.requirers = update.requirers()
        self.entries = PackageEntry.between(
            before=update.previously_locked(), after=update.locked())
        self.rows = [PackageRow(
            entry=entry, registry=registry, kind=self._kind(entry))
                     for entry in self.entries]
        # Only these are looked up, to keep the number of requests bounded.
        self.detailed = [row for row in self.rows
                         if row.entry.new][:LOOKUP_LIMIT]

    def render(self) -> str:
        sections = [self._table(), self._graph(), self._chart(),
                    *self._notes()]
        return '\n'.join([
            self._overview(), '## 2. Key Changes & Differences\n',
            *(section for section in sections if section), self._summary()])

    def _overview(self) -> str:
        update = self.update
        return f'''## 1. Overview

This pull request was created automatically by the {self.workflow} workflow.  
It upgrades pip itself and every library listed in `{update.manifest}` to the latest available version, and regenerates `{update.lockfile}`, which also records the pip version.  
The updated versions are mirrored to `{update.manifest}` and to the Environment section of every README.md that documents them.  
'''  # noqa: E501, W291

    def _summary(self) -> str:
        return f'''## 3. Summary

{markdown.plural(count=len(self.entries), noun='library change')} in `{self.update.lockfile}`.  
Please make sure that all CI workflows pass before merging this pull request.  

## 4. References

{markdown.workflow_run_link(self.workflow)}- [pip install documentation](https://pip.pypa.io/en/stable/cli/pip_install/)
- [PyPI](https://pypi.org/)
'''  # noqa: E501, W291

    def _table(self) -> str:
        skipped = (f'_Release details skipped: more than {LOOKUP_LIMIT} '
                   'libraries changed._')
        cells = [row.cells('' if row in self.detailed else skipped)
                 for row in self.rows]
        return markdown.table(
            headings=['Libraries', 'Before', 'After', 'Changes & Differences'],
            rows=cells or [['', '', '', 'No dependency changes detected']])

    def _kind(self, entry: PackageEntry) -> str:
        if entry.key == 'pip':
            return 'Package manager.'
        if entry.key in self.direct:
            return 'Direct dependency declared in `requirements.txt`.'
        if not entry.new:
            return 'Transitive dependency that nothing requires any more.'
        return f'Transitive dependency{self._required_by(entry.key)}.'

    def _required_by(self, key: str) -> str:
        parents = self.requirers.get(key, [])
        if not parents:
            return ''
        if len(parents) <= 3:
            return f', required by {markdown.code_list(parents)}'
        named = ', '.join(f'`{parent}`' for parent in parents[:3])
        return f', required by {named} and {len(parents) - 3} more'

    def _graph(self) -> str:
        flowchart = PackageGraph(
            entries=self.entries, direct=self.direct,
            requirers=self.requirers).render()
        if not flowchart:
            return ''
        return ('**Dependency graph**: how each updated library is reached '
                f'from the ones declared in `{self.update.manifest}` (an '
                'arrow points from a library to one it requires).  \n\n'
                + markdown.mermaid(flowchart)
                + '\n🟥 Major · 🟨 Minor · 🟩 Patch · 🟦 Newly added · '
                '⬜ Removed, or unchanged on the path  \n')

    def _chart(self) -> str:
        if len(self.entries) < 3:
            return ''
        tally = Counter(entry.style for entry in self.entries)
        counts = [(title, tally[style]) for style, title in TITLES.items()
                  if style in tally]
        return (f'**Updates by semver level**: {len(self.entries)} changed '
                'libraries.  \n\n'
                + markdown.mermaid(
                    markdown.bar_chart(counts=counts, unit='Libraries')))

    def _notes(self) -> list[str]:
        """The full notes of the declared dependencies, while the budget
        lasts."""
        quoted = ''
        skipped = []
        for row in self.detailed:
            if row.entry.key != 'pip' and row.entry.key not in self.direct:
                continue
            block = row.notes()
            if len(quoted) + len(block) <= NOTES_BUDGET:
                quoted += block
            else:
                skipped.append(row.entry.name)
        parts = []
        if quoted:
            parts.append('**Release notes of the declared dependencies**\n\n'
                         + quoted)
        if skipped:
            parts.append(
                '_Release notes left out to keep the description within '
                f"GitHub's size limit: {markdown.code_list(skipped)}. "
                'Follow the links in the table._\n')
        return parts
