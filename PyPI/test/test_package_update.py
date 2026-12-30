import subprocess

import pytest

from conftest import Project
from spreen_bump import BumpError, PackageUpdate

MANIFEST = ('# Tools\npytest==8.0.0\nPygments[extra]==2.0 ; '
            'python_version > "3"\nflake8\n')
LOCK = 'flake8==7.0.0\npluggy==1.5.0\npygments==2.0\npytest==8.0.0\npip==25.0\n'
README = ('## 1. Environment\n\n- pytest 8.0.0\n- pip 25.0b1  \n'
          '- Docker 28.x\n\n## 2. Notes\n\n- pytest 8.0.0\n')


class FakeUpdate(PackageUpdate):
    """Records the pip commands instead of running them."""

    frozen = LOCK.replace('pytest==8.0.0', 'pytest==9.1.0').replace(
        'pip==25.0\n', '')

    def _pip(self, *arguments: str, capture: bool = False) -> str:
        self.commands = [*getattr(self, 'commands', []), arguments]
        if '-r' in arguments:
            self.relaxed = self.repository.read(
                f'{self.directory}/{arguments[-1]}')
        if arguments[0] == 'freeze':
            return self.frozen
        return 'pip 26.3.1 from /x (python 3.15)' if capture else ''

    def requirers(self) -> dict[str, list[str]]:
        return {'pluggy': ['pytest']}


@pytest.fixture
def update(project: Project) -> FakeUpdate:
    project.commit({
        'app/requirements.txt': MANIFEST, 'app/requirements.lock': LOCK,
        'app/README.md': README, 'other/README.md': README})
    return FakeUpdate(project, 'app')


def test_run_updates_pins_and_documents(
        project: Project, update: FakeUpdate) -> None:
    assert update.run()
    assert update.commands[0] == ('install', '--upgrade', 'pip')
    assert update.relaxed == (
        '# Tools\npytest\nPygments[extra] ; python_version > "3"\nflake8\n')
    assert project.read('app/requirements.lock') == \
        FakeUpdate.frozen + 'pip==26.3.1\n'
    assert project.read('app/requirements.txt') == \
        MANIFEST.replace('8.0.0', '9.1.0')
    assert project.read('app/README.md') == README.replace(
        'pytest 8.0.0', 'pytest 9.1.0', 1).replace('25.0b1', '26.3.1')
    assert project.read('other/README.md') == README
    assert update.mirrored == ['app/README.md']
    assert not list((project.root / 'app').glob('.requirements-*'))


def test_run_can_skip_the_toolchain(update: FakeUpdate) -> None:
    update.run(skip_toolchain=True)
    assert ('install', '--upgrade', 'pip') not in update.commands


def test_never_locks_itself(project: Project, update: FakeUpdate) -> None:
    update.run()
    assert ('freeze', '--exclude', 'spreen-bump') in update.commands
    project.write('app/requirements.txt', 'spreen_bump==0.1.0\n')
    update.run()
    assert ('freeze',) in update.commands


def test_failing_pip_is_reported(project: Project, tmp_path: object) -> None:
    project.commit({'requirements.txt': MANIFEST})
    with pytest.raises(BumpError, match='failed with exit status 1'):
        PackageUpdate(project, python='false').run()
    with pytest.raises(BumpError, match='Could not run'):
        PackageUpdate(project, python='/no/such/python').run()
    assert project.read('requirements.txt') == MANIFEST


def test_directory_must_hold_requirements_inside_the_repository(
        project: Project, update: FakeUpdate) -> None:
    for directory in ('..', '/tmp', 'other'):
        with pytest.raises(BumpError):
            PackageUpdate(project, directory)


def test_requirers_come_from_the_environment(project: Project) -> None:
    project.commit({'requirements.txt': 'pytest\n',
                    'requirements.lock': 'pytest==1\npluggy==1\n'})
    installed = subprocess.run(
        ['python3', '-c', 'import pytest'], capture_output=True)
    if installed.returncode:
        pytest.skip('pytest is not installed for python3')
    requirers = PackageUpdate(project, python='python3').requirers()
    assert requirers['pluggy'] == ['pytest']
