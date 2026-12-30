# frozen_string_literal: true
# rbs_inline: enabled

require_relative 'spreen_bump/version'
require_relative 'spreen_bump/error'
require_relative 'spreen_bump/client'
require_relative 'spreen_bump/repository'
require_relative 'spreen_bump/markdown'
require_relative 'spreen_bump/release_notes'
require_relative 'spreen_bump/runtime/update'
require_relative 'spreen_bump/runtime/files'
require_relative 'spreen_bump/runtime/releases'
require_relative 'spreen_bump/runtime/report'
require_relative 'spreen_bump/package/registry'
require_relative 'spreen_bump/package/lockfile'
require_relative 'spreen_bump/package/documents'
require_relative 'spreen_bump/package/update'
require_relative 'spreen_bump/package/entry'
require_relative 'spreen_bump/package/row'
require_relative 'spreen_bump/package/graph'
require_relative 'spreen_bump/package/report'
require_relative 'spreen_bump/cli'

# Bumps what a Ruby project pins — the falcon's stoop, then the preen: moves
# the Ruby runtime and the gems to their newest releases and writes a pull
# request description that explains every change.
module SpreenBump
end
