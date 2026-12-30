import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filmSources, streamRoot, type Capabilities } from '../src/lib/filmSource';
import { siteMetadata } from '../src/lib/siteMetadata';
import { parseAnnTrainedModelImportPayload } from '../src/lib/annTrainedModelExport';
import { parseAnnSetupImportPayload } from '../src/lib/annSetupExport';

test('Landing chart styles cannot reposition Plotly marks after a studio link is followed', () => {
  // The App Router may keep this sheet active when a visitor follows Open studio.
  // A bare .point transform overrides SVG's per-song translate() attribute.
  const rules = readFileSync('src/app/launch.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(rules, /(?:^|[{},])\s*\.(?:point|trace|scatter|axis|range)\b/);
  assert.match(rules, /(?:\.launch|:where\(\.launch\))\s+\.point\s*\{/);
});

test('Shared links for the home page and each studio retain their destination', () => {
  const routes = ['/', '/cluster', '/ann'] as const;
  const descriptions = new Set();
  const titles = new Set();
  for (const route of routes) {
    const meta = siteMetadata(route);
    assert.equal(meta.alternates?.canonical, route);
    assert.equal(meta.openGraph?.url, route);
    assert.equal(meta.openGraph?.title, meta.title);
    assert.equal(meta.twitter?.title, meta.title);
    assert.equal(meta.openGraph?.description, meta.description);
    assert.ok(meta.title && meta.description);
    descriptions.add(meta.description);
    titles.add(meta.title);
  }
  assert.equal(descriptions.size, routes.length);
  assert.equal(titles.size, routes.length);
});

test('The independent film sample is a 16-second mono PCM file outside the training set', () => {
  const wav = readFileSync('public/launch/flight-sample.wav');
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 44100);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), 16 * 44100 * 2);
  assert.equal(wav.length, 44 + 16 * 44100 * 2);
  const model = readFileSync('public/launch/example-trained-model.json', 'utf8');
  assert.equal(model.includes('flight-sample.wav'), false);
});

test('Film example imports in Neural Studio with all ten tempo labels intact', () => {
  const cache = JSON.parse(readFileSync('public/default_features.json', 'utf8')).songData;
  const ordered = Object.keys(cache).sort((a, b) => cache[a].bpm - cache[b].bpm);
  const example = readFileSync('public/launch/example.json', 'utf8');
  const parsed = parseAnnSetupImportPayload(example, new Set(ordered));
  assert.ok(parsed.ok);
  assert.deepEqual([...parsed.setup.namedLists.Slow], ordered.slice(0, 6));
  assert.deepEqual([...parsed.setup.namedLists.Fast], ordered.slice(-4));
  assert.deepEqual(parsed.snapshot.selectedFeatureIds, ['rhythm']);
  assert.equal(parsed.snapshot.networkConfig.epochs, 24);
  assert.equal(parsed.externalDataset, null);
});

test('the film model can be imported with its measured feature, labels and 24-epoch configuration', () => {
  const raw = readFileSync('public/launch/example-trained-model.json', 'utf8');
  const parsed = parseAnnTrainedModelImportPayload(raw);
  assert.ok(parsed.ok);
  const cache = JSON.parse(readFileSync('public/default_features.json', 'utf8')).songData;
  const ids = Object.keys(cache).sort((a, b) => cache[a].bpm - cache[b].bpm);
  const tempos = ids.map(id => Number(cache[id].bpm));
  const mean = tempos.reduce((sum, value) => sum + value, 0) / tempos.length;
  const sd = Math.sqrt(tempos.reduce((sum, value) => sum + (value - mean) ** 2, 0) / tempos.length);
  assert.deepEqual(parsed.outputLabels, ['Slow', 'Fast']);
  assert.equal(parsed.trainingSummary.epochs, 24);
  assert.deepEqual(parsed.trainingSummary.selectedFeatureIds, ['rhythm']);
  assert.equal(parsed.labelAssignments?.assignedSongCount, 10);
  assert.equal(parsed.modelInput.songIds.length, 25);
  ids.forEach((id, i) => {
    const row = parsed.modelInput.songIds.indexOf(id);
    assert.ok(row >= 0);
    assert.ok(Math.abs(parsed.modelInput.vectors[row][0] - (tempos[i] - mean) / sd) < 1e-7);
  });
});

test('Each film starts with an MP4 index before its first media packet', () => {
  for (const layout of ['portrait', 'landscape', 'lite-portrait', 'lite-landscape', 'balanced-portrait', 'balanced-landscape']) {
    const bytes = readFileSync('public/launch/' + layout + '.mp4');
    const atoms: string[] = [];
    for (let offset = 0; offset + 8 <= bytes.length;) {
      const size = bytes.readUInt32BE(offset);
      assert.ok(size >= 8 && size <= bytes.length - offset, layout + ' has a truncated atom');
      const kind = bytes.toString('ascii', offset + 4, offset + 8);
      atoms.push(kind);
      offset += size;
    }
    assert.equal(atoms[0], 'ftyp');
    assert.ok(atoms.includes('moov') && atoms.indexOf('moov') < atoms.indexOf('mdat'));
  }
});

const caps: Capabilities = {
  native: true, preferNative: false, aligned: false, mse: true, mp4: true, webm: true, saveData: false,
};

test('Apple HLS stays native even with MediaSource, and data saving caps both engines at 360p', () => {
  for (const layout of ['portrait', 'landscape'] as const) {
    const base = streamRoot + '/' + layout;
    for (const mse of [true, false]) {
      const safari = filmSources(layout, { ...caps, mse, preferNative: true });
      assert.deepEqual(safari[0], { mode: 'native', url: base + '/master.m3u8' });
      assert.deepEqual(safari[1], { mode: 'mp4', url: base + '/start.mp4' });
    }
    const standard = filmSources(layout, caps);
    assert.deepEqual(standard[0], { mode: 'adaptive', url: base + '/master.m3u8' });
    for (const preferNative of [true, false]) {
      const metered = filmSources(layout, { ...caps, preferNative, saveData: true });
      assert.equal(metered[0].url, base + '/save.m3u8');
      assert.equal(metered[0].mode, preferNative ? 'native' : 'adaptive');
    }
    assert.ok(standard.every(s => s.url.includes(layout) && !s.url.includes('masters/')));
  }
});

test('Non-native WebKit can switch compatible AVC pictures and keep the ordinary fallback order', () => {
  for (const layout of ['portrait', 'landscape'] as const) {
    const base = streamRoot + '/' + layout;
    const mse = { ...caps, native: false, aligned: true };
    const adaptive = filmSources(layout, mse);
    assert.deepEqual(adaptive[0], { mode: 'adaptive', url: base + '/aligned.m3u8' });
    assert.deepEqual(adaptive.slice(1), filmSources(layout, caps).slice(1));
    assert.equal(filmSources(layout, { ...mse, saveData: true })[0].url, base + '/aligned-save.m3u8');
    assert.equal(filmSources(layout, { ...mse, mse: false })[0].mode, 'mp4');
  }
});

test('Progressive fallback can run without MediaSource, AVC, or reliable capability reporting', () => {
  const basic = { ...caps, native: false, mse: false };
  assert.deepEqual(filmSources('portrait', basic).map(s => s.mode), ['mp4', 'webm', 'mp4']);
  assert.deepEqual(filmSources('landscape', { ...basic, mp4: false }).map(s => s.mode), ['webm', 'mp4', 'mp4']);
  assert.deepEqual(filmSources('portrait', { ...basic, webm: false, mp4: false }), [
    { mode: 'mp4', url: streamRoot + '/portrait/start.mp4' },
    { mode: 'mp4', url: '/launch/lite-portrait.mp4' },
  ]);
});

test('All HLS levels share 48 independent one-second boundaries, measured bandwidths and the same composition', () => {
  for (const layout of ['landscape', 'portrait']) {
    const root = 'public' + streamRoot + '/' + layout + '/';
    const master = readFileSync(root + 'master.m3u8', 'utf8');
    const save = readFileSync(root + 'save.m3u8', 'utf8');
    const levels = [360, 270, 540, 720, 1080];
    const aligned = readFileSync(root + 'aligned.m3u8', 'utf8');
    const alignedSave = readFileSync(root + 'aligned-save.m3u8', 'utf8');
    const compatible = [288, 432, 576, 720];
    assert.deepEqual(save.match(/^\d+\/index.m3u8/gm), ['270/index.m3u8', '360/index.m3u8']);
    for (const line of save.trim().split('\n')) assert.ok(master.includes(line));
    assert.deepEqual(master.match(/^\d+\/index.m3u8/gm), levels.map(n => n + '/index.m3u8'));
    assert.deepEqual(aligned.match(/^\d+\/index.m3u8/gm), compatible.map(n => n + '/index.m3u8'));
    assert.deepEqual(alignedSave.match(/^\d+\/index.m3u8/gm), ['288/index.m3u8']);
    for (const line of alignedSave.trim().split('\n')) assert.ok(aligned.includes(line));
    for (const short of new Set([...levels, ...compatible])) {
      const tier = root + short + '/';
      const listing = readFileSync(tier + 'index.m3u8', 'utf8').trim();
      assert.ok(listing.includes('#EXT-X-INDEPENDENT-SEGMENTS'));
      assert.ok(listing.includes('#EXT-X-MAP:URI="init.mp4"'));
      assert.ok(listing.includes('#EXT-X-PLAYLIST-TYPE:VOD'));
      assert.ok(listing.endsWith('#EXT-X-ENDLIST'));
      const refs = listing.match(/^#EXTINF:1\.000000,\r?\n\d\d\.m4s/gm);
      assert.equal(refs?.length, 48);
      const init = readFileSync(tier + 'init.mp4');
      const avc = init.indexOf('avcC') + 5;
      assert.ok(avc > 5 && init.includes('mp4a'));
      const sizes = Array.from({length: 48}, (_, n) => {
        const name = String(n).padStart(2, '0') + '.m4s';
        assert.ok(refs?.[n].endsWith(name));
        const part = readFileSync(tier + name);
        assert.ok(part.includes('moof') && part.includes('mdat'));
        return part.byteLength;
      });
      const peak = Math.ceil(Math.max(...sizes) * 8 / 1000) * 1000;
      const mean = Math.ceil(sizes.reduce((sum, size) => sum + size, 0) * 8 / 48);
      const dimensions = [short * 16 / 9,short];
      if (layout === 'portrait') dimensions.reverse();
      const description = 'BANDWIDTH=' + peak + ',AVERAGE-BANDWIDTH=' + mean +
        ',RESOLUTION=' + dimensions.join('x') + ',FRAME-RATE=30.000,CODECS="avc1.' +
        init.toString('hex',avc,avc+3) + ',mp4a.40.2"';
      if (levels.includes(short)) assert.ok(master.includes(description));
      if (compatible.includes(short)) {
        assert.ok(aligned.includes(description));
        assert.ok(dimensions.every(n => n % 16 === 0));
        assert.equal(init.toString('hex', avc, avc + 3), '4d401f');
      }
      if (short <= 360) assert.ok(init.byteLength + sizes[0] < 102400);
    }
    const mp4 = readFileSync(root + 'start.mp4');
    assert.ok(mp4.indexOf('moov') > 0 && mp4.indexOf('moov') < mp4.indexOf('mdat'));
    assert.ok(mp4.byteLength < 3500000);
    const webm = readFileSync(root + 'compat.webm');
    assert.equal(webm.readUInt32BE(), 0x1a45dfa3);
    assert.ok(webm.includes('V_VP9') && webm.includes('A_OPUS'));
  }
});

test('Caption starts and ends are shared by both languages and layouts without ambiguous boundaries', () => {
  const timeline = (file: string) => readFileSync('public/launch/' + file + '.vtt', 'utf8')
    .split(/\r?\n/)
    .filter(line => line.includes(' --> '))
    .map(line => {
      const match = line.match(/^00:00:(\d{2}\.\d{3}) --> 00:00:(\d{2}\.\d{3}) line:\d+%$/);
      assert.ok(match, line);
      return [Number(match[1]), Number(match[2])];
    });
  const wide = timeline('en');
  assert.equal(wide.length, 16);
  for (const [index, [start, end]] of wide.entries()) {
    assert.ok(0 <= start && start < end && end <= 48);
    if (index > 0) assert.ok(start > wide[index - 1][1]);
  }
  for (const layout of ['en-portrait', 'zh-Hans', 'zh-Hans-portrait']) {
    assert.deepEqual(timeline(layout), wide);
  }
});
