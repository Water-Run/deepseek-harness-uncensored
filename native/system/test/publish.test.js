/** Race two independent staging files without assuming which writer wins. */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { publishExclusive } from '../packages/entry/lib/publish.js';

test('only one complete staging file wins publication', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-exclusive-'));
  const destination = join(root, 'committed');
  const stages = [join(root, 'one'), join(root, 'two')];
  t.after(async () => {
    for (const path of [...stages, destination]) await rm(path, { force: true });
    await rmdir(root);
  });
  for (const path of stages) await writeFile(path, path, { flag: 'wx' });
  const results = await Promise.allSettled(stages.map(path => publishExclusive(path, destination)));
  const winner = results.findIndex(result => result.status === 'fulfilled');
  assert.notEqual(winner, -1);
  assert.equal(results[1 - winner].reason.code, 'EEXIST');
  assert.equal(await readFile(destination, 'utf8'), stages[winner]);
  assert.equal(await readFile(stages[1 - winner], 'utf8'), stages[1 - winner]);
});
