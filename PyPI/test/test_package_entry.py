from spreen_bump.package.lockfile import Lockfile
from spreen_bump.package.entry import PackageEntry


def test_level() -> None:
    assert PackageEntry(
        name='a', old='1.9', new='2.0').what == 'Major-level update'
    assert PackageEntry(
        name='a', old='1.9', new='1.10.1').what == 'Minor-level update'
    assert PackageEntry(
        name='a', old='1.9', new='1.9.1').what == 'Patch-level update'


def test_between_lists_every_difference() -> None:
    before = Lockfile('gone==1\nMoved_One==1.0\nsame==1\n')
    after = Lockfile('moved-one==1.1\nnew==3\nsame==1\n')
    entries = PackageEntry.between(before=before, after=after)
    assert [(entry.name, entry.style) for entry in entries] == [
        ('gone', 'removed'), ('moved-one', 'minor'), ('new', 'added')]
