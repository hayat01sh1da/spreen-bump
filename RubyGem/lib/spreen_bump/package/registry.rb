# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Package
    # What RubyGems.org and GitHub say about a gem.
    class Registry
      # One GitHub release.
      Release = Data.define(
        :tag, #: String
        :url, #: String
        :date, #: String
        :body #: String
      )

      URL_KEYS = %w[source_code_uri changelog_uri homepage_uri bug_tracker_uri].freeze #: Array[String]

      # @rbs client: Client
      # @rbs return: void
      def initialize(client)
        @client = client
      end

      # @rbs name: String
      # @rbs return: String
      def url(name)
        "https://rubygems.org/gems/#{name}"
      end

      # The first sentence of the gem's summary, safe for a table cell.
      # @rbs name: String
      # @rbs return: String
      def summary(name)
        text  = info(name)['info'].to_s.gsub(/\s+/, ' ').strip.gsub('|', '\\|')
        first = text[/\A.{19,}?\.(?= )/]
        text  = first if first
        text  = "#{text[0, 197].to_s.rstrip}..." if text.length > 200
        text.empty? || text.end_with?('.') ? text : "#{text}."
      end

      # `owner/repo` on GitHub from the URLs the gem lists, source code first.
      # Empty when it is not hosted there.
      # @rbs name: String
      # @rbs return: String
      def source_repository(name)
        found = info(name).values_at(*URL_KEYS).filter_map do |url|
          url.to_s[%r{github\.com[/:]([\w.-]+/[\w.-]+)}i, 1]
        end
        found.grep_v(%r{\A(?:sponsors|orgs|apps|marketplace)/}i).first.to_s.delete_suffix('.git')
      end

      # @rbs name: String
      # @rbs return: String
      def changelog_url(name)
        info(name)['changelog_uri'].to_s
      end

      # Version => date of every release with old < version <= new, oldest first.
      # Pre-releases are skipped unless the new version is one itself.
      # @rbs name: String
      # @rbs old: String
      # @rbs new: String
      # @rbs return: Hash[String, String]
      def releases_between(name:, old:, new:)
        low  = Gem::Version.new(old)
        high = Gem::Version.new(new)
        found = published(name).select do |version, _|
          candidate = Gem::Version.new(version)
          candidate > low && candidate <= high && (!candidate.prerelease? || high.prerelease?)
        end
        { new => '' }.merge(found).sort_by { |version, _| Gem::Version.new(version) }.to_h
      end

      # Tags come in many shapes (v1.2.3, 1.2.3, rubocop-v1.2.3), so any tag that
      # ends in the version matches, preferring one that names the gem.
      # @rbs repository: String
      # @rbs name: String
      # @rbs version: String
      # @rbs return: Release?
      def github_release(repository:, name:, version:)
        releases = client.github("repos/#{repository}/releases?per_page=100")
        return unless releases.is_a?(Array)

        tag     = /(?:\A|[^0-9A-Za-z.])v?#{Regexp.escape(version)}\z/
        matches = releases.select { |release| !release['draft'] && release['tag_name'].match?(tag) }
        chosen  = matches.find { |release| release['tag_name'].downcase.include?(name.downcase) } || matches.first
        return if chosen.nil?

        Release.new(tag: chosen['tag_name'], url: chosen['html_url'],
                    date: chosen['published_at'].to_s[0, 10].to_s, body: chosen['body'].to_s)
      end

      private

      attr_reader :client #: Client

      # @rbs name: String
      # @rbs return: Hash[String, untyped]
      def info(name)
        found = client.json("https://rubygems.org/api/v1/gems/#{name}.json")
        found.is_a?(Hash) ? found : {}
      end

      # @rbs name: String
      # @rbs return: Hash[String, String]
      def published(name)
        found = client.json("https://rubygems.org/api/v1/versions/#{name}.json")
        return {} unless found.is_a?(Array)

        found.to_h { |version| [version['number'].to_s, version['created_at'].to_s[0, 10].to_s] }
      end
    end
  end
end
