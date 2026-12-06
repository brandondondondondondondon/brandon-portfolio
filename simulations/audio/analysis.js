const FLOOR_DB = -60;
const COLUMN_COUNT = 512;

function decibels(sum, count) {
  if (!sum || !count) return FLOOR_DB;
  return Math.max(FLOOR_DB, Math.min(0, 10 * Math.log10(sum / count)));
}

function filterCoefficients(frequency, sampleRate, highPass) {
  const omega = 2 * Math.PI * frequency / sampleRate;
  const cosine = Math.cos(omega);
  const alpha = Math.sin(omega) / Math.SQRT2;
  const divisor = 1 + alpha;
  const b0 = (highPass ? 1 + cosine : 1 - cosine) / (2 * divisor);
  return {
    b0,
    b1: (highPass ? -2 : 2) * b0,
    b2: b0,
    a1: -2 * cosine / divisor,
    a2: (1 - alpha) / divisor
  };
}

function filter(coefficients) {
  let first = 0;
  let second = 0;
  return (sample) => {
    const output = coefficients.b0 * sample + first;
    first = coefficients.b1 * sample - coefficients.a1 * output + second;
    second = coefficients.b2 * sample - coefficients.a2 * output;
    return output;
  };
}

export function analyzeAudio(channels, sampleRate) {
  if (!Array.isArray(channels) || channels.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0 ||
      channels[0].length === 0 || channels.some((channel) => channel.length !== channels[0].length)) {
    throw new Error("Audio must contain equally sized, non-empty channels.");
  }
  const length = channels[0].length;
  const columns = Math.min(COLUMN_COUNT, length);
  const sums = Array.from({ length: 4 }, () => new Float64Array(columns));
  const counts = new Uint32Array(columns);
  const bassLow = filterCoefficients(Math.min(250, sampleRate * 0.2), sampleRate, false);
  const bassHigh = filterCoefficients(Math.min(250, sampleRate * 0.2), sampleRate, true);
  const trebleLow = filterCoefficients(Math.min(4000, sampleRate * 0.4), sampleRate, false);
  const trebleHigh = filterCoefficients(Math.min(4000, sampleRate * 0.4), sampleRate, true);

  for (const channel of channels) {
    const low1 = filter(bassLow), low2 = filter(bassLow);
    const midHigh1 = filter(bassHigh), midHigh2 = filter(bassHigh);
    const midLow1 = filter(trebleLow), midLow2 = filter(trebleLow);
    const high1 = filter(trebleHigh), high2 = filter(trebleHigh);
    for (let index = 0; index < length; index++) {
      const sample = channel[index];
      const bass = low2(low1(sample));
      const middle = midLow2(midLow1(midHigh2(midHigh1(sample))));
      const treble = high2(high1(sample));
      const column = Math.floor(index * columns / length);
      sums[0][column] += sample * sample;
      sums[1][column] += bass * bass;
      sums[2][column] += middle * middle;
      sums[3][column] += treble * treble;
      counts[column]++;
    }
  }

  const levels = sums.map((series) => Array.from(series, (sum, index) => decibels(sum, counts[index])));
  const averages = sums.map((series) => decibels(series.reduce((total, sum) => total + sum, 0), length * channels.length));
  return { duration: length / sampleRate, levels, averages };
}
