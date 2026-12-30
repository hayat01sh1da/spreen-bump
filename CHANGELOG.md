# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).  
One repository hosts two packages, so releases are tagged per ecosystem (`ruby-vX.Y.Z` for the RubyGems gem, `python-vX.Y.Z` for the PyPI library).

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
