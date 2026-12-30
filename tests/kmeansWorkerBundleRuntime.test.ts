import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerBundleHarness } from './helpers/workerBundleHarness';

const reducedData = [[0, 0], [1, 2], [2, 1], [7, 8], [8, 7], [9, 9]];
const initialize = {
  type: 'initializeTraining',
  payload: { k: 2, reducedData, songIds: reducedData.map((_, i) => 'track-' + i) },
};

test('a burst of K-means steps uses successive centroids, then resets in request order', async () => {
  const worker = createWorkerBundleHarness('kmeans-worker.bundled.js');
  await Promise.all([
    worker.send(initialize),
    ...Array.from({ length: 5 }, () => worker.send({ type: 'runNextStep' })),
    worker.send({ type: 'resetTraining' }),
    worker.send({ type: 'runNextStep' }),
  ]);
  assert.deepEqual(worker.messages.map(m => m.type), [
    'initializationComplete', ...Array(5).fill('stepComplete'), 'resetComplete', 'kmeansError',
  ]);
  const replies = worker.messages.filter(m => m.type === 'stepComplete');
  assert.deepEqual(replies.map(m => m.payload.iteration), [1, 2, 3, 4, 5]);
  let centers: number[][] = worker.messages[0].payload.initialCentroids;
  for (const { payload } of replies) {
    const assignments = reducedData.map(([x, y]) => {
      const distances = centers.map(([cx, cy]) => (cx - x) ** 2 + (cy - y) ** 2);
      return distances.indexOf(Math.min(...distances));
    });
    assert.deepEqual(Array.from(payload.assignments), assignments);
    centers.forEach((center, k) => {
      const members = reducedData.filter((_, i) => assignments[i] === k);
      center.forEach((value, dim) => {
        const expected = members.length
          ? members.reduce((sum, row) => sum + row[dim], 0) / members.length : value;
        assert.ok(Math.abs(payload.centroids[k][dim] - expected) < 1e-5);
      });
    });
    centers = payload.centroids;
  }
  await worker.send(initialize);
  await worker.send({ type: 'runNextStep' });
  assert.equal(worker.messages.at(-1)?.payload.iteration, 1);
});
