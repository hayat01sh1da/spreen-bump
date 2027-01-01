from pathlib import Path

import pytest

from conftest import FakeClient, Project
from spreen_bump import __version__, cli


def test_version(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as error:
        cli.main(['--version'])
    assert error.value.code == 0
    assert capsys.readouterr().out == f'{__version__}\n'


def test_version_matches_the_packaging_metadata() -> None:
    pyproject = Path(__file__).parents[1] / 'pyproject.toml'
    assert f'\nversion = "{__version__}"\n' in pyproject.read_text()


def test_command_is_required() -> None:
    with pytest.raises(SystemExit) as error:
        cli.main([])
    assert error.value.code == 2


def test_errors_are_one_line(
        project: Project, monkeypatch: pytest.MonkeyPatch,
        capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.chdir(project.root)
    assert cli.main(['packages']) == 1
    assert capsys.readouterr().err == 'requirements.txt was not found\n'


def test_report_only_writes_the_body_and_the_outputs(
        project: Project, monkeypatch: pytest.MonkeyPatch,
        capsys: pytest.CaptureFixture[str]) -> None:
    project.commit({'requirements.txt': 'six==1.16.0\n',
                    'requirements.lock': 'six==1.16.0\n'})
    project.write(path='requirements.lock', content='six==1.17.0\n')
    monkeypatch.chdir(project.root)
    monkeypatch.setenv('GITHUB_OUTPUT', 'outputs')
    monkeypatch.setattr(cli, 'Client', FakeClient)
    assert cli.main(['packages', '--report-only', '--body', 'body.md']) == 0
    assert capsys.readouterr().out == 'Updated requirements.lock.\n'
    assert project.read('outputs') == 'changed=true\n'
    assert '|`1.16.0` |`1.17.0` |' in (project.read('body.md') or '')
