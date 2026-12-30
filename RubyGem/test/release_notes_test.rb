# frozen_string_literal: true
# rbs_inline: enabled

require_relative 'test_helper'

class ReleaseNotesTest < Minitest::Test
  def test_highlights_drop_credits_and_chores
    notes = <<~NOTES
      * Add a faster parser by @octocat in https://github.com/o/r/pull/1
      * Bump rake from 13.0 to 13.1
      * docs: fix a typo in the guide
      * [#12](https://x.test): Fix `a|b` for @someone
    NOTES

    assert_equal(['Add a faster parser', "Fix `a\\|b` for @\u200Bsomeone"], SpreenBump::ReleaseNotes.highlights(notes))
  end

  def test_highlights_are_truncated_with_balanced_code
    line = SpreenBump::ReleaseNotes.highlights("- `#{'word ' * 40}`").first.to_s

    assert_operator(line.length, :<=, 120)
    assert(line.end_with?('`…'))
  end

  def test_markdown_is_defused
    notes  = "## Changes\r\n- Thanks @octocat, fixes #12 and o/r#3\n- https://github.com/o/r/issues/4\n- Bug #22188\n"
    output = SpreenBump::ReleaseNotes.to_markdown(notes, 'a/b')

    assert_includes(output, "**Changes**\n- Thanks @\u200Boctocat, fixes [#12](https://redirect.github.com/a/b/issues/12)")
    assert_includes(output, '[o/r#3](https://redirect.github.com/o/r/issues/3)')
    assert_includes(output, 'https://redirect.github.com/o/r/issues/4')
    assert_includes(output, "- Bug #22188\n")
  end

  def test_long_markdown_closes_fences_and_details
    output = SpreenBump::ReleaseNotes.to_markdown("<details>\n```\n#{"@code\n" * 60}```\n</details>\n", 'a/b')

    assert_includes(output, "@code\n```\n</details>\n\n_… 24 more lines in the full release notes._\n")
  end

  def test_layout_html_is_dropped_outside_fences
    output = SpreenBump::ReleaseNotes.to_markdown("<table>\n<tr>\nad\n</table>\n\n\nText\n```\n<br>\n```\n", 'a/b')

    assert_equal("Text\n```\n<br>\n```\n", output)
  end
end
