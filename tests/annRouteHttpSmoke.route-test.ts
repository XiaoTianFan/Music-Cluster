import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { annWorkerAssetPaths } from '../src/lib/annWorkerAssets';

const host = '127.0.0.1';
const nextBin = join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');

function delay(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

function getOpenPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, host, () => {
      const address = server.address();
      server.close(() => {
        if (!address || typeof address === 'string') {
          reject(new Error('Could not allocate an HTTP smoke-test port.'));
          return;
        }
        resolve(address.port);
      });
    });
  });
}

function startNextDev(port: number): { child: ChildProcessWithoutNullStreams; getOutput: () => string } {
  let output = '';
  const child = spawn(process.execPath, [
    nextBin,
    'dev',
    '--turbopack',
    '--hostname',
    host,
    '--port',
    String(port),
  ], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
    },
  });

  const appendOutput = (chunk: Buffer) => {
    output += chunk.toString('utf8');
    if (output.length > 10000) output = output.slice(-10000);
  };

  child.stdout.on('data', appendOutput);
  child.stderr.on('data', appendOutput);

  return {
    child,
    getOutput: () => output,
  };
}

async function stopNextDev(child: ChildProcessWithoutNullStreams): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;

  child.kill();
  const exited = once(child, 'exit').then(() => true);
  const timedOut = delay(5000).then(() => false);
  if (!(await Promise.race([exited, timedOut]))) {
    child.kill('SIGKILL');
    await once(child, 'exit');
  }
}

async function waitForAnnRoute(
  url: string,
  child: ChildProcessWithoutNullStreams,
  getOutput: () => string
): Promise<{ status: number; html: string }> {
  const deadline = Date.now() + 70000;
  let lastError: unknown = null;

  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`Next dev server exited before /ann responded.\n${getOutput()}`);
    }

    try {
      const response = await fetch(url);
      if (response.ok) {
        return {
          status: response.status,
          html: await response.text(),
        };
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }

    await delay(1000);
  }

  throw new Error(`Timed out waiting for /ann. Last error: ${String(lastError)}\n${getOutput()}`);
}

async function assertWorkerAssetsServed(baseUrl: string): Promise<void> {
  for (const assetPath of annWorkerAssetPaths) {
    const response = await fetch(new URL(assetPath, baseUrl), { method: 'HEAD' });
    assert.equal(response.status, 200, `${assetPath} should be served by Next dev`);
    assert.match(
      response.headers.get('content-type') ?? '',
      /javascript|octet-stream/i,
      `${assetPath} should be served as a script-like asset`
    );
  }
}

test('Launch, Cluster and ANN serve separate routes through Next dev', { timeout: 300000 }, async () => {
  const port = await getOpenPort();
  const url = `http://${host}:${port}/ann`;
  const { child, getOutput } = startNextDev(port);

  try {
    const { status, html } = await waitForAnnRoute(url, child, getOutput);

    assert.equal(status, 200);
    assert.match(html, /<title>Neural Network Studio \| Music Cluster<\/title>/);
    assert.match(html, /Loading\.\.\./);
    assert.match(html, /src_app_ann_page_tsx/);
    assert.match(html, /ClientPageRoot/);
    assert.doesNotMatch(html, /Application error|Unhandled Runtime Error|nextjs-portal|__nextjs_original-stack-frames/i);
    await assertWorkerAssetsServed(url);

    const welcome = await fetch(new URL('/', url));
    assert.equal(welcome.status, 200);
    const landing = await welcome.text();
    assert.match(landing, /id="overview"/);
    assert.match(landing, /id="demo"/);
    assert.match(landing, /id="film"/);
    assert.match(landing, /href="\/cluster"/);
    assert.match(landing, /href="\/ann"/);
    assert.doesNotMatch(landing, /data-ann-layout-wrapper|data-cluster-shell/);
    const actions = landing.match(/<div class="actions">([\s\S]*?)<\/div>/)?.[1] ?? '';
    assert.match(actions, /<a [^>]*href="\/cluster"[^>]*>Open studio/);
    assert.match(actions, /<button [^>]*disabled[^>]*>Open studio/);
    assert.match(actions, /href="#film"/);
    assert.doesNotMatch(landing, /Try demo|Studio info/);
    assert.match(landing, /Rotate to landscape to open a studio/);
    assert.match(landing, /<video [^>]*playsinline/i);
    assert.match(landing, /Open MP4/);
    for (const layout of ['landscape', 'portrait']) {
      assert.ok(landing.includes('/launch/masters/v1/music-cluster-' + layout + '.mp4'));
      const manifest = await fetch(new URL('/launch/stream/v1/' + layout + '/master.m3u8', url));
      assert.equal(manifest.status, 200);
      assert.match(manifest.headers.get('content-type') ?? '', /application\/vnd\.apple\.mpegurl/i);
      assert.match(await manifest.text(), /^#EXTM3U/);
      const playback = await fetch(new URL('/launch/stream/v1/' + layout + '/start.mp4', url), {
        headers: { Range: 'bytes=0-1' },
      });
      assert.equal(playback.status, 206);
      assert.match(playback.headers.get('content-type') ?? '', /video\/mp4/i);
      assert.match(playback.headers.get('content-range') ?? '', /^bytes 0-1\/\d+$/);
      assert.equal((await playback.arrayBuffer()).byteLength, 2);
    }

    const cluster = await fetch(new URL('/cluster', url));
    assert.equal(cluster.status, 200);
    const workspace = await cluster.text();
    assert.match(workspace, /<title>Cluster Studio \| Music Cluster<\/title>/);
    assert.doesNotMatch(workspace, /id="demo"|Application error|Unhandled Runtime Error/i);
  } finally {
    await stopNextDev(child);
  }
});
