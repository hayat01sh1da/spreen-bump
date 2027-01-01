# frozen_string_literal: true
# rbs_inline: enabled

require_relative 'test_helper'

class PackageUpdateTest < RepositoryTest
  GEMFILE = <<~GEMFILE
    source 'https://rubygems.org'

    gem 'rails', '~> 8.1.3.1'
    gem "steep", "~> 0.9.2", require: false
    gem 'pg'
  GEMFILE
  LOCK = <<~LOCK
    GEM
      remote: https://rubygems.org/
      specs:
        nokogiri (1.18.0-x86_64-linux)
          racc (~> 1.4)
        pg (1.5.0)
        racc (1.8.0)
        rails (8.1.3.1)
          nokogiri (>= 1.8.5)
        steep (0.9.2)

    DEPENDENCIES
      pg
      rails (~> 8.1.3.1)
      steep (~> 0.9.2)

    BUNDLED WITH
      4.1.0.beta1
  LOCK
  README = "## 1. Environment\n\n- Rails 8.1.3.1\n- Gemfile 4.1.0.beta1\n- Bundler 4.1.0.beta1  \n- Docker 28.x\n\n" \
           "## 2. Notes\n\n- rails 8.1.3.1\n"

  def setup
    super
    commit('app/Gemfile' => GEMFILE, 'app/Gemfile.lock' => LOCK, 'app/README.md' => README,
           'other/README.md' => README)
    @update = SpreenBump::Package::Update.new(repository:, directory: 'app')
  end

  def test_relaxes_pins_to_the_major_version
    update.relax_pins

    assert_includes(repository.read('app/Gemfile'),
                    "gem 'rails', '~> 8.0'\ngem \"steep\", \"~> 0.9.0\", require: false\ngem 'pg'\n")
  end

  def test_run_updates_pins_and_documents
    updated = LOCK.sub('rails (8.1.3.1)', 'rails (8.2.0)').sub('4.1.0.beta1', '4.1.4')
    log     = with_fake_commands(updated) { update.run }

    assert_equal(['gem update --system', 'gem install bundler', 'bundle update --bundler', 'bundle update --all',
                  'bundle lock --add-checksums'], log)
    assert_predicate(update, :changed?)
    assert_includes(repository.read('app/Gemfile'), "gem 'rails', '~> 8.2.0'\ngem \"steep\", \"~> 0.9.2\"")
    assert_equal(README.sub('8.1.3.1', '8.2.0').gsub('4.1.0.beta1', '4.1.4'), repository.read('app/README.md'))
    assert_equal(README, repository.read('other/README.md'))
  end

  def test_run_can_skip_the_toolchain
    assert_equal(['bundle update --all', 'bundle lock --add-checksums'],
                 with_fake_commands(LOCK) { update.run(skip_toolchain: true) })
    refute_predicate(update, :changed?)
  end

  def test_failure_restores_the_manifest
    with_fake_commands(LOCK, status: 1) do
      assert_match(/`bundle update --all` failed/,
                   assert_raises(SpreenBump::Error) { update.run(skip_toolchain: true) }.message)
    end

    assert_equal(GEMFILE, repository.read('app/Gemfile'))
  end

  def test_directory_must_hold_a_bundle_inside_the_repository
    ['..', '/tmp', 'other'].each do |directory|
      assert_raises(SpreenBump::Error) { SpreenBump::Package::Update.new(repository:, directory:) }
    end
  end

  def test_report_explains_every_change
    changes = { 'rails (8.1.3.1)' => 'rails (8.2.0)', '1.18.0-x86' => '1.18.1-x86',
                "racc (1.8.0)\n" => "racc (2.0.0)\n", 'steep (~> 0.9.2)' => 'steep (~> 0.9)' }
    repository.write(path: 'app/Gemfile.lock', content: changes.reduce(LOCK) { |lock, (old, new)| lock.sub(old, new) })
    registry = SpreenBump::Package::Registry.new(FakeClient.new(rails_responses))
    body = SpreenBump::Package::Report.new(update:, registry:, label: 'Rails').render

    assert_includes(body, '|[`nokogiri`](https://rubygems.org/gems/nokogiri) |`1.18.0` |`1.18.1` |' \
                          '**Patch-level update.** Transitive dependency, required by `rails`.')
    assert_includes(body, '**Minor-level update.** Direct dependency declared in `Gemfile`.' \
                          '<br />Full-stack web framework.<br />' \
                          '**Includes 2 releases:** `8.1.4` (2026-01-01), `8.2.0` (2026-02-01).' \
                          "<br />**What's new:**<br />• Add typed params")
    assert_includes(body, '[Compare `v8.1.3.1...v8.2.0`](https://github.com/rails/rails/compare/v8.1.3.1...v8.2.0)')
    assert_includes(body, '|`~> 0.9.2` |`~> 0.9` |**Version requirement update.**')
    assert_includes(body, "  n1 --> n2\n  n3 --> n1\n")
    assert_includes(body, 'x-axis ["Major", "Minor", "Patch", "Requirement"]')
    assert_includes(body, '<summary><code>rails</code> 8.1.3.1 → 8.2.0</summary>')
  end

  def test_report_without_changes
    body = SpreenBump::Package::Report.new(update:, registry: SpreenBump::Package::Registry.new(FakeClient.new),
                                           label: 'Rails').render

    assert_includes(body, 'No dependency changes detected')
    refute_includes(body, 'mermaid')
  end

  private

  attr_reader :update #: SpreenBump::Package::Update

  # @rbs return: Hash[String, untyped]
  def rails_responses
    versions = { '8.1.4' => '2026-01-01', '8.2.0.rc1' => '2026-01-15', '8.2.0' => '2026-02-01',
                 '8.3.0' => '2026-03-01' }
    { 'https://rubygems.org/api/v1/gems/rails.json' =>
        { info: 'Full-stack web framework. Loved by many.', source_code_uri: 'https://github.com/rails/rails/tree/v8' },
      'https://rubygems.org/api/v1/versions/rails.json' =>
        versions.map { |number, date| { number:, created_at: "#{date}T00:00:00Z" } },
      'https://api.github.com/repos/rails/rails/releases?per_page=100' =>
        [{ tag_name: 'v8.2.0', html_url: 'https://r.test/8.2.0', published_at: '2026-02-01', draft: false,
           body: "* Add typed params by @dhh in https://github.com/rails/rails/pull/1\n" }] }
  end

  # Puts `gem` and `bundle` stand-ins on PATH that log their arguments and
  # install the given lockfile.
  # @rbs lock: String
  # @rbs status: Integer
  # @rbs &block: () -> void
  # @rbs return: Array[String]
  def with_fake_commands(lock, status: 0, &)
    Dir.mktmpdir do |bin|
      File.write(File.join(bin, 'lock'), lock)
      %w[gem bundle].each do |name|
        File.write(File.join(bin, name),
                   "#!/bin/sh\necho \"#{name} $*\" >> '#{bin}/log'\ncp '#{bin}/lock' Gemfile.lock\nexit #{status}\n")
        File.chmod(0o755, File.join(bin, name))
      end
      environment = { 'PATH' => "#{bin}:#{ENV.fetch('PATH')}" }
      with_stub(Bundler, :original_env, environment) { capture_io(&) } # steep:ignore UnknownConstant
      File.readlines(File.join(bin, 'log'), chomp: true)
    end
  end
end
