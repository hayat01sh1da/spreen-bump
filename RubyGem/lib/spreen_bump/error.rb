# frozen_string_literal: true
# rbs_inline: enabled

module SpreenBump
  # A failure the CLI reports as one line instead of a backtrace.
  class Error < StandardError; end
end
