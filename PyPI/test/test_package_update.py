import subprocess

import pytest

from conftest import FakeClient, Project
from spreen_bump import BumpError, PackageUpdate
from spreen_bump.package.report import PackageReport
from spreen_bump.package.registry import Registry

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
    return FakeUpdate(repository=project, directory='app')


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
    project.write(path='app/requirements.txt', content='spreen_bump==0.1.0\n')
    update.run()
    assert ('freeze',) in update.commands


def test_failing_pip_is_reported(project: Project, tmp_path: object) -> None:
    project.commit({'requirements.txt': MANIFEST})
    with pytest.raises(BumpError, match='failed with exit status 1'):
        PackageUpdate(repository=project, python='false').run()
    with pytest.raises(BumpError, match='Could not run'):
        PackageUpdate(repository=project, python='/no/such/python').run()
    assert project.read('requirements.txt') == MANIFEST


def test_directory_must_hold_requirements_inside_the_repository(
        project: Project, update: FakeUpdate) -> None:
    for directory in ('..', '/tmp', 'other'):
        with pytest.raises(BumpError):
            PackageUpdate(repository=project, directory=directory)


def test_report_explains_every_change(
        project: Project, update: FakeUpdate) -> None:
    project.write(path='app/requirements.lock', content=LOCK.replace(
        'pytest==8.0.0', 'pytest==9.1.0').replace(
        'pluggy==1.5.0', 'pluggy==1.6.0').replace('flake8==7.0.0\n', ''))
    pytest_info = {
        'info': {'summary': 'Simple powerful testing. With Python.',
                 'project_urls': {
                     'Funding': 'https://github.com/sponsors/x',
                     'Source': 'https://github.com/pytest-dev/pytest'}},
        'releases': {version: [{'upload_time': f'{date}T00:00:00'}]
                     for version, date in {
                         '8.0.0': '2024-01-01', '9.0.0': '2026-01-01',
                         '9.1.0rc1': '2026-01-15', '9.1.0': '2026-02-01',
                         '9.2.0': '2026-03-01'}.items()}}
    body = PackageReport(update=update, registry=Registry(FakeClient({
        'https://pypi.org/pypi/pytest/json': pytest_info,
        'https://api.github.com/repos/pytest-dev/pytest/releases'
        '?per_page=100': [{
            'tag_name': '9.1.0', 'html_url': 'https://r.test',
            'published_at': '2026-02-01', 'draft': False,
            'body': '* Add typed fixtures by @octocat\n'}]})),
        label='PyPI').render()
    assert ('|`8.0.0` |`9.1.0` |**Major-level update.** Direct dependency '
            'declared in `requirements.txt`.<br />Simple powerful testing.'
            '<br />**Includes 2 releases:** `9.0.0` (2026-01-01), `9.1.0` '
            "(2026-02-01).<br />**What's new:**<br />• Add typed fixtures"
            '<br />[Release notes](https://r.test) · '
            '[Compare `8.0.0...9.1.0`]') in body
    assert 'Transitive dependency, required by `pytest`.' in body
    assert '|`7.0.0` |- |**Removed.**' in body
    assert '  n3 --> n2\n' in body
    assert 'x-axis ["Major", "Minor", "Removed"]' in body
    assert '<summary><code>pytest</code> 8.0.0 → 9.1.0</summary>' in body


def test_requirers_come_from_the_environment(project: Project) -> None:
    project.commit({'requirements.txt': 'pytest\n',
                    'requirements.lock': 'pytest==1\npluggy==1\n'})
    installed = subprocess.run(
        ['python3', '-c', 'import pytest'], capture_output=True)
    if installed.returncode:
        pytest.skip('pytest is not installed for python3')
    requirers = PackageUpdate(repository=project, python='python3').requirers()
    assert requirers['pluggy'] == ['pytest']
