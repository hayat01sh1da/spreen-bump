# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Package
    # The table row of one changed gem: why it is there, every release between
    # the two versions, the highlights of their notes, and links.
    class Row
      MAX_RELEASES = 10

      # @rbs entry: Entry
      # @rbs registry: Registry
      # @rbs kind: String
      # @rbs return: void
      def initialize(entry:, registry:, kind:)
        @entry    = entry
        @registry = registry
        @kind     = kind
      end

      # @rbs detailed: bool
      # @rbs return: Array[String]
      def cells(detailed: true)
        parts = ["**#{entry.what}.** #{kind}"]
        parts << registry.summary(entry.name) unless entry.requirement
        parts.concat(detailed ? details : ['_Release details skipped: too many gems changed._']) if released?
        ["[`#{entry.name}`](#{registry.url(entry.name)})", code(entry.old), code(entry.new),
         parts.reject(&:empty?).join('<br />')]
      end

      # The full notes of every release, empty when none are published.
      # @rbs return: String
      def notes
        return '' if !released? || releases.empty?

        quoted = releases.values.map do |release|
          date = " (#{release.date})" unless release.date.empty?
          "**[#{release.tag}](#{release.url})**#{date}\n\n#{ReleaseNotes.to_markdown(notes: release.body, repository:)}"
        end
        "<details>\n<summary><code>#{entry.name}</code> #{entry.old.empty? ? 'none' : entry.old} → #{entry.new}" \
          "</summary>\n\n#{quoted.join("\n")}\n</details>\n"
      end

      # @rbs return: bool
      def released?
        !entry.requirement && !entry.new.empty?
      end

      private

      attr_reader :entry #: Entry
      attr_reader :registry #: Registry
      attr_reader :kind #: String

      # @rbs version: String
      # @rbs return: String
      def code(version)
        version.empty? ? '-' : "`#{version}`"
      end

      # @rbs return: String
      def repository
        @repository ||= registry.source_repository(entry.name)
      end

      # @rbs return: Hash[String, String]
      def versions
        @versions ||= if entry.old.empty?
                        { entry.new => '' }
                      else
                        registry.releases_between(name: entry.name, old: entry.old, new: entry.new)
                      end
      end

      # The GitHub releases of the newest versions, newest first.
      # @rbs return: Hash[String, Registry::Release]
      def releases
        @releases ||= versions.keys.last(MAX_RELEASES).reverse.filter_map do |version|
          release = registry.github_release(repository:, name: entry.name, version:) unless repository.empty?
          [version, release] if release
        end.to_h
      end

      # @rbs return: Array[String]
      def details
        [release_list, *highlights, links.join(' · ')]
      end

      # @rbs return: String
      def release_list
        dated = versions.map do |version, date|
          date = releases[version]&.date.to_s if date.empty?
          date.empty? ? "`#{version}`" : "`#{version}` (#{date})"
        end
        shown = dated.length > 4 ? "#{dated.first} … #{dated.last}" : dated.join(', ')
        return "**Release:** #{shown}." if entry.old.empty?

        "**Includes #{Markdown.plural(count: dated.length, noun: 'release')}:** #{shown}."
      end

      # @rbs return: Array[String]
      def highlights
        picks = releases.values.flat_map { |release| ReleaseNotes.highlights(release.body) }.uniq
        return [missing_notes] if picks.empty?

        lines = picks.take(3)
        lines << "… and #{picks.length - 3} more in the release notes." if picks.length > 3
        ["**What's new:**", *lines.map { |line| "• #{line}" }]
      end

      # @rbs return: String
      def missing_notes
        return '' if repository.empty?

        "**What's new:** no GitHub release notes are published for " \
          "#{versions.one? ? 'this version' : 'these versions'}; see the links below."
      end

      # @rbs return: Array[String]
      def links
        release   = releases[entry.new]
        changelog = registry.changelog_url(entry.name)
        found     = [] #: Array[String]
        found << "[Release notes](#{release.url})" if release
        found << compare_link(release) if release && !entry.old.empty?
        found << "[Changelog](#{changelog})" unless changelog.empty? || changelog == release&.url
        found << "[Repository](https://github.com/#{repository})" if found.empty? && !repository.empty?
        found
      end

      # @rbs release: Registry::Release
      # @rbs return: String
      def compare_link(release)
        previous = registry.github_release(repository:, name: entry.name, version: entry.old)
        span     = "#{previous&.tag || release.tag.sub(entry.new, entry.old)}...#{release.tag}"
        "[Compare `#{span}`](https://github.com/#{repository}/compare/#{span})"
      end
    end
  end
end
