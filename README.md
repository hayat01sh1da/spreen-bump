[![Actions Status: CI - npm](https://github.com/hayat01sh1da/spreen-bump/workflows/CI%20-%20npm/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22CI%20-%20npm%22)
[![Actions Status: CI - PyPI](https://github.com/hayat01sh1da/spreen-bump/workflows/CI%20-%20PyPI/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22CI%20-%20PyPI%22)
[![Actions Status: CI - RubyGem](https://github.com/hayat01sh1da/spreen-bump/workflows/CI%20-%20RubyGem/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22CI%20-%20RubyGem%22)
[![Actions Status: CodeQL](https://github.com/hayat01sh1da/spreen-bump/workflows/CodeQL/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22CodeQL%22)
[![Actions Status: Daily Dependencies Update - npm](https://github.com/hayat01sh1da/spreen-bump/workflows/Daily%20Dependencies%20Update%20-%20npm/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22Daily%20Dependencies%20Update%20-%20npm%22)
[![Actions Status: Daily Dependencies Update - PyPI](https://github.com/hayat01sh1da/spreen-bump/workflows/Daily%20Dependencies%20Update%20-%20PyPI/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22Daily%20Dependencies%20Update%20-%20PyPI%22)
[![Actions Status: Daily Dependencies Update - RubyGem](https://github.com/hayat01sh1da/spreen-bump/workflows/Daily%20Dependencies%20Update%20-%20RubyGem/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22Daily%20Dependencies%20Update%20-%20RubyGem%22)
[![Actions Status: Daily README Update](https://github.com/hayat01sh1da/spreen-bump/workflows/Daily%20README%20Update/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22Daily%20README%20Update%22)
[![Actions Status: Daily Runtime Update - npm](https://github.com/hayat01sh1da/spreen-bump/workflows/Daily%20Runtime%20Update%20-%20npm/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22Daily%20Runtime%20Update%20-%20npm%22)
[![Actions Status: Daily Runtime Update - PyPI](https://github.com/hayat01sh1da/spreen-bump/workflows/Daily%20Runtime%20Update%20-%20PyPI/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22Daily%20Runtime%20Update%20-%20PyPI%22)
[![Actions Status: Daily Runtime Update - RubyGem](https://github.com/hayat01sh1da/spreen-bump/workflows/Daily%20Runtime%20Update%20-%20RubyGem/badge.svg)](https://github.com/hayat01sh1da/spreen-bump/actions?query=workflow%3A%22Daily%20Runtime%20Update%20-%20RubyGem%22)

# spreen-bump

Keeps the versions a repository pins current: the language runtime and the packages, each as its own update.  
Every update comes with a ready-made pull request description that explains what moved and why.

The tool ships as three packages, one per ecosystem, and each one looks after its own language:

|Package |Command |`runtime` |`packages` |
|:-|:-|:-|:-|
|PyPI library `spreen-bump` |`bump-python` |Python |pip libraries (`requirements.txt` / `requirements.lock`) |
|RubyGems gem `spreen-bump` |`bump-ruby` |Ruby |gems (`Gemfile` / `Gemfile.lock`) |
|npm package `spreen-bump` |`bump-node` |Node.js |npm packages (`package.json` / `pnpm-lock.yaml`) |

The commands have different names so that the packages can be installed side by side.

## 1. Origin of the Name

**stoop + preen = spreen** — dive on the outdated version, then groom every copy of it.  
spreen-bump is part of the `spreen-*` toolchain; the full legend behind the name is told in [spreen-wiki's README](https://github.com/hayat01sh1da/spreen-wiki#1-origin-of-the-name).

## 2. Quickstart

```command
$ pipx install spreen-bump
$ gem install spreen-bump
$ npm install --global spreen-bump
```

Run the commands from the repository root:

```command
$ bump-python runtime
$ bump-python packages --directory PyPI
$ bump-ruby runtime
$ bump-ruby packages --directory RubyGem
$ bump-node runtime
$ bump-node packages --directory npm
```

Add `--body PATH` to write the pull request description.  
The commands edit the working tree only; they never commit, push or open a pull request.

## 3. What Each Command Does

### 3-1. `runtime`

- Finds the newest stable release the CI setup action can install, new minor and major series included.  
  When a Dockerfile builds on the official image, the release must be on Docker Hub too.
- Rewrites every version file and every documented copy: Dockerfiles, `action.yml`, READMEs, `SECURITY.md` and, for Ruby, `Gemfile.lock`.
- Leaves `CHANGELOG.md` and `.github/workflows/` alone.

### 3-2. `packages`

- `bump-python` upgrades pip and every library to its latest version, major versions included.
- `bump-ruby` upgrades RubyGems, Bundler and every gem within its major version (minor version for 0.x gems).  
  Only `~>` pins move; major upgrades stay manual.
- `bump-node` upgrades pnpm to its latest version and every package within the range in `package.json`; major upgrades stay manual.
- Mirrors the new versions to the manifest and to the Environment section of the READMEs that document them.

`packages` installs into the active Python environment or Ruby installation, or into `node_modules`, as the CI job does.  
On your own machine, use a virtual environment or `--skip-toolchain`, which leaves pip, RubyGems, Bundler and pnpm at their installed versions.

## 4. GitHub Actions

[Runtime and Dependency Bump](https://github.com/hayat01sh1da/runtime-and-dependency-bump-action) runs the Python and Ruby commands in a workflow and opens the pull request:

```yaml
- uses: actions/checkout@v7
- uses: hayat01sh1da/runtime-and-dependency-bump-action@v0.1.0
  with:
    language: ruby # or python
    command: runtime # or packages
    pull-request: 'true'
```

Run `runtime` and `packages` in separate workflows, so that a runtime bump and routine package updates are reviewed separately.  
This repository's own [daily workflows](./.github/workflows/) are complete examples.  
The action does not run `bump-node` yet.

To call the commands from your own steps instead, use their step outputs: `changed` for both commands, plus `old` and `new` for `runtime`.  
`GH_TOKEN` raises the rate limit of the release-notes lookups and is sent to `api.github.com` only.

## 5. Development

- Common environment: WSL (Ubuntu 25.10)
- [Ruby implementation](./RubyGem/README.md) — gem sources under [./RubyGem/](./RubyGem/)
- [Python implementation](./PyPI/README.md) — package sources under [./PyPI/](./PyPI/)
- [Node.js implementation](./npm/README.md) — package sources under [./npm/](./npm/)
- Release notes live in [CHANGELOG.md](./CHANGELOG.md)
