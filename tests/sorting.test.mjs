import test from "node:test";
import assert from "node:assert/strict";
import { sortTrace } from "../apps/simulate/simulations/computation/sort.js";

test("sorting algorithms produce ascending results and preserve their input", () => {
  for (const algorithm of ["bubble", "insertion", "selection"]) {
    const input = [3, 0, 3, 1, 100];
    const result = sortTrace(algorithm, input);
    assert.deepEqual(result.sorted, [0, 1, 3, 3, 100]);
    assert.deepEqual(input, [3, 0, 3, 1, 100]);
    assert.deepEqual(result.steps[0].values, input);
    assert.deepEqual(result.steps.at(-1).values, result.sorted);
    assert.deepEqual(result.steps.at(-1).active, []);
    assert.deepEqual(sortTrace(algorithm, [7]).sorted, [7]);
  }
});

test("sort traces count comparisons and actual swaps", () => {
  for (const [algorithm, swaps] of [["bubble", 3], ["insertion", 3], ["selection", 1]]) {
    const result = sortTrace(algorithm, [3, 2, 1]);
    assert.equal(result.comparisons, 3);
    assert.equal(result.swaps, swaps);
    assert.equal(result.steps.at(-1).comparisons, 3);
    assert.equal(result.steps.at(-1).swaps, swaps);
  }
  assert.equal(sortTrace("bubble", [1, 2, 3]).comparisons, 2);
});

test("sorting rejects invalid algorithms and inputs", () => {
  assert.throws(() => sortTrace("other", [1]), /Unsupported/);
  for (const values of [[], [NaN], [-1], [101], [1.5], Array(13).fill(1)]) {
    assert.throws(() => sortTrace("bubble", values), /1 to 12 integers/);
  }
});
