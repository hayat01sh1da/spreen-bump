## 1. Environment

- Python 3.15.3
- pip 26.3.1

## 2. Installation

```command
$ pipx install spreen-bump
```

For development, install the dependencies via requirements.txt:

```command
$ pip install -r requirements.txt
```

## 3. Execution

Run the commands from the repository root.  
`runtime` bumps the pinned Python version and every documented copy of it:

```command
$ bump-python runtime --body pr_body.md
Bumped Python 3.15.1 -> 3.15.3 in:
  .python-version
  PyPI/.python-version
  PyPI/README.md
  SECURITY.md
```

`packages` upgrades pip and the libraries in `requirements.txt`, and regenerates `requirements.lock`:

```command
$ bump-python packages --directory PyPI --body pr_body.md
```

It installs into the environment of the `python` on PATH, so activate a virtual environment first when you run it locally.

|Option |Description |
|:-|:-|
|`--body PATH` |Write the pull request description to PATH |
|`--label LABEL` |Ecosystem in the workflow name the description quotes |
|`--directory DIR` |`packages`: directory that holds the `requirements.txt` (default: `.`) |
|`--skip-toolchain` |`packages`: leave pip as installed |
|`--report-only` |`packages`: describe the changes already in the working tree without installing anything |
|`--python PATH` |`packages`: interpreter whose environment is upgraded (default: `python` on PATH) |

As a library:

```python
from spreen_bump import RuntimeUpdate
from spreen_bump.client import Client
from spreen_bump.repository import Repository

update = RuntimeUpdate(repository=Repository('.'), client=Client())
if update.run():
    print(update.old, update.new, list(update.changes))
```

## 4. Unit Test

```command
$ pytest
```

## 5. Static Code Analysis

```command
$ flake8 .
```

## 6. Type Checks

```command
$ mypy .
```

## 7. Build

```command
$ python -m build
$ pipx install ./dist/spreen_bump-1.0.0-py3-none-any.whl
```
