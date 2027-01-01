# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Package
    # Mermaid flowchart from each declared dependency down to every updated gem
    # it pulls in, along the shortest path through the Gemfile.lock.
    class Graph
      MAX_NODES = 60

      STYLES = {
        'major' => 'fill:#ffebe9,stroke:#cf222e,color:#1f2328',
        'minor' => 'fill:#fff8c5,stroke:#9a6700,color:#1f2328',
        'patch' => 'fill:#dafbe1,stroke:#1a7f37,color:#1f2328',
        'added' => 'fill:#ddf4ff,stroke:#0969da,color:#1f2328',
        'removed' => 'fill:#f6f8fa,stroke:#6e7781,stroke-dasharray:4 3,color:#1f2328',
        'requirement' => 'fill:#fbefff,stroke:#8250df,color:#1f2328',
        'context' => 'fill:#ffffff,stroke:#d0d7de,color:#57606a'
      }.freeze #: Hash[String, String]

      # @rbs entries: Array[Entry]
      # @rbs direct: Array[String]
      # @rbs requirers: Hash[String, Array[String]]
      # @rbs return: void
      def initialize(entries:, direct:, requirers:)
        @entries   = entries
        @direct    = direct
        @requirers = requirers
      end

      # Empty when no updated gem is transitive, or when there are too many.
      # @rbs return: String
      def render
        edges = transitive_names.flat_map { |name| path_to(name) }.uniq.sort
        names = (entries.map(&:name) | edges.flatten).sort
        return '' if edges.empty? || names.length > MAX_NODES

        ids   = names.each_with_index.to_h { |name, index| [name, "n#{index + 1}"] }
        lines = [*names.map { |name| "#{ids[name]}#{node(name)}" },
                 *edges.map { |from, to| "#{ids[from]} --> #{ids[to]}" },
                 *STYLES.map { |name, style| "classDef #{name} #{style}" }]
        "flowchart LR\n#{lines.map { |line| "  #{line}\n" }.join}"
      end

      private

      attr_reader :entries #: Array[Entry]
      attr_reader :direct #: Array[String]
      attr_reader :requirers #: Hash[String, Array[String]]

      # @rbs return: Array[String]
      def transitive_names
        entries.reject { |entry| entry.new.empty? || entry.requirement }.map(&:name) - direct - ['bundler']
      end

      # @rbs name: String
      # @rbs return: String
      def node(name)
        entry = entries.find { |candidate| candidate.name == name }
        return "[\"#{name}\"]:::context" if entry.nil?

        old, new = [entry.old, entry.new].map { |version| version.empty? ? 'none' : version }
        "[\"#{name}<br/>#{old} → #{new}\"]:::#{entry.style}"
      end

      # Breadth first from the gem up to the nearest declared one.
      # @rbs name: String
      # @rbs return: Array[[String, String]]
      def path_to(name)
        below = { name => nil } #: Hash[String, String?]
        queue = [name]
        while (current = queue.shift)
          requirers.fetch(current, []).each do |parent|
            next if below.key?(parent)

            below[parent] = current
            return walk_down(parent, below) if direct.include?(parent)

            queue << parent
          end
        end
        requirers.fetch(name, []).first(1).map { |parent| [parent, name] }
      end

      # @rbs from: String
      # @rbs below: Hash[String, String?]
      # @rbs return: Array[[String, String]]
      def walk_down(from, below)
        edges = [] #: Array[[String, String]]
        while (child = below[from])
          edges << [from, child]
          from = child
        end
        edges
      end
    end
  end
end
