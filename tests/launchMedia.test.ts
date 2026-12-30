import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decoderLimit, filmTier } from '../src/lib/filmSource';
import { siteMetadata } from '../src/lib/siteMetadata';
import { parseAnnTrainedModelImportPayload } from '../src/lib/annTrainedModelExport';
import { parseAnnSetupImportPayload } from '../src/lib/annSetupExport';

test('Landing chart styles cannot reposition Plotly marks after a studio link is followed', () => {
  // The App Router may keep this sheet active when a visitor follows Open Cluster.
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

test('Launch player uses a conservative file for uncertain, slow or metered connections', () => {
  const fastImage = { transferSize: 350000, requestStart: 20, responseEnd: 270 };
  const slowImage = { ...fastImage, responseEnd: 2220 };
  assert.equal(filmTier('standard'), 'lite');
  assert.equal(filmTier('standard', { downlink: 1.5 }), 'lite');
  assert.equal(filmTier('standard', { downlink: 14 }), 'standard');
  assert.equal(filmTier('standard', { downlink: 14 }, [slowImage]), 'lite');
  assert.equal(filmTier('standard', undefined, [fastImage]), 'standard');
  assert.equal(filmTier('standard', { saveData: true }, [fastImage]), 'lite');
  assert.equal(filmTier('standard', { effectiveType: '3g' }, [fastImage]), 'lite');
  assert.equal(filmTier('standard', undefined, [{ ...fastImage, transferSize: 0 }]), 'lite');
  assert.equal(filmTier('standard', undefined, [{ ...fastImage, requestStart: 0 }]), 'lite');
  assert.equal(filmTier('standard', undefined, [{ ...fastImage, responseEnd: 20 }]), 'lite');
  assert.equal(filmTier('standard', undefined, [slowImage, fastImage]), 'lite');
});

test('First-screen play can use the aggregate throughput of previously loaded assets', () => {
  const early = { transferSize: 55000, requestStart: 10, responseEnd: 100 };
  const late = { transferSize: 55000, requestStart: 20, responseEnd: 110 };
  assert.equal(filmTier('standard', undefined, [early]), 'lite');
  assert.equal(filmTier('standard', undefined, [late, early]), 'standard');
  assert.equal(filmTier('balanced', undefined, [early, late]), 'balanced');
  assert.equal(filmTier('standard', undefined, [early, { ...late, responseEnd: 205 }]), 'balanced');
  assert.equal(filmTier('standard', undefined, [early, { ...late, responseEnd: 250 }]), 'lite');
  assert.equal(filmTier('standard', { effectiveType: '3g' }, [early, late]), 'lite');
  assert.equal(filmTier('standard', { downlink: 14 }, [{ ...early, responseEnd: 300 }, { ...late, responseEnd: 440 }]), 'lite');
});

test('The film stays within the decoder limit even on a fast connection', () => {
  const smooth = { supported: true, smooth: true, powerEfficient: true };
  const soft = { ...smooth, powerEfficient: false };
  const choppy = { ...soft, smooth: false };
  assert.equal(decoderLimit(smooth, smooth), 'standard');
  assert.equal(decoderLimit(soft, soft), 'balanced');
  assert.equal(decoderLimit(choppy, smooth), 'balanced');
  assert.equal(decoderLimit(), 'balanced');
  assert.equal(decoderLimit(choppy, choppy), 'lite');
  assert.equal(decoderLimit(undefined, { ...smooth, supported: false }), 'lite');
  assert.equal(filmTier('standard', { downlink: 4.49 }), 'lite');
  assert.equal(filmTier('standard', { downlink: 4.5 }), 'balanced');
  assert.equal(filmTier('standard', { downlink: 7.99 }), 'balanced');
  assert.equal(filmTier('standard', { downlink: 8 }), 'standard');
  assert.equal(filmTier('balanced', { downlink: 50 }), 'balanced');
  assert.equal(filmTier('lite', { downlink: 50 }), 'lite');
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
