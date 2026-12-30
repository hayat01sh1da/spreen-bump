# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Package
    # The parts of a Gemfile.lock an update report needs.
    class Lockfile
      SOURCES = ['GEM', 'PATH', 'GIT', 'PLUGIN SOURCE'].freeze #: Array[String]

      attr_reader :versions #: Hash[String, String]
      attr_reader :requirements #: Hash[String, String]
      attr_reader :requirers #: Hash[String, Array[String]]
      attr_reader :bundler #: String?

      # @rbs content: String
      # @rbs return: void
      def initialize(content)
        @versions     = {} #: Hash[String, String]
        @requirements = {} #: Hash[String, String]
        @requirers    = Hash.new { |hash, name| hash[name] = [] } #: Hash[String, Array[String]]
        sections(content).each do |title, lines|
          parse_source(lines) if SOURCES.include?(title)
          parse_requirements(lines) if title == 'DEPENDENCIES'
          @bundler = lines.first.to_s.strip if title == 'BUNDLED WITH'
        end
        requirers.each_value(&:uniq!)
      end

      private

      # @rbs content: String
      # @rbs return: Array[[String, Array[String]]]
      def sections(content)
        content.delete("\r").split(/\n{2,}/).map do |section|
          title, *lines = section.strip.lines(chomp: true)
          [title.to_s, lines]
        end
      end

      # A gem sits at four spaces and each of its dependencies at six. The
      # platform of a native gem (`nokogiri (1.18.0-x86_64-linux)`) is dropped.
      # @rbs lines: Array[String]
      # @rbs return: void
      def parse_source(lines)
        gem_name = ''
        lines.each do |line|
          case line
          when /\A {4}(\S+) \((\d[^)-]*)(?:-[^)]*)?\)\z/
            gem_name = ::Regexp.last_match(1).to_s
            versions[gem_name] = ::Regexp.last_match(2).to_s
          when /\A {6}([^\s!]+)/
            requirers[::Regexp.last_match(1).to_s] << gem_name
          end
        end
      end

      # @rbs lines: Array[String]
      # @rbs return: void
      def parse_requirements(lines)
        lines.each do |line|
          if line =~ /\A {2}(\S+) \(([^)]+)\)!?\z/
            requirements[::Regexp.last_match(1).to_s] =
              ::Regexp.last_match(2).to_s
          end
        end
      end
    end
  end
end
