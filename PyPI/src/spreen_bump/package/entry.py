"""One changed library of a package update."""

from dataclasses import dataclass

from .lockfile import Lockfile
from .registry import normalize

_LEVELS = ('Major', 'Minor')


@dataclass(frozen=True, kw_only=True)
class PackageEntry:
    """An empty version stands for the absence of the library."""
    name: str
    old: str
    new: str

    @classmethod
    def between(cls, *, before: Lockfile,
                after: Lockfile) -> list['PackageEntry']:
        """Every difference between two lockfiles, sorted by name."""
        names = {**before.names, **after.names}
        entries = [cls(name=names[key], old=before.versions.get(key, ''),
                       new=after.versions.get(key, ''))
                   for key in sorted(names)]
        return [entry for entry in entries if entry.old != entry.new]

    @property
    def key(self) -> str:
        return normalize(self.name)

    @property
    def what(self) -> str:
        if not self.old:
            return 'Newly added'
        if not self.new:
            return 'Removed'
        return f'{self._level()}-level update'

    @property
    def style(self) -> str:
        """The class of the entry in the diagrams."""
        if not self.old:
            return 'added'
        if not self.new:
            return 'removed'
        return self._level().lower()

    def _level(self) -> str:
        olds, news = self.old.split('.'), self.new.split('.')
        length = max(len(olds), len(news))
        olds += ['0'] * (length - len(olds))
        news += ['0'] * (length - len(news))
        index = next((i for i in range(length) if olds[i] != news[i]), length)
        return _LEVELS[index] if index < len(_LEVELS) else 'Patch'
