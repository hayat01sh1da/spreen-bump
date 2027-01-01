# frozen_string_literal: true
# rbs_inline: enabled

require 'optparse'

module SpreenBump
  # Command line interface behind the `bump-ruby` executable:
  # `bump-ruby runtime` and `bump-ruby packages`.
  class CLI
    COMMANDS = {
      'runtime' => :bump_runtime,
      'packages' => :update_packages
    }.freeze #: Hash[String, Symbol]

    # @rbs argv: Array[String]
    # @rbs return: Integer
    def self.start(argv = ARGV)
      new(argv).run
    end

    # @rbs argv: Array[String]
    # @rbs return: void
    def initialize(argv)
      @argv           = argv.dup
      @directory      = '.'
      @label          = 'Ruby'
      @body           = nil #: String?
      @skip_toolchain = false
      @report_only    = false
      @action         = nil #: Symbol?
    end

    # @rbs return: Integer
    def run
      parser.parse!(argv)
      __send__(action || command)
      0
    rescue Error, OptionParser::ParseError => e
      warn e.message
      1
    end

    private

    attr_reader :argv #: Array[String]
    attr_reader :directory #: String
    attr_reader :label #: String
    attr_reader :body #: String?
    attr_reader :skip_toolchain #: bool
    attr_reader :report_only #: bool
    attr_reader :action #: Symbol?

    # @rbs return: Symbol
    def command
      name = argv.shift.to_s
      raise Error, "Unexpected arguments: #{argv.join(' ')}" unless argv.empty?

      COMMANDS.fetch(name) { raise Error, "Specify a command: #{COMMANDS.keys.join(' or ')}" }
    end

    # @rbs return: void
    def bump_runtime
      update = Runtime::Update.new(repository: Repository.new, client: Client.new)
      update.run
      update.notices.each { |notice| puts "::notice::#{notice}" }
      if update.changed?
        puts("Bumped Ruby #{update.old} -> #{update.new} in:", update.changes.keys.map { |path| "  #{path}" })
        write_body { Runtime::Report.new(update:, label:).render }
      else
        puts "No newer Ruby release to bump #{update.old} to."
      end
      write_outputs(changed: update.changed?, old: update.old, new: update.new)
    end

    # @rbs return: void
    def update_packages
      update = Package::Update.new(repository: Repository.new, directory:)
      update.run(skip_toolchain:) unless report_only
      update.mirrored.each { |path| puts "Mirrored the updated versions to #{path}" }
      write_body { Package::Report.new(update:, registry: Package::Registry.new(Client.new), label:).render }
      puts update.changed? ? "Updated #{update.lockfile}." : 'No dependency changes detected.'
      write_outputs(changed: update.changed? || update.mirrored.any?)
    end

    # @rbs &block: () -> String
    # @rbs return: void
    def write_body(&)
      path = body
      File.binwrite(path, yield) if path
    end

    # Step outputs for the workflow that opens the pull request.
    # @rbs **outputs: untyped
    # @rbs return: void
    def write_outputs(**outputs)
      path = ENV.fetch('GITHUB_OUTPUT', '')
      return if path.empty?

      File.write(path, outputs.map { |key, value| "#{key}=#{value}\n" }.join, mode: 'a')
    end

    # @rbs return: void
    def print_version
      puts VERSION
    end

    # @rbs return: void
    def print_help
      puts parser
    end

    # @rbs return: OptionParser
    def parser
      @parser ||= OptionParser.new("Usage: bump-ruby (#{COMMANDS.keys.join(' | ')}) [options]") do |opt|
        opt.on('--body PATH', 'Write the pull request description to PATH') { |value| @body = value }
        opt.on('--label LABEL', 'Ecosystem in the workflow name the description quotes (default: Ruby)') do |value|
          @label = value
        end
        opt.on('--directory DIR', 'packages: directory that holds the Gemfile (default: .)') do |value|
          @directory = value
        end
        opt.on('--skip-toolchain', 'packages: leave RubyGems and Bundler as installed') { @skip_toolchain = true }
        opt.on('--report-only', 'packages: only describe the changes already in the working tree') do
          @report_only = true
        end
        opt.on('--version', 'Print the version') { @action = :print_version }
        opt.on('-h', '--help', 'Print this help') { @action = :print_help }
      end
    end
  end
end
