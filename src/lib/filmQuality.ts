type Counters = Pick<
  VideoPlaybackQuality,
  "totalVideoFrames" | "droppedVideoFrames"
>;

// Let HLS choose against bandwidth and screen size. Only intervene when the
// display is actually missing frames. One busy scene must not permanently
// exclude a rendition, including on replay.
export class DecodeLimit {
  private sample?: Counters;
  private bad = 0;
  private good = 0;
  private limit = Infinity;

  reset() {
    this.sample = undefined;
    this.good = this.bad = 0;
    this.limit = Infinity;
  }

  measure(level: number, counters?: Counters) {
    if (!counters || level < 0) return this.limit;
    const before = this.sample;
    if (!before || counters.totalVideoFrames < before.totalVideoFrames) {
      this.reset();
      this.sample = counters;
      return this.limit;
    }

    // Use displayed time (90 frames at 30 fps). Idle and hidden tabs do
    // not build up a backlog of timers or count as successful decoding.
    const frames = counters.totalVideoFrames - before.totalVideoFrames;
    if (frames < 90) return this.limit;
    const lost = counters.droppedVideoFrames - before.droppedVideoFrames;
    this.sample = counters;
    const ratio = lost / frames;
    if (ratio > 0.1) {
      this.good = 0;
      this.bad++;
      if (ratio >= 0.22 || this.bad >= 2) {
        this.limit = Math.min(this.limit, Math.max(0, level - 1));
        this.bad = 0;
      }
    } else {
      this.bad = 0;
      if (++this.good >= 2) this.limit = Infinity;
    }
    return this.limit;
  }
}
