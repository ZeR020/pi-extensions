import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { discover } from './discover.mjs';
import { render } from './render.mjs';

export async function refresh(path, load = discover) {
  const entries = await load();
  if (!entries.length) throw new Error('Refusing to write an empty catalog');
  const text = render(entries);
  try {
    if (await readFile(path, 'utf8') === text) return false;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const temp = new URL(`.catalog-${crypto.randomUUID()}.tmp`, path);
  try {
    await writeFile(temp, text, { flag: 'wx' });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
  return true;
}

if (import.meta.main) {
  const changed = await refresh(new URL('../README.md', import.meta.url));
  console.log(changed ? 'Updated README.md' : 'Catalog unchanged');
}
