# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Runtime
    # Finds the newest stable release ruby/setup-ruby can install, new minor and
    # major series included, and moves the version files together with every
    # human-facing copy: Dockerfile images and ARGs, the `RUBY VERSION` section
    # of each Gemfile.lock, README.md, SECURITY.md and package.json descriptions.
    # CHANGELOG.md keeps its history, and .github/workflows/ is left alone
    # because GITHUB_TOKEN cannot push workflow changes.
    class Update
      # One rewritten line.
      Change = Data.define(
        :line, #: Integer
        :before, #: String
        :after #: String
      )

      VERSION_FILE = '.ruby-version'
      BUILDS_URL   = 'https://raw.githubusercontent.com/ruby/setup-ruby/v1/ruby-builder-versions.json'
      TAGS_URL     = 'https://hub.docker.com/v2/repositories/library/ruby/tags/'

      STABLE     = /\A\d+\.\d+\.\d+\z/
      IMAGE      = /\bruby:[0-9$]|\bRUBY_VERSION=/
      ACTION_PIN = /^ *ruby-version: *["']?([0-9.]+)/
      # Text that precedes a Ruby version wherever it is documented or pinned.
      PREFIXES   = /\b[Rr]uby[ :]|\bruby-version: ["']?|\bRUBY_VERSION=/

      attr_reader :client #: Client
      attr_reader :old #: String
      attr_reader :new #: String
      attr_reader :notices #: Array[String]
      attr_reader :changes #: Hash[String, Array[Change]]

      # @rbs repository: Repository
      # @rbs client: Client
      # @rbs return: void
      def initialize(repository:, client:)
        @repository = repository
        @client     = client
        @old        = pinned_version
        @new        = old
        @notices    = [] #: Array[String]
        @changes    = {} #: Hash[String, Array[Change]]
      end

      # @rbs return: void
      def run
        @new = newest_version
        candidate_files.each { |path| rewrite(path) } if changed?
      end

      # @rbs return: bool
      def changed?
        new != old
      end

      # Every release the bump takes in: old < version <= new, oldest first.
      # @rbs return: Array[String]
      def releases
        range = Gem::Version.new(old)..Gem::Version.new(new)
        [*installable_versions, new].uniq.select { |version| version != old && range.cover?(Gem::Version.new(version)) }
                                    .sort_by { |version| Gem::Version.new(version) }
      end

      # Replaces the version after each known prefix. In a markdown table row the
      # padding before the next `|` absorbs the change in length, so the columns
      # stay aligned.
      # @rbs line: String
      # @rbs return: String
      def replace_version(line)
        version = /(#{PREFIXES})#{Regexp.escape(old)}(?![0-9])/
        if line.match?(/\A\s*\|/)
          line = line.gsub(/#{version}([^|]*?)( *)\|/) do
            "#{::Regexp.last_match(1)}#{new}#{::Regexp.last_match(2)}#{pad(::Regexp.last_match(3).to_s)}|"
          end
        end
        line.gsub(version) { "#{::Regexp.last_match(1)}#{new}" }
      end

      private

      attr_reader :repository #: Repository

      # A composite action pins its runtime in action.yml instead of a version
      # file.
      # @rbs return: String
      def pinned_version
        version = repository.read(VERSION_FILE)&.strip || repository.read('action.yml').to_s[ACTION_PIN, 1]
        if version.nil?
          raise Error, "No Ruby version is pinned: neither #{VERSION_FILE} nor a ruby-version in action.yml was found"
        end
        raise Error, "Unsupported Ruby version pin: #{version.inspect}" unless version.match?(STABLE)

        version
      end

      # @rbs return: Array[String]
      def installable_versions
        @installable_versions ||= begin
          builds = client.json(BUILDS_URL)
          raise Error, "Could not read the Ruby releases from #{BUILDS_URL}" unless builds.is_a?(Hash)

          Array(builds['ruby']).grep(STABLE)
        end
      end

      # @rbs return: String
      def newest_version
        newer = installable_versions.select { |version| Gem::Version.new(version) > Gem::Version.new(old) }
        newer.sort_by { |version| Gem::Version.new(version) }.reverse.find { |version| usable?(version) } || old
      end

      # @rbs version: String
      # @rbs return: bool
      def usable?(version)
        return true if !needs_image? || image_published?(version)

        notices << "Skipped Ruby #{version}: ruby:#{version} and ruby:#{version}-slim are not both available on " \
                   'Docker Hub yet.'
        false
      end

      # @rbs return: bool
      def needs_image?
        repository.tracked_files('*Dockerfile*').any? { |path| repository.read(path).to_s.match?(IMAGE) }
      end

      # A failed lookup counts as unpublished: the next daily run tries again.
      # @rbs version: String
      # @rbs return: bool
      def image_published?(version)
        [version, "#{version}-slim"].all? { |tag| client.exists?("#{TAGS_URL}#{tag}") }
      end

      # @rbs return: Array[String]
      def candidate_files
        repository.tracked_files.reject do |path|
          next false if File.basename(path) == 'Gemfile.lock'

          path.start_with?('.github/workflows/') || File.basename(path) == 'CHANGELOG.md' ||
            path.end_with?('.lock', '-lock.json', '-lock.yaml')
        end
      end

      # @rbs path: String
      # @rbs return: void
      def rewrite(path)
        content = repository.read(path)
        return unless content&.include?(old)

        before = content.split("\n", -1)
        after  = before.map { |line| File.basename(path) == VERSION_FILE ? replace_pin(line) : replace_version(line) }
        return if before == after

        repository.write(path:, content: after.join("\n"))
        changes[path] = before.zip(after).each_with_index.filter_map do |(was, now), index|
          Change.new(line: index + 1, before: was, after: now.to_s) unless was == now
        end
      end

      # @rbs line: String
      # @rbs return: String
      def replace_pin(line)
        line.sub(/(?<![\d.])#{Regexp.escape(old)}(?![\d.])/, new)
      end

      # @rbs padding: String
      # @rbs return: String
      def pad(padding)
        width = padding.length - (new.length - old.length)
        padding.empty? || width < 1 ? padding : ' ' * width
      end
    end
  end
end
