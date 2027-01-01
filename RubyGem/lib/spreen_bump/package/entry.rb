# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Package
    # One changed gem; an empty version stands for its absence.
    Entry = Data.define(
      :name, #: String
      :old, #: String
      :new, #: String
      :requirement #: bool
    )

    # Reopened, so that rbs-inline sees the methods.
    class Entry
      LEVELS = %w[Major Minor].freeze #: Array[String]

      # Every difference between two lockfiles, sorted by name.
      # @rbs before: Lockfile
      # @rbs after: Lockfile
      # @rbs return: Array[Entry]
      def self.between(before:, after:)
        locks = [before, after]
        names = locks.flat_map { |lock| [*lock.versions.keys, *lock.requirements.keys] } | ['bundler']
        names.sort_by { |name| [name.downcase, name] }.filter_map do |name|
          versions = locks.map { |lock| version_in(lock:, name:) }
          next build(name:, versions:) unless versions.uniq.one?

          # No version change: the DEPENDENCIES section may still have caught up
          # with the Gemfile.
          requirements = locks.map { |lock| lock.requirements.fetch(name, '') }
          build(name:, versions: requirements, requirement: true) unless requirements.uniq.one?
        end
      end

      # @rbs lock: Lockfile
      # @rbs name: String
      # @rbs return: String
      def self.version_in(lock:, name:)
        name == 'bundler' ? lock.bundler.to_s : lock.versions.fetch(name, '')
      end

      # @rbs name: String
      # @rbs versions: Array[String]
      # @rbs requirement: bool
      # @rbs return: Entry
      def self.build(name:, versions:, requirement: false)
        new(name:, old: versions.first.to_s, new: versions.last.to_s, requirement:)
      end

      # @rbs return: String
      def what
        return 'Version requirement update' if requirement
        return 'Newly added' if old.empty?
        return 'Removed' if new.empty?

        "#{level}-level update"
      end

      # The class of the entry in the diagrams.
      # @rbs return: String
      def style
        return 'requirement' if requirement
        return 'added' if old.empty?
        return 'removed' if new.empty?

        level.downcase
      end

      private

      # @rbs return: String
      def level
        olds   = old.split('.')
        news   = new.split('.')
        length = [olds.length, news.length].max.to_i
        index  = (0...length).find { |i| (olds[i] || '0') != (news[i] || '0') }
        LEVELS[index || 2] || 'Patch'
      end
    end
  end
end
