import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const entry = fileURLToPath(new URL('./plan.mjs', import.meta.url));
const invoke = (...args: string[]) =>
  execFileSync(process.execPath, [entry, ...args], { encoding: 'utf8' });
test('CLI exports a proposed project that can be planned again', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'coolparcel-'));
  const path = join(dir, 'test.geojson');
  try {
    await writeFile(path, invoke('--demo', 'recommended'));
    const summary = JSON.parse(invoke(path));
    assert.equal(summary.selected.rank, 1);
    assert.equal(summary.selected.minCovered, 7314);
    assert.equal(summary.feasible, 67);
    assert.equal(JSON.parse(invoke(path, 'routes')).type, 'FeatureCollection');
    assert.equal(invoke(path, 'plans').trim().split('\n').length, 68);
    await writeFile(path, '{}');
    const bad = spawnSync(process.execPath, [entry, path], { encoding: 'utf8' });
    assert.equal(bad.status, 2);
    assert.equal(bad.stdout, '');
  } finally {
    await rm(path, { force: true });
    await rmdir(dir);
  }
});
