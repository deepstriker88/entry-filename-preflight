import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
function run(input, args = []) {
  const dir = mkdtempSync(join(tmpdir(), 'entry-preflight-'));
  const paths = ['input', 'output', 'errors'].map((name) => join(dir, name));
  const descriptors = [];
  try {
    writeFileSync(paths[0], input);
    descriptors.push(openSync(paths[0], 'r'));
    descriptors.push(openSync(paths[1], 'w'));
    descriptors.push(openSync(paths[2], 'w'));
    const result = spawnSync(process.execPath, [cli, ...args], {
      stdio: descriptors, timeout: 5000,
    });
    assert.ifError(result.error);
    return {
      status: result.status,
      stdout: readFileSync(paths[1], 'utf8'),
      stderr: readFileSync(paths[2], 'utf8'),
    };
  } finally {
    for (const descriptor of descriptors) closeSync(descriptor);
    rmSync(dir, { recursive: true, force: true });
  }
}
const config = (filename, entry = { kiosk: './kiosk.js', inventory: './inventory.js' }) =>
  JSON.stringify({ entry, output: { filename } });

test('reports both entry names for a shared literal filename', () => {
  const result = run(config('scripts/dashboard.js'));
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), {
    collisions: [{ filename: 'scripts/dashboard.js', entries: ['kiosk', 'inventory'] }],
  });
});

test('README examples report the expected literal collision and name expansion', () => {
  const entry = { portal: './portal.js', reports: './reports.js' };
  const collision = run(config('screen.js', entry));
  assert.equal(collision.status, 1);
  assert.equal(collision.stdout, '{"collisions":[{"filename":"screen.js","entries":["portal","reports"]}]}\n');
  for (const pattern of ['pages/[name].js', '[name]/[name].js']) {
    const distinct = run(config(pattern, entry));
    assert.equal(distinct.status, 0);
    assert.equal(distinct.stdout, '{"collisions":[]}\n');
  }
});

test('one named entry can use a literal filename', () => {
  const result = run(config('one.js', { kiosk: './kiosk.js' }));
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '{"collisions":[]}\n');
});

test('rejects malformed, unsupported, oversized, and invalid UTF-8 input', () => {
  const many = Object.fromEntries(Array.from({ length: 257 }, (_, i) => ['entry' + i, './src.js']));
  for (const input of [
    'module.exports = {}', '[{}]', '{}', config('[contenthash].js'),
    config('../screen.js'), config('/screen.js'), config('C:\\screen.js'),
    config('screen.js', { kiosk: { import: './kiosk.js', filename: 'other.js' } }),
    config('screen.js', {}), config('screen.js', { kiosk: ' ' }),
    config('screen.js', many), ' '.repeat(65537), Buffer.from([0xff]),
  ]) {
    const result = run(input);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.notEqual(result.stderr, '');
  }
});

test('treats special object keys as ordinary entry names', () => {
  const result = run(config('asset.js', { ['__proto__']: './a.js', constructor: './b.js' }));
  assert.deepEqual(JSON.parse(result.stdout).collisions[0].entries, ['__proto__', 'constructor']);
});

test('unexpected arguments return a usage error', () => {
  const result = run('', ['config.json']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Usage/);
});

test('portable mode catches case-only collisions without changing exact mode', () => {
  const input = config('pages/[name].js', { Home: './a.js', home: './b.js' });
  assert.equal(run(input).status, 0);
  const result = run(input, ['--portable']);
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout), { collisions: [{ filename: 'pages/Home.js', entries: ['Home', 'home'] }] });
});

test('portable mode rejects reserved or trailing-dot expanded path segments', () => {
  for (const name of ['CON', 'aux', 'LPT9']) {
    assert.equal(run(config('[name].js', { [name]: './x.js' }), ['--portable']).status, 2);
  }
  assert.equal(run(config('pages./[name].js'), ['--portable']).status, 2);
  assert.equal(run(config('pages/[name].js'), ['--portable']).status, 0);
});
