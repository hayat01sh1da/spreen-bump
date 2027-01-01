# frozen_string_literal: true
# rbs_inline: enabled

require_relative 'test_helper'

class CLITest < RepositoryTest
  LOCK = "GEM\n  specs:\n    rake (13.0.0)\n\nBUNDLED WITH\n  4.1.4\n"

  def test_version_and_help
    assert_equal([0, "#{SpreenBump::VERSION}\n", ''], start('--version'))
    assert_match(/Usage: bump-ruby \(runtime \| packages\)/, start('--help')[1])
  end

  def test_command_is_required
    assert_equal([1, '', "Specify a command: runtime or packages\n"], start)
    assert_equal([1, '', "Specify a command: runtime or packages\n"], start('gems'))
    assert_equal([1, '', "Unexpected arguments: extra\n"], start('runtime', 'extra'))
    assert_match(/invalid option/, start('--nope').last)
  end

  def test_errors_are_one_line
    commit('README.md' => "Nothing here\n")

    assert_equal([1, '', "Gemfile was not found\n"], start('packages'))
  end

  def test_report_only_writes_the_body_and_the_outputs
    commit('Gemfile' => "gem 'rake', '~> 13.0.0'\n", 'Gemfile.lock' => LOCK)
    repository.write(path: 'Gemfile.lock', content: LOCK.sub('13.0.0', '13.1.0'))
    outputs = File.join(root, 'outputs')
    ENV['GITHUB_OUTPUT'] = outputs
    status, out, = with_stub(SpreenBump::Client, :new, FakeClient.new) do
      start('packages', '--report-only', '--body', 'body.md')
    end

    assert_equal([0, "Updated Gemfile.lock.\n"], [status, out])
    assert_equal("changed=true\n", File.read(outputs))
    assert_includes(File.read(File.join(root, 'body.md')), '|`13.0.0` |`13.1.0` |')
  ensure
    ENV.delete('GITHUB_OUTPUT')
  end

  private

  # @rbs *arguments: String
  # @rbs return: [Integer, String, String]
  def start(*arguments)
    status = 1
    out, err = capture_io { Dir.chdir(root) { status = SpreenBump::CLI.start(arguments) } }
    [status, out, err]
  end
end
