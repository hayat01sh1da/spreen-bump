from typing import Any

import pytest

from conftest import FakeClient, Project
from spreen_bump import BumpError, RuntimeUpdate
from spreen_bump.runtime.releases import RELEASES_URL
from spreen_bump.runtime.report import RuntimeReport
from spreen_bump.runtime.update import MANIFEST_URL, TAGS_URL


def manifest(*versions: str) -> dict[str, Any]:
    return {MANIFEST_URL: [{'version': version, 'stable': '-' not in version}
                           for version in versions]}


BUILDS = manifest('3.13.9', '3.14.1', '3.14.2', '3.15.0', '3.16.0-alpha.1')


def bump(project: Project, responses: dict[str, Any]) -> RuntimeUpdate:
    update = RuntimeUpdate(repository=project, client=FakeClient(responses))
    update.run()
    return update


def test_moves_every_copy_to_the_newest_stable_release(
        project: Project) -> None:
    project.commit({
        '.python-version': '3.14.1\n', 'app/.python-version': '3.14.1\n',
        'app/README.md': '- Python 3.14.1\r\n- pytest 3.14.1\n'
                         'platform linux -- Python 3.14.1, pytest-9\n',
        'action.yml': 'python-version: "3.14.1"\n',
        'requirements.lock': 'python 3.14.1\n',
        'CHANGELOG.md': 'Python 3.14.1\n',
        '.github/workflows/ci.yml': 'python-version: 3.14.1\n'})
    update = bump(project, BUILDS)
    assert update.new == '3.15.0'
    assert update.releases() == ['3.14.2', '3.15.0']
    assert project.read('app/README.md') == (
        '- Python 3.15.0\r\n- pytest 3.14.1\n'
        'platform linux -- Python 3.15.0, pytest-9\n')
    assert project.read('action.yml') == 'python-version: "3.15.0"\n'
    assert sorted(update.changes) == [
        '.python-version', 'action.yml', 'app/.python-version',
        'app/README.md']


def test_action_pin_is_used_without_a_version_file(project: Project) -> None:
    project.commit({'action.yml': '        python-version: 3.14.1\n'})
    assert bump(project, BUILDS).changed
    assert project.read('action.yml') == '        python-version: 3.15.0\n'


def test_table_columns_stay_aligned(project: Project) -> None:
    project.commit({
        '.python-version': '3.14.1\n',
        'SECURITY.md': '| CPython 3.14.1 (x)   | a |\n'})
    bump(project, manifest('3.14.10'))
    assert project.read('SECURITY.md') == '| CPython 3.14.10 (x)  | a |\n'


def test_waits_for_the_docker_image(project: Project) -> None:
    project.commit({'.python-version': '3.14.1\n',
                    'Dockerfile': 'FROM python:3.14.1-slim\n'})
    update = bump(project, {
        **BUILDS, f'{TAGS_URL}3.15.0': '{}', f'{TAGS_URL}3.14.2': '{}',
        f'{TAGS_URL}3.14.2-slim': '{}'})
    assert update.new == '3.14.2'
    assert project.read('Dockerfile') == 'FROM python:3.14.2-slim\n'
    assert 'Skipped Python 3.15.0' in update.notices[0]


def test_up_to_date_changes_nothing(project: Project) -> None:
    project.commit({'.python-version': '3.15.0\n'})
    assert not bump(project, BUILDS).changed


def test_failures_are_reported(project: Project) -> None:
    project.commit({'README.md': 'Nothing pinned\n'})
    with pytest.raises(BumpError, match='No Python version is pinned'):
        bump(project, BUILDS)
    project.commit({'.python-version': '3.14.1\n'})
    with pytest.raises(BumpError, match='Could not read the Python releases'):
        bump(project, {})


def test_report_explains_the_bump(project: Project) -> None:
    project.commit({'.python-version': '3.14.1\n',
                    'README.md': '## 1. Environment\n\n- Python 3.14.1\n'})
    link = '<a class="headerlink" href="#x">¶</a></h3>'
    page = ('<section id="python-3-15-0-final">'
            f'<h3>Library{link}<ul><li><p>gh-1: Add a &lt;b&gt; option</p>'
            '</li></ul></section>'
            '<section id="python-3-14-2-final">'
            f'<h3>Security{link}<ul><li><p>gh-2: Fix a header injection</p>'
            '</li></ul></section>')
    update = bump(project, {
        **BUILDS,
        RELEASES_URL: [{'name': 'Python 3.14.2',
                        'release_date': '2026-03-01T00:00:00Z'}],
        'https://docs.python.org/release/3.15.0/whatsnew/changelog.html':
            page})
    body = RuntimeReport(update=update, label='PyPI').render()
    assert 'by the Daily Runtime Update - PyPI workflow.  ' in body
    assert '|2026-03-01 |**Includes 1 security fix** |1 |' in body
    assert '- Security: Fix a header injection\n' in body
    assert '- Add a &lt;b> option\n' in body
    assert ('|`README.md` |`- Python 3.14.1` |`- Python 3.15.0` |'
            '**Documentation**<br />Line 3: The Environment') in body
    assert ('across 2 files (1 version pin, 1 documentation file), taking in '
            '2 releases.  ') in body
    assert 'crosses from the 3.14 series into 3.15' in body
