# frozen_string_literal: true
# rbs_inline: enabled

require 'date'
require 'yaml'

module SpreenBump
  module Runtime
    # What changed in Ruby itself: every release a runtime bump takes in.
    class Releases
      # One Ruby release with the changes its notes list.
      Release = Data.define(
        :version, #: String
        :url, #: String
        :date, #: String
        :body, #: String
        :entries #: Array[String]
      )

      DATES_URL      = 'https://raw.githubusercontent.com/ruby/www.ruby-lang.org/master/_data/releases.yml'
      MAX_HIGHLIGHTS = 8

      KINDS = {
        /\ABug #/ => 'Bug fixes',
        /\AFeature #/ => 'Features',
        /\AMisc #/ => 'Misc',
        /bump/i => 'Bundled gems and libraries'
      }.freeze #: Hash[Regexp, String]

      # @rbs update: Update
      # @rbs return: void
      def initialize(update)
        @update = update
      end

      # @rbs return: Integer
      def count
        releases.length
      end

      # @rbs return: String
      def render
        [table, highlights, histogram, notes].reject(&:empty?).join("\n")
      end

      private

      attr_reader :update #: Update

      # @rbs return: Array[Release]
      def releases
        @releases ||= update.releases.map { |version| look_up(version) }
      end

      # Tags read `v3_4_1` up to Ruby 3 and `v4.0.0` from Ruby 4 on.
      # @rbs version: String
      # @rbs return: Release
      def look_up(version)
        tags    = ["v#{version}", "v#{version.tr('.', '_')}"]
        tags    = tags.reverse if version.to_i < 4
        release = tags.lazy.map { |tag| update.client.github("repos/ruby/ruby/releases/tags/#{tag}") }
                      .find { |found| found.is_a?(Hash) && found['tag_name'] } || {} #: Hash[String, untyped]
        body    = release['body'].to_s
        url     = release['html_url'] || "https://github.com/ruby/ruby/releases/tag/#{tags.first}"
        Release.new(version:, url:, date: dates.fetch(version, '-'), body:, entries: parse_entries(body))
      end

      # @rbs return: Hash[String, String]
      def dates
        @dates ||= begin
          parsed = YAML.safe_load(update.client.text(DATES_URL), permitted_classes: [Date]) || []
          parsed.to_h { |release| [release['version'].to_s, release['date'].to_s] }
        rescue Psych::Exception
          {}
        end
      end

      # Patch releases list their fixes as
      # `* [Bug #n: title - Ruby - Ruby Issue Tracking System](url)`.
      # @rbs body: String
      # @rbs return: Array[String]
      def parse_entries(body)
        body.delete("\r").scan(/^\* \[(.+?)\]\([^)]*\)\s*$/).map do |match|
          Array(match).first.to_s.delete_suffix(' - Ruby - Ruby Issue Tracking System')
                      .sub(/(?: by [\w-]+)? · Pull Request #\d+.*\z/, '')
        end
      end

      # @rbs return: String
      def table
        rows = releases.map do |release|
          ["[#{release.version}](#{release.url})", release.date, kind(release), release.entries.length.to_s]
        end
        Markdown.table(headings: ['Release', 'Date', 'Kind', 'Listed changes'], rows:)
      end

      # @rbs release: Release
      # @rbs return: String
      def kind(release)
        vulnerabilities = release.body.scan(/CVE-\d+-\d+/).uniq.sort
        if vulnerabilities.any?
          "**Security release** (#{vulnerabilities.join(', ')})"
        elsif release.version.end_with?('.0')
          "**First release of the #{release.version.rpartition('.').first} series**"
        else
          'Bug-fix release'
        end
      end

      # @rbs return: String
      def highlights
        picks = ReleaseNotes.highlights(releases.flat_map(&:entries).map { |entry| "- #{entry}" }.join("\n"))
        return '' if picks.empty?

        hidden = picks.length - MAX_HIGHLIGHTS
        lines  = picks.take(MAX_HIGHLIGHTS)
        lines << "… and #{hidden} more in the release notes." if hidden.positive?
        "What's new:\n\n#{lines.map { |line| "- #{line}\n" }.join}"
      end

      # @rbs return: String
      def histogram
        counts = releases.flat_map(&:entries).map { |entry| entry_kind(entry) }.tally
        return '' if counts.length < 2

        ranked = counts.sort_by { |title, count| [-count, title] }
        "Changes by kind:\n\n#{Markdown.mermaid(Markdown.bar_chart(counts: ranked, unit: 'Changes', horizontal: true))}"
      end

      # @rbs entry: String
      # @rbs return: String
      def entry_kind(entry)
        KINDS.find { |pattern, _| entry.match?(pattern) }&.last || 'Other pull requests'
      end

      # @rbs return: String
      def notes
        quoted = releases.reject { |release| release.body.empty? }.map do |release|
          "**[#{release.version}](#{release.url})** (#{release.date})\n\n" \
            "#{ReleaseNotes.to_markdown(notes: release.body, repository: 'ruby/ruby')}"
        end
        return '' if quoted.empty?

        "<details>\n<summary>Release notes</summary>\n\n#{quoted.join("\n")}\n</details>\n"
      end
    end
  end
end
