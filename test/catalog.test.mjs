import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { render } from '../scripts/render.mjs';
import { refresh } from '../scripts/generate-catalog.mjs';

const entry = { name: 'new-tool', description: 'New tool', version: null, stars: 0, install: null };
const entries = [
  ['pi-river', 'pi-river'], ['pi-repos', '@zer020/pi-repos'],
  ['pi-skill-policy', 'pi-skill-policy'], ['pi-fireworks-quota', 'pi-fireworks-quota'],
  ['pi-zvec-grep', '@zer020/pi-zvec-grep@0.1.0'], ['pi-keygate', 'pi-keygate'],
].map(([name, pkg]) => ({ ...entry, name, version: '1.0.2', stars: 42, install: `pi install npm:${pkg}` }));

test('catalog links and ordering are independent of API order', () => {
  const all = [...entries, entry];
  const text = render(all);
  assert.equal(text, render([...all].reverse()));
  assert.match(text, /7 extensions/);
  assert.match(text, /default branch/);
  for (const [category, anchor, names] of [
    ['Providers & access', 'providers--access', ['pi-keygate', 'pi-river']],
    ['Code search', 'code-search', ['pi-repos', 'pi-zvec-grep']],
    ['Productivity', 'productivity', ['pi-skill-policy']],
    ['Usage & billing', 'usage--billing', ['pi-fireworks-quota']],
    ['Other', 'other', ['new-tool']],
  ]) {
    assert.ok(text.includes(`[${category}](#${anchor})`));
    const group = text.split(`## ${category}\n`)[1].split('\n## ')[0];
    assert.deepEqual([...group.matchAll(/\| \[([\w-]+)\]\(https:\/\/github.com\/ZeR020\//g)].map(m => m[1]), names);
  }
  assert.ok(text.includes('[pi-repos](https://github.com/ZeR020/pi-repos)'));
  assert.match(text, /\[pi-repos\].*`pi install npm:@zer020\/pi-repos`.*1\.0\.2.*42/);
  assert.ok(text.includes('`pi install npm:@zer020/pi-zvec-grep@0.1.0`'));
  assert.match(text, /\[new-tool\].*\(https:\/\/github.com\/ZeR020\/new-tool#readme\).*—.*0/);
  assert.ok(!render(entries).includes('## Other'));
});

test('description and version stay plain text within their cells', () => {
  const text = render([{ ...entry, description: 'a|b\n<img src=x> [fake](url)', version: '`|x' }]);
  const row = text.split('\n').find(line => line.includes('[new-tool]'));
  assert.match(row, /a.*b.*img.*fake/);
  assert.equal(row.split('|').length, 6);
  assert.ok(!text.includes('<img'));
  assert.ok(!text.includes('[fake](url)'));
});

test('refresh writes only changed data and preserves prior output after failures', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'catalog-'));
  t.after(() => rm(dir, { recursive: true }));
  const path = pathToFileURL(join(dir, 'README.md'));
  const load = async () => entries;
  assert.equal(await refresh(path, load), true);
  const original = await stat(path);
  assert.equal(await refresh(path, load), false);
  assert.equal((await stat(path)).ino, original.ino);
  assert.equal(await refresh(path, async () => [entry]), true);
  const before = await readFile(path, 'utf8');
  assert.match(before, /\[new-tool\]/);
  for (const fail of [async () => { throw new Error('503'); }, async () => []]) {
    await assert.rejects(refresh(path, fail));
    assert.equal(await readFile(path, 'utf8'), before);
  }
});
