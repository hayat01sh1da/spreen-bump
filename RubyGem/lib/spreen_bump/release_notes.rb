# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  # Quotes third-party release notes in a pull request description.
  #
  # Release notes are third-party text, so they are defused before they reach
  # the pull request: @-mentions get a zero-width space (no notifications), and
  # issue references point at redirect.github.com (no backlinks in upstream
  # issues), the way Dependabot does it. Hostile notes must not stall the run
  # either, so no pattern may take time that grows with the square of a line's
  # length.
  module ReleaseNotes
    ZERO_WIDTH_SPACE = "\u200B"
    REDIRECT         = 'https://redirect.github.com'
    MAX_LINES        = 40
    MAX_HIGHLIGHT    = 120
    MAX_BULLET       = 1000

    MENTION = /@[\w-]+(?:\[bot\])?/

    # A bullet together with the indented lines it wraps onto.
    BULLET = /^ ?[*-][ \t]+(.+(?:\n(?=[ \t]{2})(?![ \t]{2}[*-][ \t])[ \t]*\S.*)*)/

    # What a highlight drops: contributor credits, links, hashes, issue numbers.
    STRIPPED = [
      [/\n[ \t]*/, ' '],
      [/\s+by #{MENTION}(?:(?:,|,? and) #{MENTION})*(?: in \S+)?\s*\z/, ''],
      [%r{\s+in https?://\S+\s*\z}, ''],
      [/\\?\[\[?`?[0-9a-f]{7,40}`?\]?(?:\([^)]*\))?\]\s*-\s*/, ''],
      [/\[([^\]]*)\]\([^)]*\)/, '\1'],
      [/\[([^\]]+)\]\[[^\]]*\]/, '\1'],
      [/\(\s*#{MENTION}(?:\s*(?:,|and)\s*#{MENTION})*\s*\)/, ''],
      [/<[^>]+>/, ''],
      [/_?\*\*_?/, ''],
      [/\A(?:#\d+|GH-\d+|gh-\d+)(?:,\s*#\d+)*\s*[:-]\s*/, ''],
      [/\(\s*(?:#\d+|GH-\d+)(?:,\s*#\d+)*\s*\)/, ''],
      [/\s+/, ' '],
      [/\A\s+|\s+\z/, ''],
      [/\s+([.,;])/, '\1'],
      [/[,;:]\z/, '']
    ].freeze #: Array[[Regexp, String]]

    # Chores, so that the first highlights are the ones worth reading.
    SKIPPED = Regexp.union(
      /first contribution|full changelog|dependabot|renovate|pre-commit|sponsor|\Arevert\b/i,
      /\A(?:chore|ci|build|deps|test|tests|docs|style|refactor)(?:\([^)]*\))?!?:/i,
      /\A\[(?:build|ci|test|tests|docs?|chore|deps)\]/i,
      /\A(?:bump|update|upgrade)\b.*\b(?:from|to)\s+v?\d/i
    ) #: Regexp

    FENCE  = /\A\s*(?:```|~~~)/
    LAYOUT = Regexp.union(
      %r{\A\s*</?(?:p|div|picture|source|img|br|a|td|tr)\b[^>]*>\s*\z}i,
      /\A\#{1,6}\s.*sponsors?\s*\z/i
    ) #: Regexp

    # Existing links and Redmine references (`Bug #22188` is a
    # bugs.ruby-lang.org ticket, not a GitHub issue) pass through untouched.
    KEPT             = /\[[^\[\]]*\]\([^()]*(?:\([^()]*\)[^()]*)*\)|\b(?:Bug|Feature|Misc) #\d+/
    REPOSITORY_ISSUE = %r{(#{KEPT})|(?<![\w/.\[-])([\w.-]{1,39}/[\w.-]{1,100})#(\d+)\b}
    ISSUE            = %r{(#{KEPT})|(?<![\w/&\[#-])#(\d+)\b(?!\])}
    ISSUE_URL        = %r{https://github\.com/([\w.-]+/[\w.-]+)/(issues|pull|discussions)/}

    module_function

    # The bullet points of release notes, one condensed line each.
    # @rbs notes: String
    # @rbs return: Array[String]
    def highlights(notes)
      notes.delete("\r").scan(BULLET).filter_map { |match| condense(Array(match).first.to_s) }.uniq
    end

    # @rbs bullet: String
    # @rbs return: String?
    def condense(bullet)
      start = bullet[0, MAX_BULLET].to_s
      line  = STRIPPED.reduce(start) { |text, (pattern, replacement)| text.gsub(pattern, replacement) }
      return if line.length < 8 || line.match?(SKIPPED)

      truncate(line.gsub(/@(?=[A-Za-z0-9])/, "@#{ZERO_WIDTH_SPACE}").gsub('|', '\\|').gsub('<', '&lt;'))
    end

    # @rbs line: String
    # @rbs return: String
    def truncate(line)
      return line if line.length <= MAX_HIGHLIGHT

      cut = line.sub(/\A(.{1,117})\s.*\z/, '\1')[0, 117].to_s
      "#{cut}#{'`' if cut.count('`').odd?}…"
    end

    # Release notes made safe to embed: headings become bold lines so the
    # template outline stays intact, and long notes are cut off without leaving
    # a code fence or a <details> element open.
    # @rbs notes: String
    # @rbs repository: String
    # @rbs return: String
    def to_markdown(notes:, repository:)
      lines  = squeeze(without_layout(notes))
      kept   = defuse_all(lines.take(MAX_LINES), repository)
      closed = kept + closing_lines(kept)
      hidden = lines.length - kept.length
      closed.push('', "_… #{hidden} more lines in the full release notes._") if hidden.positive?
      closed.map { |line| "#{line}\n" }.join
    end

    # Sponsor banners and other layout HTML carry nothing to review. Code
    # fences are passed through as they are.
    # @rbs notes: String
    # @rbs return: Array[String]
    def without_layout(notes)
      fenced = false
      tables = 0
      without_comments(notes.delete("\r").lines(chomp: true)).reject do |line|
        fenced = !fenced if tables.zero? && line.match?(FENCE)
        next false if fenced

        tables += 1 if line.match?(/<table\b/i)
        hidden  = tables.positive? || line.match?(LAYOUT)
        tables -= 1 if tables.positive? && line.match?(%r{</table>}i)
        hidden
      end
    end

    # A comment that spans lines could be cut off before its end, which would
    # hide the rest of the pull request description.
    # @rbs lines: Array[String]
    # @rbs return: Array[String]
    def without_comments(lines)
      commented = false
      fenced    = false
      lines.reject do |line|
        if commented
          commented = !line.include?('-->')
          next true
        end
        fenced = !fenced if line.match?(FENCE)
        next false if fenced || !line.lstrip.start_with?('<!--')

        commented = !line.include?('-->')
        commented || line.rstrip.end_with?('-->')
      end
    end

    # Drops leading blank lines and collapses the other runs of them.
    # @rbs lines: Array[String]
    # @rbs return: Array[String]
    def squeeze(lines)
      lines.chunk_while { |a, b| a.strip.empty? && b.strip.empty? }.map { |run| run.first.to_s }
           .drop_while { |line| line.strip.empty? }
    end

    # @rbs lines: Array[String]
    # @rbs repository: String
    # @rbs return: Array[String]
    def defuse_all(lines, repository)
      fenced = false
      lines.map do |line|
        fence  = line.match?(FENCE)
        fenced = !fenced if fence
        fence || fenced ? line : defuse(line, repository)
      end
    end

    # @rbs lines: Array[String]
    # @rbs return: Array[String]
    def closing_lines(lines)
      fences  = lines.count { |line| line.match?(FENCE) }
      text    = lines.join("\n")
      details = text.scan(/<details\b/i).length - text.scan(%r{</details>}i).length
      closing = Array.new([details, 0].max.to_i, '</details>')
      fences.odd? ? ['```', *closing] : closing
    end

    # An issue reference as a link, or the kept text when no number matched.
    # @rbs found: String
    # @rbs repository: String?
    # @rbs number: String?
    # @rbs short: bool
    # @rbs return: String
    def link_issue(found, repository, number, short: false)
      return found if number.nil?

      "[#{repository unless short}##{number}](#{REDIRECT}/#{repository}/issues/#{number})"
    end

    # @rbs line: String
    # @rbs repository: String
    # @rbs return: String
    def defuse(line, repository)
      heading = line[/\A\#{1,6}\s+(\S(?:.*[^\s#])?)/, 1]
      line    = "**#{heading}**" if heading

      line.gsub(%r{\[@([\w-]+)\]\(https://github\.com/[\w-]+/?\)}, '@\1')
          .gsub(ISSUE_URL, "#{REDIRECT}/\\1/\\2/")
          .gsub(REPOSITORY_ISSUE) { |found| link_issue(found, Regexp.last_match(2), Regexp.last_match(3)) }
          .gsub(ISSUE) { |found| link_issue(found, repository, Regexp.last_match(2), short: true) }
          .gsub(%r{(?<![\w`/])@(?=[A-Za-z0-9])}, "@#{ZERO_WIDTH_SPACE}")
    end
  end
end
