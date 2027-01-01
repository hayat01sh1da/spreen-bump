## 1. Environment

- Ruby 4.1.0
- Gemfile 4.1.4
- Bundler 4.1.4

## 2. Installation

```command
$ gem install spreen-bump
```

For development, install the dependencies via Gemfile and Bundler:

```command
$ bundle install
$ bundle lock --add-checksums
```

## 3. Execution

Run the commands from the repository root.  
`runtime` bumps the pinned Ruby version and every documented copy of it:

```command
$ bump-ruby runtime --body pr_body.md
Bumped Ruby 4.0.1 -> 4.1.0 in:
  .ruby-version
  RubyGem/.ruby-version
  RubyGem/README.md
  SECURITY.md
```

`packages` updates RubyGems, Bundler and the gems of a `Gemfile`:

```command
$ bump-ruby packages --directory RubyGem --body pr_body.md
```

Signatures are refreshed with `rbs collection update` when the directory holds an `rbs_collection.yaml`.

|Option |Description |
|:-|:-|
|`--body PATH` |Write the pull request description to PATH |
|`--label LABEL` |Ecosystem in the workflow name the description quotes |
|`--directory DIR` |`packages`: directory that holds the `Gemfile` (default: `.`) |
|`--skip-toolchain` |`packages`: leave RubyGems and Bundler as installed |
|`--report-only` |`packages`: describe the changes already in the working tree without installing anything |

As a library:

```ruby
require 'spreen_bump' # or require 'spreen-bump'

update = SpreenBump::Runtime::Update.new(repository: SpreenBump::Repository.new('.'), client: SpreenBump::Client.new)
update.run
puts update.old, update.new, update.changes.keys if update.changed?
```

## 4. Unit Test

```command
$ bundle exec rake
```

## 5. Static Code Analysis

```command
$ bundle exec rubocop
```

## 6. Type Checks

```command
$ bundle exec rbs-inline --output sig/generated/ .
$ bundle exec steep check
```

## 7. Build

```command
$ gem build spreen-bump.gemspec
$ gem install ./spreen-bump-2.0.0.gem
```
