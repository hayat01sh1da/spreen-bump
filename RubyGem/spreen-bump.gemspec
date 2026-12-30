# frozen_string_literal: true

require_relative 'lib/spreen_bump/version'

Gem::Specification.new do |spec|
  spec.name    = 'spreen-bump'
  spec.version = SpreenBump::VERSION
  spec.authors = ['hayat01sh1da']

  spec.summary     = 'Bump the Ruby runtime and the gems of a repository, with every change explained.'
  spec.description = "Spreen — the falcon's stoop, then the preen. Moves the pinned Ruby version or the gems of a " \
                     'Gemfile to their newest releases via the bump-ruby CLI, mirrors the versions to the documents ' \
                     'that mention them, and writes a pull request description that explains every change.'
  spec.homepage = 'https://github.com/hayat01sh1da/spreen-bump'
  spec.license  = 'MIT'
  spec.required_ruby_version = '>= 3.4'

  spec.metadata['homepage_uri']          = spec.homepage
  spec.metadata['source_code_uri']       = spec.homepage
  spec.metadata['changelog_uri']         = "#{spec.homepage}/blob/master/CHANGELOG.md"
  spec.metadata['bug_tracker_uri']       = "#{spec.homepage}/issues"
  spec.metadata['rubygems_mfa_required'] = 'true'

  spec.files         = Dir['exe/*', 'lib/**/*.rb', 'sig/**/*.rbs', 'README.md', 'LICENSE.txt']
  spec.bindir        = 'exe'
  spec.executables   = ['bump-ruby']
  spec.require_paths = ['lib']
end
