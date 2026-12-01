import { ConnectClient, MastraConnectError } from '@mastra/connect';
import type { ProxyRequestOptions } from '@mastra/connect';
import { Octokit } from 'octokit';

const GITHUB_API_URL = 'https://api.github.com';
// Re-serialized bodies no longer match the provider's encoding headers.
const DROPPED_RESPONSE_HEADERS = new Set(['content-length', 'content-encoding', 'transfer-encoding']);

let octokit: Octokit | null = null;

/**
 * A fetch that sends Octokit's requests through the Mastra Connect proxy, which
 * authenticates them with the project's GitHub connection.
 */
function createConnectFetch(connectionId: string): typeof fetch {
  const connect = new ConnectClient();

  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const headers = Object.fromEntries(request.headers.entries());
    const body = request.body ? await request.text() : undefined;

    let status: number;
    let responseHeaders: Record<string, string> = {};
    let data: unknown;
    try {
      ({ status, headers: responseHeaders, data } = await connect.proxyWithResponse(connectionId, {
        method: request.method as ProxyRequestOptions['method'],
        path: `${url.pathname}${url.search}`,
        headers,
        body,
      }));
    } catch (error) {
      // Hand GitHub's own error statuses back to Octokit so it raises its usual RequestError.
      if (error instanceof MastraConnectError && error.source === 'provider' && error.status) {
        status = error.status;
        data = { message: error.detail ?? error.message };
      } else {
        throw error;
      }
    }

    const bodyText = data === null || data === undefined ? null : typeof data === 'string' ? data : JSON.stringify(data);
    const outHeaders = new Headers();
    for (const [name, value] of Object.entries(responseHeaders)) {
      if (!DROPPED_RESPONSE_HEADERS.has(name.toLowerCase())) outHeaders.set(name, value);
    }
    if (bodyText !== null && typeof data !== 'string') outHeaders.set('content-type', 'application/json; charset=utf-8');

    return new Response(status === 204 || status === 304 ? null : bodyText, { status, headers: outHeaders });
  };
}

/**
 * Returns an Octokit client whose requests go through the GitHub connection managed by Mastra Connect.
 */
export function getGithubClient() {
  if (!octokit) {
    const connectionId = process.env.GITHUB_CONNECTION_ID;
    if (!connectionId) {
      throw new Error('GITHUB_CONNECTION_ID is not set. Run `mastra connect add github` and set the connection ID.');
    }

    octokit = new Octokit({
      baseUrl: GITHUB_API_URL,
      request: { fetch: createConnectFetch(connectionId) },
    });
  }

  return octokit;
}

export interface GitHubLabel {
  name: string;
  description: string | null;
}

let cachedLabels: GitHubLabel[] | null = null;

/**
 * Fetches all labels from the GitHub repo.
 * Results are cached to avoid repeated API calls.
 */
export async function getRepoLabels(
  owner: string = 'mastra-ai',
  repo: string = 'mastra',
): Promise<GitHubLabel[]> {
  if (cachedLabels) {
    return cachedLabels;
  }

  const octokit = getGithubClient();
  const labels: GitHubLabel[] = [];
  let page = 1;

  while (true) {
    const { data } = await octokit.rest.issues.listLabelsForRepo({
      owner,
      repo,
      per_page: 100,
      page,
    });

    if (data.length === 0) break;

    labels.push(
      ...data.map(label => ({
        name: label.name,
        description: label.description,
      })),
    );

    if (data.length < 100) break;
    page++;
  }

  cachedLabels = labels;
  return labels;
}
