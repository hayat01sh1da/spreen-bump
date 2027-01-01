# frozen_string_literal: true
# rbs_inline: enabled

require 'open3'

module SpreenBump
  # The git working tree the updates run in.
  class Repository
    attr_reader :root #: String

    # @rbs root: String
    # @rbs return: void
    def initialize(root = '.')
      @root = root
    end

    # @rbs *pathspecs: String
    # @rbs return: Array[String]
    def tracked_files(*pathspecs)
      list('ls-files', '-z', '--', *pathspecs)
    end

    # Tracked files plus the ones not committed yet; .gitignore is honoured,
    # so node_modules and vendor stay out.
    # @rbs *pathspecs: String
    # @rbs return: Array[String]
    def visible_files(*pathspecs)
      list('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', *pathspecs).uniq.sort
    end

    # The content of the file at HEAD, empty when it is not there.
    # @rbs path: String
    # @rbs return: String
    def committed(path)
      output, _error, status = Open3.capture3('git', '-C', root, 'show', "HEAD:./#{path}", binmode: true)
      status.success? ? output.force_encoding(Encoding::UTF_8) : ''
    end

    # The text of the file, nil when it is missing, binary or not UTF-8.
    # @rbs path: String
    # @rbs return: String?
    def read(path)
      full = File.join(root, path)
      return unless File.file?(full)

      content = File.binread(full).force_encoding(Encoding::UTF_8)
      content if content.valid_encoding? && !content.include?("\0")
    end

    # @rbs path: String
    # @rbs content: String
    # @rbs return: void
    def write(path:, content:)
      File.binwrite(File.join(root, path), content)
    end

    private

    # @rbs *arguments: String
    # @rbs return: Array[String]
    def list(*)
      output, error, status = Open3.capture3('git', '-C', root, *, binmode: true)
      raise Error, error.strip unless status.success?

      output.force_encoding(Encoding::UTF_8).split("\0")
    end
  end
end
