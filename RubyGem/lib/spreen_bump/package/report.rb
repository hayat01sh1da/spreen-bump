# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Package
    # The pull request description of a gem update.
    class Report
      NOTES_BUDGET = 12_000
      LOOKUP_LIMIT = 40

      TITLES = {
        'major' => 'Major',
        'minor' => 'Minor',
        'patch' => 'Patch',
        'added' => 'Newly added',
        'removed' => 'Removed',
        'requirement' => 'Requirement'
      }.freeze #: Hash[String, String]

      # @rbs update: Update
      # @rbs registry: Registry
      # @rbs label: String
      # @rbs return: void
      def initialize(update:, registry:, label:)
        @update    = update
        @registry  = registry
        @workflow  = "Daily Dependencies Update - #{label}"
        @direct    = update.declared
        @requirers = update.locked.requirers
        @entries   = Entry.between(before: update.previously_locked, after: update.locked)
      end

      # @rbs return: String
      def render
        sections = [table, graph, chart, notes].reject(&:empty?).join("\n")
        "#{overview}\n## 2. Key Changes & Differences\n\n#{sections}\n#{summary}"
      end

      private

      attr_reader :update #: Update
      attr_reader :registry #: Registry
      attr_reader :workflow #: String
      attr_reader :direct #: Array[String]
      attr_reader :requirers #: Hash[String, Array[String]]
      attr_reader :entries #: Array[Entry]

      # @rbs return: String
      def overview
        <<~MARKDOWN
          ## 1. Overview

          This pull request was created automatically by the #{workflow} workflow.\u0020\u0020
          It updates RubyGems, Bundler and every gem in `#{update.manifest}` to the latest version within its major version (minor version for 0.x gems).\u0020\u0020
          The updated versions are mirrored to `#{update.manifest}` and to the Environment section of every README.md that documents them.\u0020\u0020
        MARKDOWN
      end

      # @rbs return: String
      def summary
        <<~MARKDOWN
          ## 3. Summary

          #{Markdown.plural(count: entries.length, noun: 'gem change')} in `#{update.lockfile}`.\u0020\u0020
          Major upgrades stay manual.\u0020\u0020
          Please make sure that all CI workflows pass before merging this pull request.\u0020\u0020

          ## 4. References

          #{Markdown.workflow_run_link(workflow)}- [bundle update documentation](https://bundler.io/man/bundle-update.1.html)
          - [RubyGems](https://rubygems.org/)
        MARKDOWN
      end

      # @rbs return: Hash[Entry, Row]
      def rows
        @rows ||= entries.to_h { |entry| [entry, Row.new(entry:, registry:, kind: kind(entry))] }
      end

      # @rbs return: String
      def table
        cells = rows.values.each_with_index.map { |row, index| row.cells(detailed: index < LOOKUP_LIMIT) }
        cells = [['', '', '', 'No dependency changes detected']] if cells.empty?
        Markdown.table(headings: ['Gems', 'Before', 'After', 'Changes & Differences'], rows: cells)
      end

      # @rbs entry: Entry
      # @rbs return: String
      def kind(entry)
        if entry.requirement
          'The `DEPENDENCIES` section of `Gemfile.lock` now records the requirement written in `Gemfile`; the ' \
            'resolved version of the gem does not change.'
        elsif entry.name == 'bundler' then 'Package manager.'
        elsif direct.include?(entry.name) then 'Direct dependency declared in `Gemfile`.'
        elsif entry.new.empty? then 'Transitive dependency that nothing requires any more.'
        else
          "Transitive dependency#{required_by(entry.name)}."
        end
      end

      # @rbs name: String
      # @rbs return: String
      def required_by(name)
        parents = requirers.fetch(name, []).sort
        return '' if parents.empty?
        return ", required by #{Markdown.code_list(parents)}" if parents.length <= 3

        ", required by #{parents.take(3).map { |parent| "`#{parent}`" }.join(', ')} and #{parents.length - 3} more"
      end

      # @rbs return: String
      def graph
        flowchart = Graph.new(entries:, direct:, requirers:).render
        return '' if flowchart.empty?

        <<~MARKDOWN
          **Dependency graph**: how each updated gem is reached from the ones declared in `#{update.manifest}`, along the shortest path through `#{update.lockfile}` (an arrow points from a gem to one it requires).\u0020\u0020

          #{Markdown.mermaid(flowchart)}
          🟥 Major · 🟨 Minor · 🟩 Patch · 🟦 Newly added · ⬜ Removed, or unchanged on the path\u0020\u0020
        MARKDOWN
      end

      # @rbs return: String
      def chart
        return '' if entries.length < 3

        tally  = entries.map(&:style).tally
        counts = TITLES.select { |style, _| tally.key?(style) } #: Hash[String, String]
        bars   = counts.map { |style, title| [title, tally.fetch(style)] } #: Array[[String, Integer]]
        "**Updates by semver level**: #{entries.length} changed gems.  \n\n" \
          "#{Markdown.mermaid(Markdown.bar_chart(counts: bars, unit: 'Gems'))}"
      end

      # The full notes of the declared dependencies, while the budget lasts.
      # @rbs return: String
      def notes
        quoted  = +''
        skipped = [] #: Array[String]
        rows.first(LOOKUP_LIMIT).each do |entry, row|
          next unless direct.include?(entry.name) || entry.name == 'bundler'

          block = row.notes
          quoted.length + block.length <= NOTES_BUDGET ? quoted << block : skipped << entry.name
        end
        parts = [] #: Array[String]
        parts << "**Release notes of the declared dependencies**\n\n#{quoted}" unless quoted.empty?
        parts << left_out(skipped) if skipped.any?
        parts.join("\n")
      end

      # @rbs names: Array[String]
      # @rbs return: String
      def left_out(names)
        "_Release notes left out to keep the description within GitHub's size limit: #{Markdown.code_list(names)}. " \
          "Follow the links in the table._\n"
      end
    end
  end
end
