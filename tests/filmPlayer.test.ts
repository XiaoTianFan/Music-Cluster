import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FilmSession, type FilmStatus } from '../src/lib/filmPlayer';

// A DOM-free native HLS element. Node runs each test file in its own process.
const pending = new Map<number, () => void>();
let timer = 0;
let timeoutMs = 0;
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: {
    setTimeout(f: () => void, delay: number) {
      timeoutMs = delay;
      pending.set(++timer, f);
      return timer;
    },
    clearTimeout(n: number) {
      pending.delete(n);
    },
  },
});
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { vendor: 'Apple Computer, Inc.' },
});

class NativeVideo extends EventTarget {
  src = '';
  muted = false;
  paused = true;
  ended = false;
  error: Error | null = null;
  currentTime = 0;
  duration = 48;
  readyState = 0;
  seeking = false;
  videoWidth = 360;
  videoHeight = 640;
  attempts: [string, boolean][] = [];
  loads: string[] = [];
  deny = 0;
  canPlayType(type: string) {
    return type.includes('webm') ? '' : 'probably';
  }
  load() {
    this.error = null;
    this.readyState = 0;
    this.currentTime = 0;
    this.loads.push(this.src);
  }
  play() {
    this.attempts.push([this.src, this.muted]);
    if (this.deny-- > 0) return Promise.reject(new DOMException('Gesture needed', 'NotAllowedError'));
    this.paused = false;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  }
  available() {
    this.readyState = 4;
    this.dispatchEvent(new Event('loadedmetadata'));
    if (!this.paused) this.dispatchEvent(new Event('playing'));
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
  fail() {
    this.error = new Error('Test network interruption');
    this.dispatchEvent(new Event('error'));
  }
}

function setup() {
  const video = new NativeVideo();
  const states: FilmStatus[] = [];
  const session = new FilmSession(video as unknown as HTMLVideoElement, 'portrait', (s) => states.push(s));
  return { video, session, status: () => states.at(-1) };
}

test('An Apple tap calls native play synchronously and never reloads for resize or a track error', () => {
  const { video, session, status } = setup();
  assert.equal(video.loads.length, 0);
  session.play();
  assert.deepEqual(video.attempts, [['/launch/stream/v1/portrait/master.m3u8', false]]);
  video.available();
  video.dispatchEvent(new Event('error')); // No MediaError on the element.
  video.videoWidth = 720;
  video.videoHeight = 1280;
  video.dispatchEvent(new Event('resize'));
  assert.equal(status()?.phase, 'ready');
  assert.equal(status()?.resolution, 720);
  assert.equal(video.loads.length, 1);
  assert.equal(pending.size, 0);
  session.destroy();
});

test('A sound rejection gets one inline muted attempt, preserving the same clock', async () => {
  const { video, session, status } = setup();
  video.deny = 1;
  session.play();
  await Promise.resolve();
  assert.deepEqual(
    video.attempts.map((a) => a[1]),
    [false, true],
  );
  video.available();
  assert.equal(status()?.silent, true);
  session.enableSound();
  assert.equal(video.muted, false);
  assert.equal(status()?.silent, false);
  assert.equal(video.loads.length, 1);
  session.destroy();
});

test('An explicit second tap after a strict autoplay refusal uses the already loaded media', async () => {
  const { video, session, status } = setup();
  video.deny = 2;
  session.play();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(status()?.phase, 'blocked');
  assert.equal(pending.size, 0);
  session.play();
  video.available();
  assert.equal(status()?.phase, 'ready');
  assert.equal(video.muted, false);
  assert.equal(video.loads.length, 1);
  session.destroy();
});

test('A real error resumes the same edit at the last position and exhaustion is bounded', () => {
  const { video, session, status } = setup();
  session.play();
  video.available();
  video.currentTime = 17.42;
  video.dispatchEvent(new Event('timeupdate'));
  video.fail();
  assert.match(video.src, /portrait\/start\.mp4$/);
  video.available();
  assert.equal(video.currentTime, 17.42);
  assert.equal(status()?.mode, 'mp4');
  video.fail();
  assert.equal(video.src, '/launch/lite-portrait.mp4');
  video.fail();
  assert.equal(status()?.phase, 'failed');
  video.fail();
  assert.equal(video.loads.length, 3);
  assert.equal(pending.size, 0);
  session.destroy();
});

test('A stalled start tries the next source, pausing and leaving cancel all pending retries', async () => {
  const { video, session } = setup();
  session.play();
  assert.equal(pending.size, 1);
  pending.get(timer)!();
  assert.match(video.src, /start\.mp4$/);
  session.pause();
  assert.equal(pending.size, 0);
  video.deny = 2;
  session.play();
  session.destroy();
  await Promise.resolve();
  video.fail();
  assert.equal(video.loads.length, 2);
  assert.equal(pending.size, 0);
});

test('A mid-film stall has a short deadline, survives repeated waiting, and restores the playhead', () => {
  const { video, session, status } = setup();
  session.play();
  assert.equal(timeoutMs, 6500);
  video.available();
  video.currentTime = 9.175;
  video.readyState = 2;
  video.dispatchEvent(new Event('waiting'));
  const stalled = timer;
  assert.equal(timeoutMs, 2400);
  video.dispatchEvent(new Event('waiting'));
  assert.equal(timer, stalled);
  pending.get(stalled)!();
  assert.match(video.src, /start\.mp4$/);
  video.available();
  assert.equal(video.currentTime, 9.175);
  assert.equal(status()?.phase, 'ready');
  assert.equal(pending.size, 0);
  session.destroy();
});

test('A user seek during a stall gets a fresh deadline and successful playback cancels it', () => {
  const { video, session } = setup();
  session.play();
  video.available();
  video.currentTime = 7;
  video.dispatchEvent(new Event('waiting'));
  const stalled = timer;
  video.seeking = true;
  video.currentTime = 31;
  video.dispatchEvent(new Event('seeking'));
  assert.equal(pending.has(stalled), false);
  assert.equal(timeoutMs, 6500);
  video.seeking = false;
  video.dispatchEvent(new Event('playing'));
  assert.equal(pending.size, 0);
  assert.equal(video.loads.length, 1);
  session.destroy();
});
