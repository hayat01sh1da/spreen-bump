"""Command line interface behind the `bump-python` executable:
`bump-python runtime` and `bump-python packages`."""

import argparse
import os
import sys

from .client import Client
from .error import BumpError
from .package.report import PackageReport
from .package.update import PackageUpdate
from .package.registry import Registry
from .repository import Repository
from .runtime.report import RuntimeReport
from .runtime.update import RuntimeUpdate
from .version import __version__


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog='bump-python',
        description='Bump the Python runtime or the pip libraries of a '
                    'repository. Run it from the repository root.')
    parser.add_argument('--version', action='version', version=__version__)
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument(
        '--body', metavar='PATH',
        help='Write the pull request description to PATH')
    common.add_argument(
        '--label', default='Python',
        help='Ecosystem in the workflow name the description quotes '
             '(default: Python)')
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser(
        'runtime', parents=[common],
        help='Bump the pinned Python version and its documented copies')
    packages = commands.add_parser(
        'packages', parents=[common],
        help='Upgrade the libraries in requirements.txt')
    packages.add_argument(
        '--directory', default='.', metavar='DIR',
        help='Directory that holds requirements.txt (default: .)')
    packages.add_argument(
        '--python', metavar='PATH',
        help='Interpreter whose environment is upgraded '
             '(default: python on PATH)')
    packages.add_argument(
        '--skip-toolchain', action='store_true',
        help='Leave pip itself at its installed version')
    packages.add_argument(
        '--report-only', action='store_true',
        help='Describe the changes already in the working tree without '
             'installing anything')
    return parser


def _write_outputs(**outputs: str) -> None:
    """Step outputs for the workflow that opens the pull request."""
    path = os.environ.get('GITHUB_OUTPUT')
    if path:
        with open(path, 'a', encoding='utf-8') as file:
            file.writelines(f'{k}={v}\n' for k, v in outputs.items())


def _write_body(path: str | None, body: str) -> None:
    if path:
        with open(path, 'w', encoding='utf-8', newline='\n') as file:
            file.write(body)


def _runtime(args: argparse.Namespace) -> None:
    update = RuntimeUpdate(repository=Repository(), client=Client())
    changed = update.run()
    for notice in update.notices:
        print(f'::notice::{notice}')
    if changed:
        print(f'Bumped Python {update.old} -> {update.new} in:')
        for path in update.changes:
            print(f'  {path}')
        if args.body:
            report = RuntimeReport(update=update, label=args.label)
            _write_body(args.body, report.render())
    else:
        print(f'No newer Python release to bump {update.old} to.')
    _write_outputs(changed=str(changed).lower(), old=update.old,
                   new=update.new)


def _packages(args: argparse.Namespace) -> None:
    update = PackageUpdate(
        repository=Repository(), directory=args.directory, python=args.python)
    changed = update.changed if args.report_only \
        else update.run(skip_toolchain=args.skip_toolchain)
    for path in update.mirrored:
        print(f'Mirrored the updated versions to {path}')
    if args.body:
        report = PackageReport(
            update=update, registry=Registry(Client()), label=args.label)
        _write_body(args.body, report.render())
    print(f'Updated {update.lockfile}.' if changed
          else 'No dependency changes detected.')
    _write_outputs(changed=str(changed or bool(update.mirrored)).lower())


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    try:
        {'runtime': _runtime, 'packages': _packages}[args.command](args)
    except BumpError as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
