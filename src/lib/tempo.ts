export type Track = { name: string; bpm: number };

// In one dimension optimal k-means clusters are contiguous in tempo order.
// Compare every possible last break. This avoids random restarts on the demo.
export function partition(tracks: Track[], k: number) {
  const n = tracks.length;
  if (!Number.isInteger(k) || k < 1 || k > n) throw new RangeError("Invalid k");
  const costs = Array.from({ length: k + 1 }, () =>
    Array<number>(n + 1).fill(Infinity),
  );
  const breaks = costs.map((row) => row.slice());
  costs[0][0] = 0;
  for (let g = 1; g <= k; g++)
    for (let end = g; end <= n; end++) {
      let sum = 0,
        squares = 0;
      for (let i = end - 1; i >= g - 1; i--) {
        const x = tracks[i].bpm;
        sum += x;
        squares += x * x;
        const cost = costs[g - 1][i] + squares - (sum * sum) / (end - i);
        if (cost < costs[g][end]) {
          costs[g][end] = cost;
          breaks[g][end] = i;
        }
      }
    }
  const groups: Track[][] = [];
  for (let end = n, g = k; g; g--) {
    const first = breaks[g][end];
    groups.unshift(tracks.slice(first, end));
    end = first;
  }
  return groups;
}
