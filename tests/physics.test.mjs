import test from "node:test";
import assert from "node:assert/strict";
import { calculateProjectile, projectileAtTime } from "../apps/simulate/simulations/physics/math.js";
import { SIMULATIONS } from "../apps/simulate/registry.js";

test("calculates a ground-level projectile", () => {
  const result = calculateProjectile({ speed: 20, angle: 45, height: 0, gravity: 9.81 });
  assert.ok(Math.abs(result.range - 400 / 9.81) < 1e-10);
  assert.ok(Math.abs(result.flightTime - 2 * 20 * Math.sin(Math.PI / 4) / 9.81) < 1e-10);
  assert.ok(Math.abs(result.maxHeight - 200 / (2 * 9.81)) < 1e-10);
});

test("handles height, vertical launches, and invalid inputs", () => {
  const result = calculateProjectile({ speed: 0, angle: 90, height: 10, gravity: 10 });
  assert.ok(Math.abs(result.flightTime - Math.sqrt(2)) < 1e-10);
  assert.equal(result.range, 0);
  assert.equal(result.maxHeight, 10);
  assert.throws(() => calculateProjectile({ speed: 10, angle: 45, height: 0, gravity: 0 }), /ranges/);
  assert.throws(() => calculateProjectile({ speed: NaN, angle: 45, height: 0, gravity: 9.81 }), /ranges/);
});

test("calculates a fall from rest as a zero-speed projectile", () => {
  const values = { speed: 0, angle: 45, height: 80, gravity: 10 };
  const result = calculateProjectile(values);
  assert.equal(result.flightTime, 4);
  assert.equal(result.range, 0);
  assert.equal(projectileAtTime({ ...result, initialHeight: values.height, gravity: values.gravity }, result.flightTime).speed, 40);
  assert.match(SIMULATIONS.projectile.summary(values, { "max-duration": 15 }), /Impact speed: 40\.00 m\/s/);
  assert.equal(calculateProjectile({ ...values, height: 0 }).flightTime, 0);
  assert.throws(() => calculateProjectile({ ...values, height: -1 }), /ranges/);
  assert.throws(() => calculateProjectile({ ...values, gravity: 0 }), /ranges/);
});

test("calculates physical state and cumulative path length over time", () => {
  const initial = { vx: 3, vy: 4, initialHeight: 0, gravity: 2 };
  const atApex = projectileAtTime(initial, 2);
  assert.equal(atApex.horizontalDistance, 6);
  assert.equal(atApex.height, 4);
  assert.equal(atApex.speed, 3);
  assert.ok(Math.abs(atApex.pathLength - (20 + 9 * Math.asinh(4 / 3)) / 4) < 1e-10);
  const vertical = calculateProjectile({ speed: 10, angle: 90, height: 20, gravity: 10 });
  assert.equal(vertical.range, 0);
  assert.ok(Math.abs(vertical.pathLength - 30) < 1e-10);
  const freeFall = calculateProjectile({ speed: 0, angle: 0, height: 20000, gravity: 10 });
  assert.ok(Math.abs(freeFall.pathLength - 20000) < 1e-8);
  const highFall = calculateProjectile({ speed: 0, angle: 0, height: 20000, gravity: 9.81 });
  assert.equal(projectileAtTime({ vx: highFall.vx, vy: highFall.vy, initialHeight: 20000, gravity: 9.81 }, highFall.flightTime).height, 0);
  const fast = projectileAtTime({ vx: 2000, vy: 0, initialHeight: 10, gravity: 0.1 }, 0.000001);
  assert.ok(Math.abs(fast.pathLength - 0.002) < 1e-12);
});

test("accepts high-altitude and high-speed boundary inputs", () => {
  const result = calculateProjectile({ speed: 2000, angle: 45, height: 20000, gravity: 9.81 });
  assert.ok(result.pathLength >= result.range);
  assert.ok(Number.isFinite(result.pathLength));
  assert.throws(() => calculateProjectile({ speed: 2000.01, angle: 45, height: 0, gravity: 9.81 }), /ranges/);
  assert.throws(() => calculateProjectile({ speed: 0, angle: 0, height: 20000.01, gravity: 9.81 }), /ranges/);
});
