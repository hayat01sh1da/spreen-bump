# frozen_string_literal: true
# rbs_inline: enabled

require 'json'
require 'net/http'
require 'openssl'
require 'uri'

module SpreenBump
  # HTTP lookups against the registries and the GitHub API. Every response is
  # cached for the run, and a lookup that fails yields an empty result, which
  # only leaves its part of the description out.
  class Client
    USER_AGENT    = 'spreen-bump'
    GITHUB_API    = 'https://api.github.com/'
    MAX_REDIRECTS = 5

    # @rbs token: String?
    # @rbs timeout: Integer
    # @rbs return: void
    def initialize(token: ENV['GH_TOKEN'] || ENV.fetch('GITHUB_TOKEN', nil), timeout: 30)
      @token   = token.to_s
      @timeout = timeout
      @cache   = {} #: Hash[String, String]
    end

    # @rbs url: String
    # @rbs return: String
    def text(url)
      cache[url] ||= fetch(url, MAX_REDIRECTS)
    end

    # @rbs url: String
    # @rbs return: untyped
    def json(url)
      JSON.parse(text(url))
    rescue JSON::ParserError
      nil
    end

    # @rbs path: String
    # @rbs return: untyped
    def github(path)
      json("#{GITHUB_API}#{path}")
    end

    # @rbs url: String
    # @rbs return: bool
    def exists?(url)
      !text(url).empty?
    end

    private

    attr_reader :token #: String
    attr_reader :timeout #: Integer
    attr_reader :cache #: Hash[String, String]

    # @rbs url: String
    # @rbs redirects: Integer
    # @rbs return: String
    def fetch(url, redirects)
      response = get(URI.parse(url), headers_for(url))
      case response
      when Net::HTTPSuccess then response.body.to_s.dup.force_encoding(Encoding::UTF_8).scrub
      when Net::HTTPRedirection
        redirects.positive? ? fetch(URI.join(url, response['location'].to_s).to_s, redirects - 1) : ''
      else ''
      end
    rescue SystemCallError, IOError, Timeout::Error, OpenSSL::SSL::SSLError,
           Socket::ResolutionError, Net::ProtocolError, Net::HTTPBadResponse, URI::Error
      ''
    end

    # @rbs uri: untyped
    # @rbs headers: Hash[String, String]
    # @rbs return: untyped
    def get(uri, headers)
      Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == 'https',
                                          open_timeout: timeout, read_timeout: timeout) do |http|
        http.get(uri.request_uri, headers)
      end
    end

    # The token is only ever sent to the GitHub API, redirects included.
    # @rbs url: String
    # @rbs return: Hash[String, String]
    def headers_for(url)
      headers = { 'User-Agent' => USER_AGENT }
      return headers unless url.start_with?(GITHUB_API)

      headers['Accept']        = 'application/vnd.github+json'
      headers['Authorization'] = "Bearer #{token}" unless token.empty?
      headers
    end
  end
end
