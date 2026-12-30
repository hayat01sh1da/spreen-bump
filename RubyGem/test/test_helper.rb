# frozen_string_literal: true
# rbs_inline: enabled

require 'minitest/autorun'
require 'fileutils'
require 'json'
require 'tmpdir'
require_relative '../lib/spreen_bump'

# Answers lookups from a table instead of the network.
class FakeClient < SpreenBump::Client
  # @rbs responses: Hash[String, untyped]
  # @rbs return: void
  def initialize(responses = {})
    super(token: '')
    @responses = responses
  end

  # @rbs url: String
  # @rbs return: String
  def text(url)
    response = @responses.fetch(url, '')
    response.is_a?(String) ? response : JSON.generate(response)
  end
end

# A throwaway git repository per test.
class RepositoryTest < Minitest::Test
  # @rbs return: void
  def setup
    @root = Dir.mktmpdir
    @repository = SpreenBump::Repository.new(root)
    git('init', '--quiet')
  end

  # @rbs return: void
  def teardown
    FileUtils.remove_entry(root)
  end

  private

  attr_reader :root #: String
  attr_reader :repository #: SpreenBump::Repository

  # @rbs files: Hash[String, String]
  # @rbs return: void
  def commit(files)
    files.each do |path, content|
      FileUtils.mkdir_p(File.dirname(File.join(root, path)))
      File.binwrite(File.join(root, path), content)
    end
    git('add', '--all')
    git('-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
        'commit', '--quiet', '--message', 'Fixture')
  end

  # Minitest 6 no longer ships `stub`, and plain `rake` runs on whichever
  # Minitest comes with Ruby.
  # @rbs object: Module
  # @rbs name: Symbol
  # @rbs result: untyped
  # @rbs &block: () -> untyped
  # @rbs return: untyped
  def with_stub(object, name, result)
    singleton = object.singleton_class
    singleton.alias_method(:original_of_stub, name)
    singleton.define_method(name) { |*| result }
    yield
  ensure
    singleton&.remove_method(name)
    singleton&.alias_method(name, :original_of_stub)
    singleton&.remove_method(:original_of_stub)
  end

  # @rbs *arguments: String
  # @rbs return: void
  def git(*)
    system('git', '-C', root, *, exception: true)
  end
end
