# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).  
One repository hosts three packages, so releases are tagged per ecosystem (`ruby-vX.Y.Z` for the RubyGems gem, `python-vX.Y.Z` for the PyPI library, `npm-vX.Y.Z` for the npm package).

## [2.0.0] - 2027-01-02

The second major release of the RubyGems gem, the PyPI library and the npm package. Existing commands keep working. Library methods with several arguments now take them by name, which breaks some existing calls.

### 1. Changed

- **Breaking (library):** methods with more than one argument take all of them by name, so that a call says what each value is. The commands and their options are unchanged.
  - RubyGems: `SpreenBump::Runtime::Update.new(repository:, client:)`, `SpreenBump::Package::Update.new(repository:, directory:)`, and both `Report.new(update:, …, label:)`.
  - PyPI: `RuntimeUpdate(repository=…, client=…)`, `PackageUpdate(repository=…, directory=…, python=…)`, and the two reports likewise.
  - npm: `new RuntimeUpdate({ repository, client })`, `new PackageUpdate({ repository, directory, io })`, `renderRuntimeReport({ update, label })`, `renderPackageReport({ update, registry, label })` and `CLI.start({ argv, client })`.
  - All three: the methods of `Repository`, `Client` and `Registry` with several arguments, such as `Repository#write`.

## [1.0.0] (RubyGem and PyPI) - 2026-12-31

The first stable release of the RubyGems gem and the PyPI library, next to the npm package 1.0.0. Their code is the same as in 0.1.1.

### 1. Changed

- The commands, their options and the public API are stable: a breaking change comes with a new major version only.
- PyPI lists the library as `Production/Stable` instead of `Beta`.

## [1.0.0] (npm) - 2026-12-31

The first release of the npm package. The RubyGems gem and the PyPI library are unchanged.

### 1. Added

- `bump-node`: `runtime` bumps the pinned Node.js version and its documented copies, and `packages` updates pnpm and the npm packages of a `package.json`.
- A library with type definitions, published as ES modules for Node.js 22.18 or later. It has no runtime dependencies.
- Release automation: `.github/workflows/release--npm.yml` publishes on `npm-v*` tags through npm trusted publishing, with the OIDC grant isolated in an `npm`-environment publish job.

## [0.1.1] - 2026-12-31

### 1. Security

- Release notes written to exhaust the regular expressions no longer stall `bump-python` or `bump-ruby`.
- An HTML comment that spans several lines of the release notes is left out, so that it can no longer hide the rest of the pull request description.

## [0.1.0] - 2026-12-31

The first release of both packages.

### 1. Added

- `bump-python` (PyPI): `runtime` bumps the pinned Python version and its documented copies, and `packages` updates the pip libraries of a `requirements.txt`.
- `bump-ruby` (RubyGems): `runtime` bumps the pinned Ruby version and its documented copies, and `packages` updates the gems of a `Gemfile`.
- `--body` writes a pull request description with the changes, release notes and dependency graph.

### 2. Changed

Compared with the shell scripts the packages replace (`runtime_update.sh`, `dependency_report.sh` and `release_notes.sh`):

- READMEs that document a pre-release (`Bundler 4.1.0.beta1`) follow the lockfile again.
- Python changelog entries keep text in angle brackets, such as `<module>`.
- Headings in quoted release notes keep their line break.
- "Required by" lists only libraries of the project, not everything installed next to it.
- A failed lookup of the available runtime releases fails the run instead of reporting that nothing is newer.
- A failed gem update restores the `Gemfile` and the `Gemfile.lock`.
