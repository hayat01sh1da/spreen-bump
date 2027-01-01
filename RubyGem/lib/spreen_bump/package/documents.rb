# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  module Package
    # Mirrors versions into the copies written for humans.
    module Documents
      # Pre-releases included, so that a README that once documented
      # `4.1.0.beta1` keeps following the lockfile. A deliberate range such as
      # `- Bundler 4.x` matches nothing and stays as it is.
      VERSION = /\d+(?:\.\d+)*(?:\.?(?:a|b|rc|alpha|beta|pre|dev)\.?\d*)?/

      module_function

      # Rewrites the `- <label> X.Y.Z` bullets and the `<label> X.Y.Z` inside a
      # package.json description. Line endings and trailing spaces survive.
      # @rbs content: String
      # @rbs label: String
      # @rbs version: String
      # @rbs return: String
      def mirror_manager(content:, label:, version:)
        bullets = content.gsub(/^([ \t]*[-*][ \t]+#{label}[ \t]+v?)#{VERSION}(?=[ \t\r]*$)/) do
          "#{::Regexp.last_match(1)}#{version}"
        end
        bullets.lines.map do |line|
          next line unless line.match?(/"description"\s*:/)

          line.gsub(/(\b#{label}[ \t]+v?)#{VERSION}(?![\w.]*\w)/) { "#{::Regexp.last_match(1)}#{version}" }
        end.join
      end

      # Rewrites the gem bullets of the Environment sections only, because a gem
      # name is likelier than a package manager's to turn up in prose or in
      # quoted output. The gem `rails` rewrites the bullet `- Rails 8.1.2`.
      # @rbs content: String
      # @rbs versions: Hash[String, String]
      # @rbs return: String
      def mirror_environment(content:, versions:)
        known  = versions.transform_keys(&:downcase)
        inside = false
        content.split("\n", -1).map do |line|
          inside = line.match?(/\A#+ .*Environment\s*\z/) if line.match?(/\A#+ /)
          inside ? mirror_bullet(line, known) : line
        end.join("\n")
      end

      # @rbs line: String
      # @rbs known: Hash[String, String]
      # @rbs return: String
      def mirror_bullet(line, known)
        line.sub(/\A([ \t]*[-*][ \t]+([\w.-]+)[ \t]+v?)(#{VERSION})(?=[ \t\r]*\z)/o) do
          "#{::Regexp.last_match(1)}#{known.fetch(::Regexp.last_match(2).to_s.downcase, ::Regexp.last_match(3).to_s)}"
        end
      end
    end
  end
end
