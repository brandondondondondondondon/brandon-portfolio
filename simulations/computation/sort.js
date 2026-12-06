export function sortTrace(algorithm, input) {
  if (!["bubble", "insertion", "selection"].includes(algorithm)) {
    throw new Error(`Unsupported sorting algorithm: ${algorithm}`);
  }
  if (!Array.isArray(input) || input.length < 1 || input.length > 12 ||
      input.some((value) => !Number.isInteger(value) || value < 0 || value > 100)) {
    throw new Error("Provide 1 to 12 integers between 0 and 100.");
  }

  const values = [...input];
  let comparisons = 0;
  let swaps = 0;
  const steps = [];
  function record(active = []) {
    steps.push({ values: [...values], active, comparisons, swaps });
  }
  function compare(left, right) {
    comparisons++;
    record([left, right]);
    return values[left] - values[right];
  }
  function swap(left, right) {
    [values[left], values[right]] = [values[right], values[left]];
    swaps++;
    record([left, right]);
  }

  record();
  if (algorithm === "bubble") {
    for (let end = values.length - 1; end > 0; end--) {
      let changed = false;
      for (let index = 0; index < end; index++) {
        if (compare(index, index + 1) > 0) {
          swap(index, index + 1);
          changed = true;
        }
      }
      if (!changed) break;
    }
  } else if (algorithm === "insertion") {
    for (let index = 1; index < values.length; index++) {
      let current = index;
      while (current > 0 && compare(current - 1, current) > 0) {
        swap(current - 1, current);
        current--;
      }
    }
  } else {
    for (let index = 0; index < values.length - 1; index++) {
      let minimum = index;
      for (let next = index + 1; next < values.length; next++) {
        if (compare(next, minimum) < 0) minimum = next;
      }
      if (minimum !== index) swap(index, minimum);
    }
  }
  record();
  return { sorted: values, comparisons, swaps, steps };
}
