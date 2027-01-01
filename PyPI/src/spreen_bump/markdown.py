"""Markdown fragments shared by the two pull request descriptions."""

import os


def table(*, headings: list[str], rows: list[list[str]]) -> str:
    lines = ['|' + ' |'.join(cells) + ' |\n' for cells in [headings, *rows]]
    lines.insert(1, '|' + ':-|' * len(headings) + '\n')
    return ''.join(lines)


def mermaid(chart: str) -> str:
    return f'```mermaid\n{chart}```\n'


def code_list(names: list[str]) -> str:
    """Joins the names as `a`, `b` and `c`."""
    quoted = [f'`{name}`' for name in names]
    if len(quoted) < 2:
        return ''.join(quoted)
    return ', '.join(quoted[:-1]) + ' and ' + quoted[-1]


def plural(*, count: int, noun: str) -> str:
    return f'{count} {noun}' + ('' if count == 1 else 's')


def bar_chart(*, counts: list[tuple[str, int]], unit: str,
              horizontal: bool = False) -> str:
    labels = ', '.join(
        '"' + label.replace('"', '') + '"' for label, _ in counts)
    values = ', '.join(str(count) for _, count in counts)
    highest = max([count for _, count in counts], default=1)
    return ('xychart-beta' + (' horizontal' if horizontal else '') + '\n'
            f'  x-axis [{labels}]\n'
            f'  y-axis "{unit}" 0 --> {highest}\n'
            f'  bar [{values}]\n')


def workflow_run_link(workflow: str) -> str:
    """A list item for the current run, empty outside GitHub Actions."""
    server = os.environ.get('GITHUB_SERVER_URL', 'https://github.com')
    repository = os.environ.get('GITHUB_REPOSITORY', '')
    run_id = os.environ.get('GITHUB_RUN_ID', '')
    if not run_id:
        return ''
    return (f'- [{workflow} workflow run]'
            f'({server}/{repository}/actions/runs/{run_id})\n')
