# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Runtime
    # The pull request description of a runtime bump.
    class Report
      # @rbs update: Update
      # @rbs label: String
      # @rbs return: void
      def initialize(update:, label:)
        @update   = update
        @workflow = "Daily Runtime Update - #{label}"
        @files    = Files.new(update)
        @releases = Releases.new(update)
      end

      # @rbs return: String
      def render
        [overview, differences, summary, references].join("\n")
      end

      private

      attr_reader :update #: Update
      attr_reader :workflow #: String
      attr_reader :files #: Files
      attr_reader :releases #: Releases

      # @rbs return: String
      def overview
        <<~MARKDOWN
          ## 1. Overview

          This pull request was created automatically by the #{workflow} workflow.\u0020\u0020
          It bumps Ruby from #{update.old} to #{update.new}, the newest stable release that the CI setup action can install.\u0020\u0020

          Every pinned version file and every documented copy of the version (Dockerfiles, Gemfile.lock `RUBY VERSION`, README Environment sections, SECURITY.md support tables) is moved together; CHANGELOG.md history is left untouched.\u0020\u0020
        MARKDOWN
      end

      # @rbs return: String
      def differences
        <<~MARKDOWN
          ## 2. Key Changes & Differences

          ### 2-1. Files

          Each row shows the exact lines the bump rewrote and what that copy of the version controls.\u0020\u0020

          #{files.table}
          #{Markdown.mermaid(files.diagram)}
          ### 2-2. Ruby #{update.old} → #{update.new}

          The bump takes in #{release_count}.\u0020\u0020

          #{releases.render.chomp}
        MARKDOWN
      end

      # @rbs return: String
      def summary
        <<~MARKDOWN
          ## 3. Summary

          Ruby is bumped from #{update.old} to #{update.new} across #{Markdown.plural(count: files.count, noun: 'file')} (#{files.breakdown}), taking in #{release_count}.\u0020\u0020
          #{series_note}\u0020\u0020
          Please review the release notes and make sure that all CI workflows pass before merging this pull request.\u0020\u0020
        MARKDOWN
      end

      # @rbs return: String
      def references
        <<~MARKDOWN
          ## 4. References

          #{Markdown.workflow_run_link(workflow)}- [Ruby #{update.new} release notes](https://github.com/ruby/ruby/releases/tag/#{tag})
        MARKDOWN
      end

      # @rbs return: String
      def release_count
        Markdown.plural(count: releases.count, noun: 'release')
      end

      # @rbs return: String
      def tag
        update.new.to_i >= 4 ? "v#{update.new}" : "v#{update.new.tr('.', '_')}"
      end

      # @rbs return: String
      def series_note
        old, new = [update.old, update.new].map { |version| version.rpartition('.').first }
        return "The bump stays inside the #{old} series." if old == new

        "The bump crosses from the #{old} series into #{new}, which can require code changes or newer " \
          "dependencies.  \nRuboCop's `TargetRubyVersion` and the gemspec's `required_ruby_version` are left as they " \
          'are.'
      end
    end
  end
end
