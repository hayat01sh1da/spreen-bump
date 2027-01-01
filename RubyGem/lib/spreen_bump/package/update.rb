# frozen_string_literal: true
# rbs_inline: enabled

require 'bundler'
require 'pathname'

module SpreenBump
  module Package
    # Updates the gems of one application: relaxes every `~>` pin of the Gemfile
    # to its major version, updates RubyGems, Bundler and every gem within those
    # bounds, pins the Gemfile to the resolved versions, and mirrors them to the
    # Environment sections of the READMEs that document them.
    class Update
      # READMEs spell Bundler two ways, and both follow BUNDLED WITH.
      MANAGER_LABELS = %w[Gemfile Bundler].freeze #: Array[String]

      PIN = /^(\s*gem (["'])([^"']+)\2, )(["'])~> ([^"']+)\4/

      attr_reader :manifest #: String
      attr_reader :lockfile #: String
      attr_reader :mirrored #: Array[String]

      # @rbs repository: Repository
      # @rbs directory: String
      # @rbs return: void
      def initialize(repository:, directory: '.')
        @repository = repository
        @directory  = Pathname.new(directory).cleanpath
        if @directory.absolute? || @directory.each_filename.include?('..')
          raise Error, '--directory must be a path inside the repository'
        end

        @manifest = path_of('Gemfile')
        @lockfile = path_of('Gemfile.lock')
        @mirrored = [] #: Array[String]
        [manifest, lockfile].each { |path| raise Error, "#{path} was not found" if repository.read(path).nil? }
      end

      # @rbs skip_toolchain: bool
      # @rbs return: void
      def run(skip_toolchain: false)
        restore_on_failure do
          relax_pins
          update_toolchain unless skip_toolchain
          execute('bundle', 'update', '--all')
          execute('bundle', 'exec', 'rbs', 'collection', 'update') if repository.read(path_of('rbs_collection.yaml'))
          pin_resolved_versions
          execute('bundle', 'lock', '--add-checksums')
        end
        mirror_to_documents
      end

      # @rbs return: bool
      def changed?
        [manifest, lockfile].any? { |path| repository.committed(path) != repository.read(path).to_s }
      end

      # @rbs return: Lockfile
      def locked
        Lockfile.new(repository.read(lockfile).to_s)
      end

      # @rbs return: Lockfile
      def previously_locked
        Lockfile.new(repository.committed(lockfile))
      end

      # @rbs return: Array[String]
      def declared
        repository.read(manifest).to_s.scan(/^\s*gem ["']([^"']+)["']/).flatten.map(&:to_s)
      end

      # Widens each pin to its major version (minor version for 0.x gems), since
      # `~> 8.1.3` would keep minor releases out. Major upgrades stay manual.
      # @rbs return: void
      def relax_pins
        rewrite_pins do |_name, version|
          major, minor = version.split('.')
          major == '0' ? "0.#{minor || 0}.0" : "#{major}.0"
        end
      end

      # @rbs return: void
      def pin_resolved_versions
        versions = locked.versions
        rewrite_pins { |name, version| versions[name]&.match?(/\A[\d.]+\z/) ? versions[name] : version }
      end

      # Mirrors the versions on disk. A copy that drifted in an earlier run is
      # corrected too, even when today's run upgrades nothing.
      # @rbs return: void
      def mirror_to_documents
        current = locked
        documents.each do |path|
          content = repository.read(path)
          next if content.nil?

          updated = mirror(path, content, current)
          next if updated == content

          repository.write(path:, content: updated)
          mirrored << path
        end
      end

      private

      attr_reader :repository #: Repository
      attr_reader :directory #: Pathname

      # @rbs name: String
      # @rbs return: String
      def path_of(name)
        directory.join(name).to_s
      end

      # @rbs &block: (String, String) -> String?
      # @rbs return: void
      def rewrite_pins(&)
        content = repository.read(manifest).to_s
        repository.write(path: manifest, content: content.gsub(PIN) do
          lead    = ::Regexp.last_match(1)
          name    = ::Regexp.last_match(3).to_s
          quote   = ::Regexp.last_match(4)
          version = ::Regexp.last_match(5).to_s
          "#{lead}#{quote}~> #{yield(name, version)}#{quote}"
        end)
      end

      # @rbs path: String
      # @rbs content: String
      # @rbs current: Lockfile
      # @rbs return: String
      def mirror(path, content, current)
        if File.basename(path) == 'README.md'
          content = Documents.mirror_environment(content:, versions: current.versions)
        end
        bundler = current.bundler
        return content if bundler.nil?

        MANAGER_LABELS.reduce(content) do |text, label|
          Documents.mirror_manager(content: text, label:, version: bundler)
        end
      end

      # The files in the application's directory and in every directory above it,
      # so that two applications of one repository never overwrite each other's
      # versions.
      # @rbs return: Array[String]
      def documents
        folders = directory.descend.to_a | [Pathname.new('.')]
        repository.visible_files(*folders.product(%w[README.md package.json]).map do |folder, name|
          folder.join(name).to_s
        end)
      end

      # @rbs return: void
      def update_toolchain
        execute('gem', 'update', '--system')
        execute('gem', 'install', 'bundler')
        execute('bundle', 'update', '--bundler')
      end

      # A failed update must not leave the relaxed pins behind.
      # @rbs &block: () -> void
      # @rbs return: void
      def restore_on_failure(&)
        originals = [manifest, lockfile].to_h { |path| [path, repository.read(path).to_s] }
        finished  = false
        yield
        finished = true
      ensure
        originals&.each { |path, content| repository.write(path:, content:) } unless finished
      end

      # Runs outside the bundle this tool may itself be running in.
      # @rbs *command: String
      # @rbs return: void
      def execute(*command)
        puts "$ #{command.join(' ')}"
        $stdout.flush
        environment = Bundler.original_env.merge('BUNDLE_FROZEN' => 'false') # steep:ignore UnknownConstant
        succeeded   = system(environment, *command, chdir: File.join(repository.root, directory.to_s),
                                                    unsetenv_others: true)
        raise Error, "`#{command.join(' ')}` failed" unless succeeded
      end
    end
  end
end
