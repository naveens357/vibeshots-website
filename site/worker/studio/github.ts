// Small GitHub REST client for the photo uploader: it writes files to the
// website repo as one commit on the main branch, which makes Cloudflare
// rebuild and publish the site.
//
// Settings (Worker → Settings → Variables and Secrets):
//   GITHUB_UPLOAD_TOKEN  secret: fine-grained token, this repository only,
//                        permission "Contents: Read and write"
//   GITHUB_REPO          variable, optional (default naveens357/vibeshots-website)
//   GITHUB_BRANCH        variable, optional (default main)
import { HttpError } from './http';

export interface GitHubEnv {
  GITHUB_UPLOAD_TOKEN?: string;
  GITHUB_REPO?: string;
  GITHUB_BRANCH?: string;
}

const API = 'https://api.github.com';

export class GitHub {
  readonly repo: string;
  readonly branch: string;
  private readonly token: string;

  constructor(env: GitHubEnv) {
    if (!env.GITHUB_UPLOAD_TOKEN) throw new HttpError(503, 'Photo uploads are not set up yet: add the GITHUB_UPLOAD_TOKEN secret to the Worker.');
    this.token = env.GITHUB_UPLOAD_TOKEN;
    this.repo = env.GITHUB_REPO || 'naveens357/vibeshots-website';
    this.branch = env.GITHUB_BRANCH || 'main';
    if (!/^[\w.-]+\/[\w.-]+$/.test(this.repo)) throw new HttpError(503, 'GITHUB_REPO must look like owner/name.');
  }

  private async call<T>(method: string, path: string, body?: unknown, okStatuses: number[] = []): Promise<{ status: number; data: T }> {
    const res = await fetch(`${API}/repos/${this.repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'vibeshots-studio',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as T;
    if (!res.ok && !okStatuses.includes(res.status)) {
      console.error('GitHub', method, path, res.status, JSON.stringify(data).slice(0, 300));
      if (res.status === 401 || res.status === 403) throw new HttpError(502, 'GitHub refused the upload token. Check GITHUB_UPLOAD_TOKEN (Contents: Read and write on this repo).');
      throw new HttpError(502, `GitHub error (${res.status}). Try again in a minute.`);
    }
    return { status: res.status, data };
  }

  /** Text of a file at a commit (default: the branch), or null if it does not exist. */
  async readText(path: string, ref = this.branch): Promise<string | null> {
    const { status, data } = await this.call<{ content?: string; encoding?: string }>('GET', `/contents/${encodePath(path)}?ref=${ref}`, undefined, [404]);
    if (status === 404 || !data.content) return null;
    const bytes = Uint8Array.from(atob(data.content.replace(/\n/g, '')), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  /** Names of the files in a folder at a commit (empty if it does not exist). */
  async listNames(path: string, ref = this.branch): Promise<string[]> {
    const { status, data } = await this.call<{ name: string }[]>('GET', `/contents/${encodePath(path)}?ref=${ref}`, undefined, [404]);
    return status === 404 || !Array.isArray(data) ? [] : data.map((f) => f.name);
  }

  /** Stores file bytes (base64) and returns the blob sha, for a later commit. */
  async createBlob(base64: string): Promise<string> {
    const { data } = await this.call<{ sha: string }>('POST', '/git/blobs', { content: base64, encoding: 'base64' });
    return data.sha;
  }

  /**
   * Commits files on top of the branch. `build` gets the current head commit
   * and returns the files (text, or an existing blob sha); it runs again if
   * someone else pushed in between, so it always edits the latest version.
   */
  async commit(message: string, build: (headSha: string) => Promise<CommitFile[]>): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      const { data: ref } = await this.call<{ object: { sha: string } }>('GET', `/git/ref/heads/${this.branch}`);
      const files = await build(ref.object.sha);
      const { data: head } = await this.call<{ tree: { sha: string } }>('GET', `/git/commits/${ref.object.sha}`);
      const { data: tree } = await this.call<{ sha: string }>('POST', '/git/trees', {
        base_tree: head.tree.sha,
        tree: files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', ...(f.sha ? { sha: f.sha } : { content: f.text }) })),
      });
      const { data: commit } = await this.call<{ sha: string }>('POST', '/git/commits', { message, tree: tree.sha, parents: [ref.object.sha] });
      const { status } = await this.call('PATCH', `/git/refs/heads/${this.branch}`, { sha: commit.sha, force: false }, attempt === 0 ? [422] : []);
      if (status !== 422) return commit.sha;
    }
  }
}

export interface CommitFile { path: string; text?: string; sha?: string }

const encodePath =(path: string) => path.split('/').map(encodeURIComponent).join('/');
