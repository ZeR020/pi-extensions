import test from 'node:test';
import assert from 'node:assert/strict';
import { discover } from '../scripts/discover.mjs';

const river = {
  id: 1, name: 'pi-river', owner: { login: 'ZeR020' }, visibility: 'public',
  private: false, archived: false, fork: false, topics: ['pi-extension'],
  description: 'River provider', stargazers_count: 7,
};
const manifest = JSON.stringify({ name: 'pi-river', version: '1.2.0', description: 'From manifest' });

function github({ pages = [[river]], pkg = manifest, docs = 'pi install npm:pi-river' } = {}) {
  return async (url, options) => {
    const { origin, pathname, searchParams } = new URL(url);
    assert.equal(origin, 'https://api.github.com');
    if (pathname === '/users/ZeR020/repos') {
      const page = Number(searchParams.get('page'));
      const data = pages[page - 1];
      if (data instanceof Response) return data;
      const headers = page < pages.length ? { link: `<${origin}${pathname}?page=${page + 1}>; rel="next"` } : {};
      return Response.json(data, { headers });
    }
    assert.match(pathname, /^\/repos\/ZeR020\/(pi-river|new-tool)\/contents\/(package\.json|README\.md)$/);
    assert.match(new Headers(options.headers).get('accept'), /raw/);
    const file = pathname.endsWith('package.json') ? pkg : docs;
    if (file === null) return new Response(null, { status: 404 });
    return file instanceof Response ? file : new Response(file);
  };
}

test('filters before fetching files and deduplicates across pages', async () => {
  const excluded = [
    { private: true }, { visibility: 'private' }, { fork: true }, { archived: true },
    { name: 'pi-extensions' }, { owner: { login: 'elsewhere' } },
    { topics: ['pi-extensions'] }, { topics: [] },
  ].map((fields, i) => ({ ...river, id: i + 10, name: `skip-${i}`, ...fields }));
  const pages = [[river, ...excluded], [river, { ...river, name: 'new-tool', id: 2 }]];
  const entries = await discover(github({ pages }));
  assert.deepEqual(entries.map(e => e.name).sort(), ['new-tool', 'pi-river']);
  assert.deepEqual(entries.find(e => e.name === 'pi-river'), {
    name: 'pi-river', description: 'River provider', stars: 7, version: '1.2.0', install: 'pi install npm:pi-river',
  });
});

test('preserves the documented scoped pin, independent of repository name', async () => {
  const [entry] = await discover(github({
    pkg: JSON.stringify({ name: '@zer020/pi-zvec-grep' }),
    docs: '```bash\r\npi install npm:other\r\npi install npm:@zer020/pi-zvec-grep@0.1.0\r\n```',
  }));
  assert.equal(entry.install, 'pi install npm:@zer020/pi-zvec-grep@0.1.0');
});

for (const [name, target] of [
  ['@zer020/pi-repos', 'pi-repos'], ['pi-river', 'pi-river; echo bad'],
  ['pi-river', 'pi-river@$(whoami)'], ['not;safe', 'not;safe'],
]) {
  test(`does not recommend npm:${target} for ${name}`, async () => {
    const [entry] = await discover(github({ pkg: JSON.stringify({ name }), docs: `pi install npm:${target}` }));
    assert.equal(entry.install, null);
  });
}

test('keeps entries with missing root files and never guesses the command', async () => {
  const [noManifest] = await discover(github({ pkg: null }));
  assert.equal(noManifest.version, null);
  assert.equal(noManifest.install, null);
  const [noDocs] = await discover(github({ docs: null, pages: [[{ ...river, description: null }]] }));
  assert.equal(noDocs.description, 'From manifest');
  assert.equal(noDocs.install, null);
});

for (const [reason, input] of Object.entries({
  'second page fails': { pages: [[river], new Response(null, { status: 503 })] },
  'manifest forbidden': { pkg: new Response(null, { status: 403 }) },
  'malformed JSON': { pkg: '{' }, 'not a manifest': { pkg: '[]' },
  'no eligible repositories': { pages: [[{ ...river, topics: [] }]] },
  'incomplete repository metadata': { pages: [[river, { id: 9 }]] },
})) {
  test(`rejects incomplete results: ${reason}`, async () => {
    await assert.rejects(discover(github(input)), error => error.code !== 'ERR_ASSERTION');
  });
}
