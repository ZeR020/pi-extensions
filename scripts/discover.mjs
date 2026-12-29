const owner = 'ZeR020';
const api = 'https://api.github.com';
const installLine = /^pi install npm:((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)(?:@\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?)?$/;

async function get(request, path, file = false) {
  const headers = { Accept: file ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' };
  if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const response = await request(api + path, { headers, redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (file && response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub ${response.status} for ${path}`);
  return response;
}

function eligible(repo) {
  if (!Number.isSafeInteger(repo.id) || !repo.owner?.login || !Array.isArray(repo.topics) ||
      typeof repo.name !== 'string' || !/^[\w.-]+$/.test(repo.name) || ['.', '..'].includes(repo.name) ||
      !repo.visibility || ![repo.private, repo.archived, repo.fork].every(flag => typeof flag === 'boolean')) {
    throw new Error('Incomplete GitHub repository metadata');
  }
  return repo.owner.login === owner && repo.visibility === 'public' && !repo.private &&
    !repo.fork && !repo.archived && repo.name !== 'pi-extensions' && repo.topics.includes('pi-extension');
}

async function readEntry(request, repo) {
  const root = `/repos/${owner}/${repo.name}/contents/`;
  const manifest = await get(request, root + 'package.json', true);
  const pkg = manifest ? await manifest.json() : {};
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg) ||
      (pkg.version != null && typeof pkg.version !== 'string') || !Number.isSafeInteger(repo.stargazers_count)) {
    throw new Error(`Invalid metadata for ${repo.name}`);
  }
  const readme = await get(request, root + 'README.md', true);
  const lines = readme ? (await readme.text()).split(/\r?\n/) : [];
  const install = typeof pkg.name === 'string' && !pkg.private
    ? lines.map(line => line.trim()).find(line => installLine.exec(line)?.[1] === pkg.name)
    : null;
  return {
    name: repo.name, stars: repo.stargazers_count,
    description: repo.description?.trim() || pkg.description?.trim() || '',
    version: pkg.version?.trim() || null, install: install ?? null,
  };
}

export async function discover(request = fetch) {
  const repos = new Map();
  for (let page = 1; ; page++) {
    const response = await get(request, `/users/${owner}/repos?type=owner&per_page=100&page=${page}`);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Expected a list of repositories');
    for (const repo of rows) {
      if (eligible(repo)) repos.set(repo.id, repo);
    }
    if (!response.headers.get('link')?.includes('rel="next"')) break;
  }
  if (!repos.size) throw new Error('No opted-in public extensions found');
  const entries = [];
  for (const repo of repos.values()) entries.push(await readEntry(request, repo));
  return entries;
}
