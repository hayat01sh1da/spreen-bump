# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  # Markdown fragments shared by the two pull request descriptions.
  module Markdown
    module_function

    # @rbs headings: Array[String]
    # @rbs rows: Array[Array[String]]
    # @rbs return: String
    def table(headings:, rows:)
      lines = [headings, *rows].map { |cells| "|#{cells.join(' |')} |\n" }
      lines.insert(1, "|#{':-|' * headings.length}\n").join
    end

    # @rbs chart: String
    # @rbs return: String
    def mermaid(chart)
      "```mermaid\n#{chart}```\n"
    end

    # Joins the names as `a`, `b` and `c`.
    # @rbs names: Array[String]
    # @rbs return: String
    def code_list(names)
      quoted = names.map { |name| "`#{name}`" }
      return quoted.join if quoted.length < 2

      "#{quoted[..-2].to_a.join(', ')} and #{quoted.last}"
    end

    # @rbs count: Integer
    # @rbs noun: String
    # @rbs return: String
    def plural(count:, noun:)
      "#{count} #{noun}#{'s' unless count == 1}"
    end

    # @rbs counts: Array[[String, Integer]]
    # @rbs unit: String
    # @rbs horizontal: bool
    # @rbs return: String
    def bar_chart(counts:, unit:, horizontal: false)
      <<~CHART
        xychart-beta#{' horizontal' if horizontal}
          x-axis [#{counts.map { |label, _| %("#{label.delete('"')}") }.join(', ')}]
          y-axis "#{unit}" 0 --> #{counts.map(&:last).max || 1}
          bar [#{counts.map(&:last).join(', ')}]
      CHART
    end

    # A reference to the workflow run, empty outside GitHub Actions.
    # @rbs workflow: String
    # @rbs return: String
    def workflow_run_link(workflow)
      run_id = ENV.fetch('GITHUB_RUN_ID', '')
      return '' if run_id.empty?

      server = ENV.fetch('GITHUB_SERVER_URL', 'https://github.com')
      "- [#{workflow} workflow run](#{server}/#{ENV.fetch('GITHUB_REPOSITORY', '')}/actions/runs/#{run_id})\n"
    end
  end
end
