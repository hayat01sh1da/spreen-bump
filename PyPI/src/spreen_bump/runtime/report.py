"""The pull request description of a runtime bump."""

from .. import markdown
from .files import RuntimeFiles
from .releases import CHANGELOG_URL, RuntimeReleases
from .update import RuntimeUpdate


class RuntimeReport:
    def __init__(self, *, update: RuntimeUpdate, label: str) -> None:
        self.update = update
        self.workflow = f'Daily Runtime Update - {label}'
        self.files = RuntimeFiles(update)
        self.releases = RuntimeReleases(update)

    def render(self) -> str:
        return '\n'.join([self._overview(), self._differences(),
                          self._summary(), self._references()])

    def _overview(self) -> str:
        update = self.update
        return f'''## 1. Overview

This pull request was created automatically by the {self.workflow} workflow.  
It bumps Python from {update.old} to {update.new}, the newest stable release that the CI setup action can install.  

Every pinned version file and every documented copy of the version (Dockerfiles, action inputs, README Environment sections, SECURITY.md support tables, sample test output) is moved together; CHANGELOG.md history is left untouched.  
'''  # noqa: E501, W291

    def _differences(self) -> str:
        return f'''## 2. Key Changes & Differences

### 2-1. Files

Each row shows the exact lines the bump rewrote and what that copy of the version controls.  

{self.files.table()}
{markdown.mermaid(self.files.diagram())}
### 2-2. Python {self.update.old} → {self.update.new}

The bump takes in {self._release_count()}.  

{self.releases.render()}'''  # noqa: E501, W291

    def _summary(self) -> str:
        update, files = self.update, self.files
        return f'''## 3. Summary

Python is bumped from {update.old} to {update.new} across {markdown.plural(count=files.count, noun='file')} ({files.breakdown()}), taking in {self._release_count()}.  
{self._series_note()}  
Please review the release notes and make sure that all CI workflows pass before merging this pull request.  
'''  # noqa: E501, W291

    def _references(self) -> str:
        new = self.update.new
        return f'''## 4. References

{markdown.workflow_run_link(self.workflow)}- [Python {new} release notes]({CHANGELOG_URL.format(new)})
'''  # noqa: E501

    def _release_count(self) -> str:
        return markdown.plural(count=self.releases.count, noun='release')

    def _series_note(self) -> str:
        old, new = (version.rpartition('.')[0]
                    for version in (self.update.old, self.update.new))
        if old == new:
            return f'The bump stays inside the {old} series.'
        return (f'The bump crosses from the {old} series into {new}, which '
                'can require code changes or newer dependencies.  \n'
                "mypy's `python_version` and the package's `requires-python` "
                'are left as they are.')
