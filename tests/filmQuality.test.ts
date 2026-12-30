import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DecodeLimit } from '../src/lib/filmQuality';
import { adaptiveStart } from '../src/lib/filmSource';

test('Chromium hints match only the initial one-second rendition in either layout', () => {
  for (const view of ['landscape', 'portrait']) {
    const root = '/launch/stream/v1/' + view + '/';
    const files = ['index.m3u8', 'init.mp4', '00.m4s'];
    assert.deepEqual(adaptiveStart(root + 'master.m3u8', 'Google Inc.'), {
      level: 1, preload: files.map(name => root + '360/' + name),
    });
    assert.deepEqual(adaptiveStart(root + 'save.m3u8', 'Google Inc.'), {
      level: 0, preload: files.map(name => root + '270/' + name),
    });
  }
});

test('No forced preloads for WebKit, unknown vendors or the compatibility playlist', () => {
  for (const vendor of ['Apple Computer, Inc.', '']) {
    assert.deepEqual(adaptiveStart('/master.m3u8', vendor), { level: 1, preload: [] });
    assert.deepEqual(adaptiveStart('/save.m3u8', vendor), { level: 0, preload: [] });
  }
  for (const vendor of ['Apple Computer, Inc.', 'Google Inc.', '']) {
    assert.deepEqual(adaptiveStart('/aligned.m3u8', vendor), { level: 0, preload: [] });
    assert.deepEqual(adaptiveStart('/aligned-save.m3u8', vendor), { level: 0, preload: [] });
  }
});

function sample(totalVideoFrames: number, droppedVideoFrames: number) {
  return { totalVideoFrames, droppedVideoFrames };
}

test('A brief frame drop in the opening does not lock the film to low quality', () => {
  const decoder = new DecodeLimit();
  assert.equal(decoder.measure(1, sample(9, 0)), Infinity);
  assert.equal(decoder.measure(1, sample(100, 14)), Infinity);
  assert.equal(decoder.measure(1, sample(201, 15)), Infinity);
  assert.equal(decoder.measure(3, sample(302, 30)), Infinity);
});

test('Sustained pressure limits one level and two smooth windows release the limit', () => {
  const decoder = new DecodeLimit();
  decoder.measure(3, sample(5, 0));
  assert.equal(decoder.measure(3, sample(95, 10)), Infinity);
  assert.equal(decoder.measure(3, sample(185, 20)), 2);
  assert.equal(decoder.measure(2, sample(274, 21)), 2);
  assert.equal(decoder.measure(-1), 2);
  assert.equal(decoder.measure(2, sample(275, 21)), 2);
  assert.equal(decoder.measure(2, sample(365, 24)), Infinity);
});

test('Severe frame loss reacts at once and the lowest level can recover', () => {
  const decoder = new DecodeLimit();
  decoder.measure(1, sample(10, 0));
  assert.equal(decoder.measure(1, sample(110, 22)), 0);
  assert.equal(decoder.measure(0, sample(210, 50)), 0);
  assert.equal(decoder.measure(0, sample(310, 50)), 0);
  assert.equal(decoder.measure(0, sample(410, 51)), Infinity);
});

test('A seek, a replay or a new counter sequence discards old decoder pressure', () => {
  const decoder = new DecodeLimit();
  decoder.measure(2, sample(5, 0));
  assert.equal(decoder.measure(2, sample(115, 44)), 1);
  decoder.reset();
  assert.equal(decoder.measure(2, sample(115, 44)), Infinity);
  assert.equal(decoder.measure(2, sample(218, 75)), 1);
  assert.equal(decoder.measure(2, sample(1, 0)), Infinity);
});
