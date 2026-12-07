import { accountDate, parseTable } from "./account.js";
import { evaluateFormula, parseFormulaProfiles } from "./profile-formulas.js";

export const PROFILE_SAMPLE = "samples/finance/profiles/example.csv";
export const PROFILE_HISTORICAL = "samples/finance/profiles/historical.csv";
export const PROFILE_PROJECTION = "samples/finance/profiles/projection.csv";

const NAME = /^[a-zA-Z0-9_]+$/;
const OPERATIONS = ["set", "sample", "increase", "compound", "fund", "transfer", "deduct"];
const TYPES = ["monetary", "percentage", "annualized_pct"];

function reference(value, description) {
  if (!value?.startsWith("$")) return null;
  const name = value.slice(1);
  if (!NAME.test(name)) throw new Error(`${description} must reference a property name after $.`);
  return name;
}

function number(value, description) {
  if (value === "" || !Number.isFinite(Number(value))) throw new Error(`${description} must be a number.`);
  return Number(value);
}

function list(value, description) {
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`${description} must be a JSON array.`);
  }
  if (!Array.isArray(parsed) || !parsed.length || parsed.length > 1001 || parsed.some((item) => typeof item !== "number" || !Number.isFinite(item))) {
    throw new Error(`${description} must be an array of 1 to 1001 numbers.`);
  }
  return parsed;
}

/**
 * Parses one or more profile CSV files and merges them into a unified profile structure.
 * Supports formula profiles (with "trigger" column) and standard profiles.
 * Returns initial state, indexed rows with parsed operations, and type definitions.
 * Multiple files are merged chronologically for historical + projection scenarios.
 * @param {Array<{name: string, text: string}>} files - Profile files to parse
 * @returns {Object} Profile object with rows, defaults, state, types, summaries, etc.
 * @throws {Error} If file format is invalid or dependencies are unmet
 */
export function parseProfileFiles(files) {
  if (!files.length) throw new Error("Choose at least one profile.");
  const firstHeader = parseTable(files[0].text.replace(/^\uFEFF/, ""))[0] ?? [];
  if (firstHeader.some((header) => header.trim().toLowerCase() === "trigger")) {
    const profile = parseFormulaProfiles(files);
    for (const row of profile.rows) row.choices = weightedChoices(row);
    return profile;
  }
  const rows = [];
  const defaults = Object.create(null);
  const types = Object.create(null);
  const summaries = Object.create(null);
  for (const { name, text } of files) {
    const table = parseTable(text.replace(/^\uFEFF/, ""));
    if (table.length < 2) throw new Error(`${name}: profile needs a header and at least one row.`);
    const headers = table[0].map((header) => header.trim().toLowerCase().replace(/[\s-]+/g, "_"));
    const required = ["year", "month", "operation", "operation_type", "target", "source", "value", "default"];
    const allowed = [...required, "target_type", "from", "condition", "id", "limit_function", "limit", "weights", "distribution", "step", "default_weight", "summary", "event"];
    if (new Set(headers).size !== headers.length || required.some((header) => !headers.includes(header))) {
      throw new Error(`${name}: profile needs unique columns ${required.join(", ")}.`);
    }
    const unknown = headers.find((header) => !allowed.includes(header));
    if (unknown) throw new Error(`${name}: unknown column ${unknown}.`);
    for (const [index, fields] of table.slice(1).entries()) {
      const location = `${name} row ${index + 2}`;
      if (fields.length !== headers.length) throw new Error(`${location}: column count does not match the header.`);
      const data = Object.fromEntries(headers.map((header, i) => [header, fields[i]]));
      if (data.event && data.event !== "paycheck_26") throw new Error(`${location}: unsupported event.`);
      const year = data.year === "*" ? null : number(data.year, `${location} year`);
      const month = data.month === "*" ? null : number(data.month, `${location} month`);
      if ((year !== null && (!Number.isInteger(year) || year < 1 || year > 9999)) ||
          (month !== null && (!Number.isInteger(month) || month < 1 || month > 12))) throw new Error(`${location}: invalid year or month.`);
      if (!OPERATIONS.includes(data.operation) || !TYPES.includes(data.operation_type)) throw new Error(`${location}: unsupported operation or operation type.`);
      if (!NAME.test(data.target) || ["self", "serial"].includes(data.target) || (data.source !== "self" && !NAME.test(data.source))) throw new Error(`${location}: invalid target or source name.`);
      if (data.id && !NAME.test(data.id)) throw new Error(`${location}: invalid behavior id.`);
      if (data.from && !NAME.test(data.from)) throw new Error(`${location}: invalid from property name.`);
      if (data.target_type) {
        if (!["monetary", "percentage"].includes(data.target_type)) throw new Error(`${location}: target_type must be monetary or percentage.`);
        if (Object.hasOwn(types, data.target) && types[data.target] !== data.target_type) throw new Error(`${location}: conflicting types for ${data.target}.`);
        types[data.target] = data.target_type;
      }
      if (data.summary) {
        const [mode, factorText, ...extra] = data.summary.split(":");
        if (!["value", "contributions", "sum", "event"].includes(mode) || extra.length ||
            (mode !== "sum" && factorText !== undefined)) {
          throw new Error(`${location}: summary must be value, contributions, sum, sum:factor, sum:$property, or event.`);
        }
        const source = mode === "sum" ? reference(factorText, `${location} summary`) : null;
        const factor = factorText === undefined || source ? 1 : number(factorText, `${location} summary factor`);
        if (factor <= 0) throw new Error(`${location}: summary factor must be positive.`);
        const prior = summaries[data.target];
        if (prior && (prior.mode !== mode || prior.factor !== factor || prior.source !== source)) throw new Error(`${location}: conflicting summaries for ${data.target}.`);
        summaries[data.target] = { mode, factor, source };
      }
      if (data.default !== "") {
        const initial = number(data.default, `${location} default`);
        if (Object.hasOwn(defaults, data.target) && defaults[data.target] !== initial) throw new Error(`${location}: conflicting defaults for ${data.target}.`);
        defaults[data.target] = initial;
      }
      const valueReference = reference(data.value, `${location} value`);
      const values = valueReference ? [] : data.value.startsWith("[") ? list(data.value, `${location} value`) : [number(data.value, `${location} value`)];
      const weights = data.weights ? list(data.weights, `${location} weights`) : null;
      if (valueReference && weights) throw new Error(`${location}: property values cannot have weights.`);
      if (values.length > 1 && !weights) throw new Error(`${location}: multiple values require weights.`);
      if (weights && (weights.length !== values.length || weights.some((weight) => weight < 0))) {
        throw new Error(`${location}: weights must match values and be non-negative.`);
      }
      const distribution = data.distribution || "exact";
      if (!["exact", "step"].includes(distribution)) throw new Error(`${location}: distribution must be exact or step.`);
      let step = null, defaultWeight = null;
      if (distribution === "step") {
        step = number(data.step, `${location} step`);
        defaultWeight = number(data.default_weight, `${location} default_weight`);
        if (!weights || step <= 0 || defaultWeight < 0) throw new Error(`${location}: step requires weights, a positive step and non-negative default_weight.`);
        if (values.some((value, i) => i && value <= values[i - 1])) throw new Error(`${location}: stepped values must be strictly increasing.`);
        const steps = (values.at(-1) - values[0]) / step;
        if (steps > 1000 || Math.abs(steps - Math.round(steps)) > 1e-8 ||
            values.some((value) => Math.abs((value - values[0]) / step - Math.round((value - values[0]) / step)) > 1e-8)) {
          throw new Error(`${location}: stepped values must align on a grid of at most 1001 values.`);
        }
      }
      const limitFunction = data.limit_function || "";
      if (!["", "maximum", "minimum", "annual_sum"].includes(limitFunction)) throw new Error(`${location}: unsupported limit_function.`);
      if (!limitFunction && data.limit) throw new Error(`${location}: limit requires a limit_function.`);
      const limitReference = limitFunction ? reference(data.limit, `${location} limit`) : null;
      const limit = limitFunction && !limitReference ? number(data.limit, `${location} limit`) : null;
      if (limitFunction === "annual_sum" && limit !== null && limit < 0) throw new Error(`${location}: annual_sum limit cannot be negative.`);
      if (limitFunction === "annual_sum" && ["set", "sample"].includes(data.operation)) throw new Error(`${location}: annual_sum cannot limit a set or sample operation.`);
      const condition = data.condition || "";
      if (!["", "remaining_balance", "under_annual_limit"].includes(condition)) throw new Error(`${location}: unsupported condition.`);
      if (condition === "under_annual_limit" && limitFunction !== "annual_sum") throw new Error(`${location}: under_annual_limit requires annual_sum.`);
      if (condition === "remaining_balance" && data.operation !== "transfer") throw new Error(`${location}: remaining_balance requires transfer.`);
      if (data.operation === "set" && data.operation_type === "monetary" && (year === null || month === null)) {
        throw new Error(`${location}: monetary set requires a specific year and month.`);
      }
      if (data.operation === "sample" && data.operation_type !== "monetary") throw new Error(`${location}: sample requires monetary operation_type.`);
      if (data.operation === "transfer" && data.source === "self" && !data.from) {
        throw new Error(`${location}: operation requires a source property.`);
      }
      if (data.from && data.operation !== "transfer") throw new Error(`${location}: from is only valid for a transfer.`);
      if (rows.length >= 500) throw new Error("Profiles may contain at most 500 behavior rows.");
      const row = { ...data, year, month, values, weights, distribution, step, defaultWeight, limitFunction, limit, valueReference, limitReference, condition, location };
      row.choices = weightedChoices(row);
      rows.push(row);
    }
  }
  for (const row of rows) {
    if (!Object.hasOwn(defaults, row.target)) throw new Error(`${row.location}: ${row.target} needs a default in a profile row.`);
    if (row.source !== "self" && !Object.hasOwn(defaults, row.source)) throw new Error(`${row.location}: ${row.source} needs a default in a profile row.`);
    if (row.from && !Object.hasOwn(defaults, row.from)) throw new Error(`${row.location}: ${row.from} needs a default in a profile row.`);
    for (const name of [row.valueReference, row.limitReference]) {
      if (name && !Object.hasOwn(defaults, name)) throw new Error(`${row.location}: ${name} needs a default in a profile row.`);
    }
    if (row.operation === "transfer" && (row.from || row.source) === row.target) throw new Error(`${row.location}: transfer source and target must differ.`);
  }
  const firstEvent = rows.findIndex((row) => row.event === "paycheck_26");
  const lastEvent = rows.findLastIndex((row) => row.event === "paycheck_26");
  if (firstEvent !== -1 && rows.slice(firstEvent, lastEvent + 1).some((row) => row.event !== "paycheck_26")) {
    throw new Error("Paycheck event rows must be contiguous across profiles.");
  }
  for (const name of Object.keys(defaults)) {
    if (!Object.hasOwn(types, name)) types[name] = "monetary";
    if (types[name] === "percentage" && summaries[name] && summaries[name].mode !== "value") {
      throw new Error(`Summary for ${name}: percentages must use value.`);
    }
    const source = summaries[name]?.source;
    if (source && (!Object.hasOwn(defaults, source) || (types[source] ?? "monetary") !== "monetary")) {
      throw new Error(`Summary for ${name}: ${source} must be a defined monetary property.`);
    }
    if (summaries[name]?.mode === "event" && firstEvent === -1) {
      throw new Error(`Summary for ${name}: event summary requires paycheck event rows.`);
    }
  }
  return { rows, defaults, types, summaries };
}

export function parseOverrides(text) {
  const overrides = Object.create(null);
  if (text === "none") return overrides;
  for (const entry of text.split(",")) {
    const parts = entry.trim().split(":");
    if (parts.length !== 2 || !NAME.test(parts[0].trim()) || Object.hasOwn(overrides, parts[0].trim())) throw new Error("Overrides must be unique name:value pairs.");
    const name = parts[0].trim();
    overrides[name] = number(parts[1].trim(), `Override ${name}`);
  }
  return overrides;
}

// Map deduction property names (e.g., "health") to their fraction property names
const DEDUCTION_TO_FRACTION = {
  health: "health_fraction",
  dental: "dental_fraction",
  vision: "vision_fraction",
  hsa: "hsa_contribution_fraction",
  life_insurance: "life_insurance_fraction",
  "401k_contribution": "401k_contribution_fraction",
};

// Convert dollar amount overrides to fractions when income is available
function convertDeductionOverrides(overrides, state) {
  const converted = Object.assign(Object.create(null), overrides);
  const income = state.income || state.job;
  if (!income || income === 0) return converted;

  for (const [deductionName, fractionName] of Object.entries(DEDUCTION_TO_FRACTION)) {
    if (Object.hasOwn(converted, deductionName)) {
      const dollarAmount = converted[deductionName];
      delete converted[deductionName];
      converted[fractionName] = dollarAmount / income;
    }
  }
  return converted;
}

function monthlyChart(text = "none") {
  if (text === "none") return [];
  if (typeof text !== "string") throw new Error("--monthly-chart must be none or a list of properties.");
  const entries = text.split(",").map((entry) => {
    const [name, mode, ...extra] = entry.split(":");
    if (!NAME.test(name) || extra.length || (mode !== undefined && mode !== "change")) {
      throw new Error("--monthly-chart entries must be property names or name:change.");
    }
    return { name, change: mode === "change" };
  });
  if (entries.length > 12 || new Set(entries.map(({ name }) => name)).size !== entries.length) {
    throw new Error("--monthly-chart must contain 1 to 12 unique property names.");
  }
  return entries;
}

function dependencyChart(text = "none") {
  if (text === "none") return null;
  if (typeof text !== "string") throw new Error("--breakdown must be none or start:end.");
  const parts = text.split(":");
  if (parts.length !== 2 || parts.some((name) => !NAME.test(name)) || parts[0] === parts[1]) {
    throw new Error("--breakdown must contain two distinct property names as start:end.");
  }
  return parts;
}

function breakdownExclusions(text = "none") {
  if (text === "none") return [];
  if (typeof text !== "string") throw new Error("--breakdown-exclude must be none or a list of properties.");
  const names = text.split(",");
  if (names.some((name) => !NAME.test(name)) || new Set(names).size !== names.length) {
    throw new Error("--breakdown-exclude must contain unique property names.");
  }
  return names;
}

/**
 * Validates all profile simulation options (year, month, months, seed, chart, breakdown).
 * Ensures dates are within valid ranges and don't exceed year 9999.
 * Validates chart and breakdown property selections.
 * @param {Object} values - Parsed simulation parameters with year, month, months, chart, etc.
 * @throws {Error} If any parameter fails validation
 */
export function validateProfileOptions(values) {
  for (const [name, min, max] of [["year", 1, 9999], ["month", 1, 12], ["months", 1, 1200], ["seed", 0, 4294967295]]) {
    if (!Number.isInteger(values[name]) || values[name] < min || values[name] > max) throw new Error(`--${name} must be a whole number between ${min} and ${max}.`);
  }
  if (values["checkin-interval"] !== undefined) {
    if (!Number.isInteger(values["checkin-interval"]) || values["checkin-interval"] < 0 || values["checkin-interval"] > 1200) {
      throw new Error("--checkin-interval must be a whole number between 0 and 1200 (0 to disable).");
    }
  }
  if (values.year * 12 + values.month - 1 + values.months - 1 > 9999 * 12 + 11) throw new Error("Simulation end date exceeds year 9999.");
  parseOverrides(values.set);
  const chart = values.chart.split(",");
  if (chart.length > 12 || chart.some((name) => !NAME.test(name)) || new Set(chart).size !== chart.length) throw new Error("--chart must contain 1 to 12 unique property names.");
  monthlyChart(values["monthly-chart"]);
  const breakdown = dependencyChart(values.breakdown);
  const excluded = breakdownExclusions(values["breakdown-exclude"]);
  if (excluded.length && !breakdown) throw new Error("--breakdown-exclude requires --breakdown.");
  if (breakdown?.some((name) => excluded.includes(name))) throw new Error("--breakdown-exclude cannot hide the start or end property.");
}

function weightedChoices(row) {
  if (!row.weights) return null;
  let values = row.values, weights = row.weights;
  if (row.distribution === "step") {
    const count = Math.round((values.at(-1) - values[0]) / row.step) + 1;
    const originals = values;
    values = Array.from({ length: count }, (_, index) => originals[0] + index * row.step);
    weights = values.map((value) => {
      const index = originals.findIndex((original) => Math.abs(original - value) < row.step * 1e-8);
      return index < 0 ? row.defaultWeight : row.weights[index];
    });
  }
  let total = 0;
  const cumulative = weights.map((weight) => (total += weight));
  if (!Number.isFinite(total) || total <= 0) throw new Error(`${row.location}: invalid total weight.`);
  return { values, cumulative, total };
}

function weightedValue(row, random) {
  if (!row.choices) return row.values[0];
  const choice = random() * row.choices.total;
  let low = 0, high = row.choices.values.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (choice < row.choices.cumulative[middle]) high = middle;
    else low = middle + 1;
  }
  return row.choices.values[low];
}

/**
 * Simulates a parsed profile through a specified time period.
 * Executes all behaviors (set, fund, transfer, deduct, compound, etc.) and tracks state.
 * Supports parameter overrides (--set), custom start dates, and checkpoint intervals.
 * Returns full state timeline, monthly breakdowns, and checkin snapshots.
 * @param {Object} profile - Parsed profile from parseProfileFiles
 * @param {Object} options - Simulation options with year, month, months, chart, set, checkin-interval, etc.
 * @returns {Object} Simulation result with points, state, initial, monthly, breakdown, checkins, chart
 * @throws {Error} If property values become non-finite or cycles are detected
 */
export function simulateProfiles(profile, options) {
  validateProfileOptions(options);
  const state = Object.assign(Object.create(null), profile.defaults);
  const initial = Object.create(null);
  for (const [name, value] of Object.entries(state)) {
    if (value !== 0 || profile.balances?.has(name)) initial[name] = value;
  }
  const overrides = parseOverrides(options.set);
  const convertedOverrides = convertDeductionOverrides(overrides, state);
  for (const [name, value] of Object.entries(convertedOverrides)) {
    if (!Object.hasOwn(state, name)) throw new Error(`Unknown override property: ${name}.`);
    state[name] = value;
    initial[name] = value;
  }
  const chart = options.chart.split(",");
  for (const name of chart) if (!Object.hasOwn(state, name)) throw new Error(`Unknown chart property: ${name}.`);
  const monthly = monthlyChart(options["monthly-chart"]);
  for (const { name } of monthly) if (!Object.hasOwn(state, name)) throw new Error(`Unknown monthly chart property: ${name}.`);
  if (new Set(monthly.map(({ name }) => profile.types[name])).size > 1) {
    throw new Error("Monthly chart properties must all be monetary or all be percentages.");
  }
  const breakdown = dependencyChart(options.breakdown);
  const excluded = new Set(breakdownExclusions(options["breakdown-exclude"]));
  if (breakdown) {
    for (const name of breakdown) if (!Object.hasOwn(state, name)) throw new Error(`Unknown breakdown property: ${name}.`);
  }
  for (const name of excluded) if (!Object.hasOwn(state, name)) throw new Error(`Unknown breakdown exclusion property: ${name}.`);
  const dependencies = breakdown
    ? Object.fromEntries(Object.keys(state).map((name) => [name, new Set([name])]))
    : null;
  const annualDependencies = Object.create(null);
  const starting = { ...state };
  let seed = options.seed >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const start = options.year * 12 + options.month - 1;
  const totals = Object.fromEntries(Object.keys(state).map((name) => [name, { added: 0, removed: 0 }]));
  const contributions = Object.fromEntries(Object.keys(state).map((name) => [name, { firstYear: 0, total: 0 }]));
  const eventSums = Object.fromEntries(Object.keys(state).filter((name) => profile.summaries[name]?.mode === "event")
    .map((name) => [name, { firstYear: 0, total: 0 }]));
  const points = [];
  const firstEventTargets = new Set();
  let annual = Object.create(null), lastYear = null, firstPaycheck = true;
  for (let offset = 0; offset < options.months; offset++) {
    const serial = start + offset;
    const year = Math.floor(serial / 12), month = serial % 12 + 1;
    if (year !== lastYear) { annual = Object.create(null); lastYear = year; }
    const selected = new Map();
    for (const [index, row] of profile.rows.entries()) {
      if (row.month !== null && row.month !== month) continue;
      if (row.year !== null && row.year > year) continue;
      if (row.operation === "set" && row.operation_type === "monetary") {
        if (row.year !== year || row.month !== month) continue;
        if (offset === 0 && Object.hasOwn(overrides, row.target)) continue;
      }
      const key = (row.id ? `id|${row.id}|${row.month ?? "*"}` : `${row.operation}|${row.target}|${row.source}|${row.from || ""}|${row.month ?? "*"}`) +
        (row.eventSource ? `|source|${row.eventSource}` : "");
      const prior = selected.get(key);
      if (!prior || (row.year ?? 0) > (prior.row.year ?? 0)) selected.set(key, { row, index });
      else if ((row.year ?? 0) === (prior.row.year ?? 0)) throw new Error(`${row.location}: duplicate active behavior for ${row.target}.`);
    }
    const apply = (name, value) => {
      if (!Number.isFinite(value)) throw new Error(`Property ${name} is too large at ${accountDate(serial)}.`);
      if (!Object.hasOwn(initial, name)) initial[name] = value;
      const delta = value - state[name];
      totals[name][delta >= 0 ? "added" : "removed"] += Math.abs(delta);
      if (!Number.isFinite(totals[name].added) || !Number.isFinite(totals[name].removed)) throw new Error(`Property ${name} totals are too large.`);
      state[name] = value;
    };
    const snapshotDependencies = () => dependencies
      ? Object.fromEntries(Object.entries(dependencies).map(([name, values]) => [name, new Set(values)]))
      : null;
    const execute = (row, previous = state, previousDependencies = dependencies) => {
      if (row.operation === "emit") return;
      const factor = row.formula ? evaluateFormula(row.formula.tree, state, previous) : row.valueReference ? state[row.valueReference] : weightedValue(row, random);
      const source = row.source === "self" ? state[row.target] : state[row.source];
      let amount = row.condition === "remaining_balance" ? state[row.from || row.source] : ["monetary", "formula"].includes(row.operation_type) ? factor : source * factor / (row.operation_type === "annualized_pct" ? 12 : 1);
      if (!Number.isFinite(amount)) throw new Error(`${row.location}: calculated amount is too large.`);
      if (["fund", "transfer", "deduct"].includes(row.operation) && amount < 0) throw new Error(`${row.location}: calculated flow cannot be negative.`);
      const limit = row.limitReference ? state[row.limitReference] : row.limit;
      let inputs, amountInputs;
      if (dependencies && offset === 0) {
        amountInputs = new Set();
        const include = (name, sourceDependencies = dependencies) => {
          for (const dependency of sourceDependencies[name]) amountInputs.add(dependency);
        };
        if (row.condition === "remaining_balance") include(row.from || row.source);
        else {
          if (row.formula) {
            for (const name of row.formula.references) include(name);
            for (const name of row.formula.previousReferences) include(name, previousDependencies);
          } else if (row.operation_type !== "monetary" && row.operation_type !== "formula") include(row.source === "self" ? row.target : row.source);
          if (row.valueReference) include(row.valueReference);
        }
        if (row.limitReference) include(row.limitReference);
        if (row.limitFunction === "annual_sum") {
          const key = `${row.operation}|${row.target}`;
          for (const dependency of annualDependencies[key] ?? []) amountInputs.add(dependency);
          annualDependencies[key] = new Set(amountInputs);
        }
        inputs = new Set([row.target, ...amountInputs]);
        if (!["set", "sample"].includes(row.operation)) {
          for (const dependency of dependencies[row.target]) inputs.add(dependency);
        }
      }
      if (row.limitFunction === "annual_sum") {
        if (limit < 0) throw new Error(`${row.location}: annual_sum limit cannot be negative.`);
        if (amount < 0) throw new Error(`${row.location}: annual_sum cannot limit a negative change.`);
        const key = `${row.operation}|${row.target}`;
        amount = Math.min(amount, Math.max(0, limit - (annual[key] ?? 0)));
        annual[key] = (annual[key] ?? 0) + amount;
      }
      let result = ["set", "sample"].includes(row.operation) ? amount : row.operation === "deduct" ? state[row.target] - amount : state[row.target] + amount;
      if (row.limitFunction === "maximum") result = Math.min(result, limit);
      if (row.limitFunction === "minimum") result = Math.max(result, limit);
      if (row.operation === "transfer") {
        const actual = ["maximum", "minimum"].includes(row.limitFunction) ? result - state[row.target] : amount;
        if (actual < 0 || actual > amount + 1e-8) throw new Error(`${row.location}: limit would make the transfer invalid.`);
        const from = row.from || row.source;
        if (inputs) {
          dependencies[from] = new Set([...dependencies[from], ...amountInputs]);
          if (["maximum", "minimum"].includes(row.limitFunction)) {
            for (const dependency of dependencies[row.target]) dependencies[from].add(dependency);
          }
        }
        apply(from, state[from] - actual);
      }
      if (inputs) dependencies[row.target] = inputs;
      if (["fund", "transfer"].includes(row.operation)) {
        const amountAdded = Math.max(0, result - state[row.target]);
        const tracked = contributions[row.target];
        tracked.total += amountAdded;
        if (offset < 12) tracked.firstYear += amountAdded;
        if (!Number.isFinite(tracked.total) || !Number.isFinite(tracked.firstYear)) throw new Error(`Property ${row.target} contributions are too large.`);
      }
      apply(row.target, result);
    };
    const active = [...selected.values()].sort((a, b) => a.index - b.index);
    let phase = null, previous = null, previousDependencies = null;
    for (let index = 0; index < active.length; index++) {
      if (!active[index].row.event) {
        const row = active[index].row;
        if (row.trigger && row.trigger !== phase) {
          phase = row.trigger;
          previous = { ...state };
          previousDependencies = snapshotDependencies();
        }
        execute(row, previous ?? state, previousDependencies ?? dependencies);
        continue;
      }
      const eventRows = [];
      while (index < active.length && active[index].row.event) eventRows.push(active[index++].row);
      index--;
      const count = month === 1 || month === 7 ? 3 : 2;
      const groups = new Map();
      for (const row of eventRows) {
        const source = row.eventSource ?? "";
        if (!groups.has(source)) groups.set(source, []);
        groups.get(source).push(row);
      }
      for (let event = 0; event < count; event++) {
        for (const [source, group] of groups) {
          const targets = new Set(group.map((row) => row.target));
          const unset = firstPaycheck && !source ? new Set(Object.keys(state).filter((name) => !Object.hasOwn(initial, name))) : null;
          const pending = source ? new Set([...targets].filter((name) => !firstEventTargets.has(name) && !Object.hasOwn(initial, name))) : null;
          const eventPrevious = { ...state };
          const eventDependencies = snapshotDependencies();
          for (const row of group) execute(row, eventPrevious, eventDependencies);
          if (unset) {
            for (const name of targets) {
              if (unset.has(name)) initial[name] = state[name];
            }
            for (const name of Object.keys(eventSums)) initial[name] = state[name];
            firstPaycheck = false;
          }
          if (source) {
            for (const name of targets) {
              if (!firstEventTargets.has(name) && (pending.has(name) || Object.hasOwn(eventSums, name))) initial[name] = state[name];
              firstEventTargets.add(name);
            }
          }
          for (const [name, sums] of Object.entries(eventSums)) {
            if (source && !targets.has(name)) continue;
            sums.total += state[name];
            if (offset < 12) sums.firstYear += state[name];
            if (!Number.isFinite(sums.total) || !Number.isFinite(sums.firstYear)) throw new Error(`Property ${name} summary is too large.`);
          }
        }
      }
    }
    points.push({ serial, ...state });
  }
  for (const name of Object.keys(state)) {
    if (!Object.hasOwn(initial, name)) initial[name] = profile.defaults[name];
  }
  const monthlyValues = monthly.map(({ name, change }) => {
    const value = points[0][name] - (change ? starting[name] : 0);
    if (!Number.isFinite(value)) throw new Error(`Monthly chart value for ${name} is too large.`);
    return { name, change, value };
  });
  let breakdownValues = [];
  if (breakdown) {
    const [from, to] = breakdown;
    if (!dependencies[to].has(from)) throw new Error(`${from} is not a first-month dependency of ${to}.`);
    const names = [from, ...Object.keys(state).filter((name) => name !== from && name !== to && !excluded.has(name) && dependencies[to].has(name)), to];
    breakdownValues = names.map((name) => ({ name, value: points[0][name] }));
  }
  const firstYear = Object.create(null), totalContributions = Object.create(null);
  for (const name of Object.keys(state)) {
    const summary = profile.summaries[name];
    if (summary?.mode === "event") {
      firstYear[name] = eventSums[name].firstYear;
      totalContributions[name] = eventSums[name].total;
    } else if (summary?.mode === "sum") {
      let first = 0, total = 0;
      for (const [index, point] of points.entries()) {
        const amount = point[summary.source ?? name] * summary.factor;
        total += amount;
        if (index < 12) first += amount;
      }
      if (!Number.isFinite(first) || !Number.isFinite(total)) throw new Error(`Property ${name} summary is too large.`);
      firstYear[name] = first;
      totalContributions[name] = total;
    } else {
      firstYear[name] = summary?.mode === "contributions" ? contributions[name].firstYear : points[Math.min(11, points.length - 1)][name];
      totalContributions[name] = contributions[name].total;
    }
  }
  
  const checkins = [];
  if (options["checkin-interval"] !== undefined && options["checkin-interval"] > 0) {
    const intervalMonths = options["checkin-interval"] * 12;
    for (let month = intervalMonths; month < options.months; month += intervalMonths) {
      if (month < points.length) {
        const point = points[month];
        checkins.push({ 
          month, 
          year: options["checkin-interval"] * Math.ceil(month / intervalMonths), 
          point,
          individualContribution: point.payroll_pretax_deduction_401k ?? 0,
          employerContribution: point.employer_match ?? 0,
          annualSalary: (point.income ?? 0) * 26,
          estimatedAnnualTax: ((point.payroll_tax_federal ?? 0) + (point.payroll_tax_state ?? 0) + (point.payroll_tax_social_security ?? 0) + (point.payroll_tax_medicare ?? 0)) * 26,
          estimatedAnnualTakeHome: (point.take_home_pay ?? 0) * 26
        });
      }
    }
    if (points.length > 0) {
      const lastMonth = points.length - 1;
      const lastYear = Math.floor(lastMonth / 12);
      const point = points[lastMonth];
      checkins.push({ 
        month: lastMonth, 
        year: lastYear, 
        point, 
        isFinal: true,
        individualContribution: point.payroll_pretax_deduction_401k ?? 0,
        employerContribution: point.employer_match ?? 0,
        annualSalary: (point.income ?? 0) * 26,
        estimatedAnnualTax: ((point.payroll_tax_federal ?? 0) + (point.payroll_tax_state ?? 0) + (point.payroll_tax_social_security ?? 0) + (point.payroll_tax_medicare ?? 0)) * 26,
        estimatedAnnualTakeHome: (point.take_home_pay ?? 0) * 26
      });
    }
  }
  
  return { points, state, initial, firstYear, totalContributions, totals, chart, monthly: monthlyValues, breakdown: breakdownValues, checkins, types: profile.types };
}
