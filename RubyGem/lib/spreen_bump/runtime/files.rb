# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Runtime
    # The table and the diagram of the files a runtime bump rewrote, with what
    # each copy of the version controls.
    class Files
      MAX_CODE = 90

      NOUNS = {
        'Version pin' => 'version pin',
        'Action runtime' => 'action input',
        'Container image' => 'container image',
        'Lockfile' => 'lockfile',
        'Package metadata' => 'package manifest',
        'Documentation' => 'documentation file',
        'Other' => 'other file'
      }.freeze #: Hash[String, String]

      # @rbs update: Update
      # @rbs return: void
      def initialize(update)
        @update = update
      end

      # @rbs return: Integer
      def count
        update.changes.length
      end

      # "2 version pins, 1 lockfile"
      # @rbs return: String
      def breakdown
        counts = categories.map do |category, paths|
          Markdown.plural(count: paths.length, noun: NOUNS.fetch(category))
        end
        counts.join(', ')
      end

      # @rbs return: String
      def table
        rows = update.changes.map { |path, changes| row(path, changes) }
        Markdown.table(headings: ['Files', 'Before', 'After', 'Changes & Differences'], rows:)
      end

      # The bump fanning out to every copy, grouped by what the copy controls.
      # @rbs return: String
      def diagram
        node  = 0
        lines = ['flowchart LR', "  bump([\"Ruby #{update.old} → #{update.new}\"]):::bump"]
        categories.each_with_index do |(category, paths), index|
          lines << "  subgraph g#{index + 1}[\"#{category}\"]"
          paths.each { |path| lines << "    f#{node += 1}[\"#{path}\"]" }
          lines.push('  end', "  bump --> g#{index + 1}")
        end
        lines << '  classDef bump fill:#ddf4ff,stroke:#0969da,color:#1f2328'
        "#{lines.join("\n")}\n"
      end

      private

      attr_reader :update #: Update

      # @rbs return: Hash[String, Array[String]]
      def categories
        update.changes.keys.group_by { |path| category(path) }
      end

      # Identical rewrites share one before/after pair, and every distinct role
      # lists the lines it covers.
      # @rbs path: String
      # @rbs changes: Array[Update::Change]
      # @rbs return: Array[String]
      def row(path, changes)
        pairs = changes.map { |change| code_pair(change) }.tally
        cells = [0, 1].map do |side|
          pairs.map { |pair, times| "#{pair[side]}#{" ×#{times}" if times > 1}" }.join('<br />')
        end
        roles = changes.group_by { |change| role(path, change.after) }.map do |text, covered|
          "<br />#{covered.one? ? 'Line' : 'Lines'} #{covered.map(&:line).join(', ')}: #{text}"
        end
        ["`#{path}`", *cells, "**#{category(path)}**#{roles.join}"]
      end

      # @rbs path: String
      # @rbs return: String
      def category(path)
        case File.basename(path)
        when Update::VERSION_FILE then 'Version pin'
        when 'action.yml', 'action.yaml' then 'Action runtime'
        when /Dockerfile/ then 'Container image'
        when 'Gemfile.lock' then 'Lockfile'
        when 'package.json' then 'Package metadata'
        when /\.md\z/ then 'Documentation'
        else 'Other'
        end
      end

      # What the copy of the version on this line controls.
      # @rbs path: String
      # @rbs line: String
      # @rbs return: String
      def role(path, line)
        case category(path)
        when 'Version pin'
          'The pinned version: ruby/setup-ruby installs it in CI and rbenv, asdf or mise switch to it locally. ' \
          'Every other copy follows it.'
        when 'Action runtime'
          'The `ruby-version` input the composite action passes to ruby/setup-ruby, so every workflow that uses ' \
          "the action runs on Ruby #{update.new}."
        when 'Container image' then image_role(path)
        when 'Lockfile'
          'The `RUBY VERSION` that Bundler records, kept equal to the interpreter so `bundle install` reports no ' \
          'mismatch.'
        when 'Package metadata'
          'The `description` field, which documents the runtime the package is developed on.'
        when 'Documentation' then document_role(path, line)
        else 'A copy of the version kept equal to the pin.'
        end
      end

      # @rbs path: String
      # @rbs return: String
      def image_role(path)
        if File.basename(path) == 'Dockerfile.production'
          'Base image or build argument of the production image deployed with Kamal; the next deploy runs on Ruby ' \
            "#{update.new}."
        else
          "Base image or build argument of the development image; containers run Ruby #{update.new} once the image " \
            'is rebuilt.'
        end
      end

      # @rbs path: String
      # @rbs line: String
      # @rbs return: String
      def document_role(path, line)
        if File.basename(path) == 'SECURITY.md'
          "The supported-versions table now names Ruby #{update.new}; its columns are re-padded so the table stays " \
            'aligned.'
        elsif line.match?(/\A\s*[-*]\s/)
          'The Environment section that tells readers which runtime to install.'
        else
          'A documented copy of the version.'
        end
      end

      # A rewritten line before and after. A long line is shown from a little
      # before its first difference, so the version that moved is in view.
      # @rbs change: Update::Change
      # @rbs return: [String, String]
      def code_pair(change)
        was = change.before.strip
        now = change.after.strip
        start = 0
        if [was.length, now.length].max.to_i > MAX_CODE
          same  = was.chars.zip(now.chars).take_while { |a, b| a == b }.length
          start = [same - 30, 0].max.to_i
        end
        [code_span(was, start), code_span(now, start)]
      end

      # Part of a line as an inline code span that survives a table cell.
      # @rbs text: String
      # @rbs start: Integer
      # @rbs return: String
      def code_span(text, start)
        text = "…#{text[start..]}" if start.positive?
        text = "#{text[0, MAX_CODE - 3]}…" if text.length > MAX_CODE
        text = text.gsub('|', '\\|')
        text.include?('`') ? "`` #{text} ``" : "`#{text}`"
      end
    end
  end
end
