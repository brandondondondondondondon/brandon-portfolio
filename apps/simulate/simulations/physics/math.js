function calculateFlightTime(vy, height, gravity) {
  return (vy + Math.sqrt(vy * vy + 2 * gravity * height)) / gravity;
}

export function calculateProjectile({ speed, angle, height, gravity }) {
  if (!Number.isFinite(speed) || speed < 0 || speed > 2000 ||
      !Number.isFinite(angle) || angle < 0 || angle > 90 ||
      !Number.isFinite(height) || height < 0 || height > 20000 ||
      !Number.isFinite(gravity) || gravity < 0.1 || gravity > 100) {
    throw new Error("Enter values within the indicated ranges.");
  }
  const radians = angle * Math.PI / 180;
  const vx = angle === 90 ? 0 : speed * Math.cos(radians);
  const vy = speed * Math.sin(radians);
  const flightTime = calculateFlightTime(vy, height, gravity);
  return {
    vx,
    vy,
    flightTime,
    range: vx * flightTime,
    maxHeight: height + vy * vy / (2 * gravity),
    pathLength: projectileDistance(vx, vy, gravity, flightTime)
  };
}

function positiveIntegralDifference(high, low, difference, horizontalSpeed) {
  const highSpeed = Math.hypot(horizontalSpeed, high);
  const lowSpeed = Math.hypot(horizontalSpeed, low);
  const change = difference * (high + low) / (highSpeed + lowSpeed);
  // Avoid subtracting nearly equal antiderivative values for short intervals.
  return (difference * highSpeed + low * change +
    horizontalSpeed ** 2 * Math.log1p((difference + change) / (low + lowSpeed))) / 2;
}

function projectileDistance(vx, vy, gravity, time) {
  if (time === 0) return 0;
  const delta = gravity * time;
  if (vx < 1e-10 * Math.max(vy, delta)) {
    if (delta <= vy) return time * (vy - delta / 2);
    return (vy * vy + (delta - vy) ** 2) / (2 * gravity);
  }
  if (delta <= vy) return positiveIntegralDifference(vy, vy - delta, delta, vx) / gravity;
  return (positiveIntegralDifference(vy, 0, vy, vx) +
    positiveIntegralDifference(delta - vy, 0, delta - vy, vx)) / gravity;
}

export function projectileAtTime({ vx, vy, initialHeight, gravity }, time) {
  const verticalVelocity = vy - gravity * time;
  const flightTime = calculateFlightTime(vy, initialHeight, gravity);
  return {
    horizontalDistance: vx * time,
    height: time >= flightTime ? 0 : Math.max(0, initialHeight + vy * time - gravity * time * time / 2),
    verticalVelocity,
    speed: Math.hypot(vx, verticalVelocity),
    pathLength: projectileDistance(vx, vy, gravity, time)
  };
}
