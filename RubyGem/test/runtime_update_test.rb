# frozen_string_literal: true
# rbs_inline: enabled

require_relative 'test_helper'

class RuntimeUpdateTest < RepositoryTest
  BUILDS = {
    SpreenBump::Runtime::Update::BUILDS_URL => { ruby: %w[3.4.9 4.0.1 4.0.2 4.1.0 4.2.0-preview1 head] }
  }.freeze
  TAGS = SpreenBump::Runtime::Update::TAGS_URL

  def test_moves_every_copy_to_the_newest_stable_release
    commit('.ruby-version' => "4.0.1\n", 'app/.ruby-version' => "4.0.1\n",
           'app/README.md' => "- Ruby 4.0.1\r\n- Rails 4.0.1\n",
           'app/Gemfile.lock' => "RUBY VERSION\n  ruby 4.0.1\n",
           'action.yml' => %(ruby-version: "4.0.1"\n),
           'CHANGELOG.md' => "Ruby 4.0.1\n", '.github/workflows/ci.yml' => "ruby-version: 4.0.1\n")
    update = bump

    assert_equal('4.1.0', update.new)
    assert_equal(%w[4.0.2 4.1.0], update.releases)
    assert_equal("- Ruby 4.1.0\r\n- Rails 4.0.1\n", repository.read('app/README.md'))
    assert_equal("RUBY VERSION\n  ruby 4.1.0\n", repository.read('app/Gemfile.lock'))
    assert_equal(%(ruby-version: "4.1.0"\n), repository.read('action.yml'))
    assert_equal(%w[.ruby-version action.yml app/.ruby-version app/Gemfile.lock app/README.md],
                 update.changes.keys.sort)
  end

  def test_table_columns_stay_aligned
    commit('.ruby-version' => "4.0.1\n", 'SECURITY.md' => "| Ruby 4.0.1 (x)   | a |\n| Ruby             | b |\n")
    bump(SpreenBump::Runtime::Update::BUILDS_URL => { ruby: ['4.0.10'] })

    assert_equal("| Ruby 4.0.10 (x)  | a |\n| Ruby             | b |\n", repository.read('SECURITY.md'))
  end

  def test_waits_for_the_docker_image
    commit('.ruby-version' => "4.0.1\n", 'Dockerfile' => "FROM ruby:4.0.1-slim\n")
    update = bump(**BUILDS, "#{TAGS}4.1.0" => '{}', "#{TAGS}4.0.2" => '{}', "#{TAGS}4.0.2-slim" => '{}')

    assert_equal('4.0.2', update.new)
    assert_equal("FROM ruby:4.0.2-slim\n", repository.read('Dockerfile'))
    assert_match(/Skipped Ruby 4\.1\.0/, update.notices.first)
  end

  def test_up_to_date_changes_nothing
    commit('.ruby-version' => "4.1.0\n")

    refute_predicate(bump, :changed?)
    assert_equal("4.1.0\n", repository.read('.ruby-version'))
  end

  def test_failures_are_reported
    commit('README.md' => "Nothing pinned\n")

    assert_match(/No Ruby version is pinned/, assert_raises(SpreenBump::Error) { bump }.message)

    commit('.ruby-version' => "4.0.1\n")

    assert_match(/Could not read the Ruby releases/, assert_raises(SpreenBump::Error) { bump({}) }.message)
  end

  def test_report_explains_the_bump
    commit('.ruby-version' => "4.0.1\n", 'README.md' => "## 1. Environment\n\n- Ruby 4.0.1\n")
    notes = "## Changes\n\n* [Bug #1: Crash in GC - Ruby - Ruby Issue Tracking System](https://bugs.test/1)\n" \
            "* [Feature #2: Faster hashes - Ruby - Ruby Issue Tracking System](https://bugs.test/2)\nCVE-2026-1\n"
    update = bump(**BUILDS, SpreenBump::Runtime::Releases::DATES_URL => "- version: 4.0.2\n  date: 2026-03-01\n",
                            'https://api.github.com/repos/ruby/ruby/releases/tags/v4.0.2' =>
                      { tag_name: 'v4.0.2', html_url: 'https://r.test', body: notes })
    body   = SpreenBump::Runtime::Report.new(update:, label: 'RubyGem').render

    assert_includes(body, 'automatically by the Daily Runtime Update - RubyGem workflow.  ')
    assert_includes(body, '|[4.0.2](https://r.test) |2026-03-01 |**Security release** (CVE-2026-1) |2 |')
    assert_includes(body,
                    '|`README.md` |`- Ruby 4.0.1` |`- Ruby 4.1.0` |**Documentation**<br />Line 3: The Environment')
    assert_includes(body, 'across 2 files (1 version pin, 1 documentation file), taking in 2 releases.  ')
    assert_includes(body, 'crosses from the 4.0 series into 4.1')
    assert_equal(4, body.scan(/^## \d\. /).length)
  end

  private

  # @rbs responses: Hash[String, untyped]
  # @rbs return: SpreenBump::Runtime::Update
  def bump(responses = BUILDS)
    SpreenBump::Runtime::Update.new(repository:, client: FakeClient.new(responses)).tap(&:run)
  end
end
