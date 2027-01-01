const USER_AGENT = 'spreen-bump';
const GITHUB_API = 'https://api.github.com/';

export interface ClientOptions {
  /** Defaults to the environment variable GH_TOKEN or GITHUB_TOKEN. */
  token?: string | undefined;
  /** In milliseconds. */
  timeout?: number;
}

/**
 * HTTP lookups against the registries and the GitHub API. Every response is
 * cached for the run, and a lookup that fails yields an empty result, which
 * only leaves its part of the description out.
 */
export class Client {
  readonly #token: string | undefined;
  readonly #timeout: number;
  readonly #cache = new Map<string, Promise<string>>();

  constructor({ token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN, timeout = 30_000 }: ClientOptions = {}) {
    this.#token = token;
    this.#timeout = timeout;
  }

  text({ url, accept }: { url: string; accept?: string | undefined }): Promise<string> {
    const found = this.#cache.get(url) ?? this.#fetch(url, accept);
    this.#cache.set(url, found);
    return found;
  }

  /** Undefined when the answer is missing or no JSON. */
  async json({ url, accept }: { url: string; accept?: string | undefined }): Promise<unknown> {
    try {
      return JSON.parse(await this.text({ url, accept })) as unknown;
    } catch {
      return undefined;
    }
  }

  github(path: string): Promise<unknown> {
    return this.json({ url: `${GITHUB_API}${path}` });
  }

  async exists(url: string): Promise<boolean> {
    return await this.text({ url }) !== '';
  }

  async #fetch(url: string, accept?: string): Promise<string> {
    try {
      const signal = AbortSignal.timeout(this.#timeout);
      const response = await fetch(url, { headers: this.#headersFor(url, accept), signal });
      return response.ok ? await response.text() : '';
    } catch {
      return '';
    }
  }

  /** The token is only ever sent to the GitHub API; fetch drops it when a redirect leaves the server. */
  #headersFor(url: string, accept?: string): Record<string, string> {
    const headers = { 'User-Agent': USER_AGENT, ...(accept ? { Accept: accept } : {}) };
    if (!url.startsWith(GITHUB_API)) return headers;

    return {
      ...headers, Accept: 'application/vnd.github+json',
      ...(this.#token ? { Authorization: `Bearer ${this.#token}` } : {}),
    };
  }
}

/** The value as a mapping, empty when it is something else. */
export function mapping(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** The value as text, empty when it is something else. */
export function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
