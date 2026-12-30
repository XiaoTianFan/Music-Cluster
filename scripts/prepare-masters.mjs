// Keep the original 60 fps MP4s independent of transcoding and hosted from
// Next's public directory. Each source piece stays below GitHub's file limit.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'media/masters/v1');
const output = join(root, 'public/launch/masters/v1');
const index = join(source, 'manifest.json');
const layouts = ['landscape', 'portrait'];
const file = (layout) => 'music-cluster-' + layout + '.mp4';
const piece = (layout, n) => join(source, layout + '-' + String(n).padStart(2, '0') + '.part');

async function pack(from) {
  // Write a new version only. Never replace the sources of a public URL.
  await mkdir(join(root, 'media/masters'), { recursive: true });
  await mkdir(source);
  const sizes = {};
  const step = 40_000_000;
  for (const layout of layouts) {
    const original = resolve(from, file(layout));
    const { size } = await stat(original);
    const hash = createHash('sha256');
    let count = 0;
    for (let start = 0; start < size; start += step) {
      const fragment = createReadStream(original, {
        highWaterMark: 1024 * 1024,
        start,
        end: Math.min(size, start + step) - 1,
      });
      fragment.on('data', (chunk) => hash.update(chunk));
      await pipeline(fragment, createWriteStream(piece(layout, count++), { flags: 'wx' }));
    }
    sizes[layout] = { size, count, sha256: hash.digest('hex') };
  }
  await writeFile(index, JSON.stringify(sizes, null, 2) + '\n');
}

async function prepare() {
  const manifest = JSON.parse(await readFile(index, 'utf8'));
  await mkdir(output, { recursive: true });
  for (const layout of layouts) {
    const { size, count, sha256 } = manifest[layout];
    const target = join(output, file(layout));
    const hash = createHash('sha256');
    const temp = target + '.' + process.pid + '.tmp';
    async function* parts() {
      for (let i = 0; i < count; ++i) {
        for await (const chunk of createReadStream(piece(layout, i), { highWaterMark: 1024 * 1024 })) {
          hash.update(chunk);
          yield chunk;
        }
      }
    }
    try {
      await pipeline(parts(), createWriteStream(temp, { flags: 'wx' }));
      if ((await stat(temp)).size !== size || hash.digest('hex') !== sha256) {
        throw new Error('Launch master failed verification: ' + file(layout));
      }
      await rename(temp, target);
      console.log('Verified ' + file(layout) + ' (' + size + ' bytes)');
    } finally {
      await rm(temp, { force: true });
    }
  }
}

if (process.argv[2] === '--pack') await pack(process.argv[3]);
await prepare();
