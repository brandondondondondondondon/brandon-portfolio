import { parseTable } from "./account.js";

const NAME = /^[a-zA-Z0-9_]+$/;
const TRIGGERS = ["yearly", "paycheck_26", "monthly"];
const OPERATIONS = ["set", "sample", "increase", "compound", "fund", "deduct", "emit"];

function numeric(value, location) {
  if (value === "" || !Number.isFinite(Number(value))) throw new Error(`${location}: expected a number.`);
  return Number(value);
}

function numbers(value, location) {
  let items;
  try {
    items = JSON.parse(value);
  } catch {
    throw new Error(`${location}: expected a JSON number array.`);
  }
  if (!Array.isArray(items) || !items.length || items.length > 1001 ||
      items.some((item) => typeof item !== "number" || !Number.isFinite(item))) {
    throw new Error(`${location}: expected an array of 1 to 1001 finite numbers.`);
  }
  return items;
}

function parseFormula(text, location) {
  if (!text || text.length > 1000) throw new Error(`${location}: formula must contain 1 to 1000 characters.`);
  const tokens = [];
  const token = /\s*(?:(\$[a-zA-Z0-9_]+)|((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)|(prev)|([()+*/-]))/gy;
  let position = 0;
  while (position < text.length) {
    if (!text.slice(position).trim()) break;
    token.lastIndex = position;
    const match = token.exec(text);
    if (!match) throw new Error(`${location}: invalid formula near ${text.slice(position)}.`);
    tokens.push(match[1] || match[2] || match[3] || match[4]);
    if (tokens.length > 200) throw new Error(`${location}: formula has too many tokens.`);
    position = token.lastIndex;
  }
  let index = 0;
  const references = new Set(), previousReferences = new Set();
  function primary() {
    const item = tokens[index++];
    if (item === "-") return { op: "negate", value: primary() };
    if (item === "prev") {
      if (tokens[index++] !== "(") throw new Error(`${location}: prev requires a property reference in parentheses.`);
      const property = tokens[index++];
      if (!property?.startsWith("$") || tokens[index++] !== ")") throw new Error(`${location}: prev requires a property reference in parentheses.`);
      const name = property.slice(1);
      previousReferences.add(name);
      return { op: "previous", name };
    }
    if (item === "(") {
      const value = expression();
      if (tokens[index++] !== ")") throw new Error(`${location}: missing closing parenthesis.`);
      return value;
    }
    if (item?.startsWith("$")) {
      const name = item.slice(1);
      references.add(name);
      return { op: "reference", name };
    }
    if (item && /^(?:\d|\.)/.test(item)) return { op: "number", value: numeric(item, location) };
    throw new Error(`${location}: expected a number, property reference, or parenthesis.`);
  }
  function product() {
    let left = primary();
    while (tokens[index] === "*" || tokens[index] === "/") {
      const op = tokens[index++];
      left = { op, left, right: primary() };
    }
    return left;
  }
  function expression() {
    let left = product();
    while (tokens[index] === "+" || tokens[index] === "-") {
      const op = tokens[index++];
      left = { op, left, right: product() };
    }
    return left;
  }
  const tree = expression();
  if (index !== tokens.length) throw new Error(`${location}: unexpected formula token ${tokens[index]}.`);
  return { tree, references: [...references], previousReferences: [...previousReferences] };
}

export function evaluateFormula(node, state, previous) {
  switch (node.op) {
    case "number": return node.value;
    case "reference": return state[node.name];
    case "previous": return previous[node.name];
    case "negate": return -evaluateFormula(node.value, state, previous);
    case "+": return evaluateFormula(node.left, state, previous) + evaluateFormula(node.right, state, previous);
    case "-": return evaluateFormula(node.left, state, previous) - evaluateFormula(node.right, state, previous);
    case "*": return evaluateFormula(node.left, state, previous) * evaluateFormula(node.right, state, previous);
    case "/": return evaluateFormula(node.left, state, previous) / evaluateFormula(node.right, state, previous);
    default: throw new Error(`Unknown formula operation ${node.op}.`);
  }
}

export function parseFormulaProfiles(files) {
  const defaults = Object.create(null), types = Object.create(null), summaries = Object.create(null);
  const balances = new Set(), rows = [];
  let rowCount = 0;
  const required = ["target", "type", "default", "trigger", "operation", "formula"];
  const allowed = [...required, "start_year", "annual_cap", "summary", "weights", "kind", "id", "after"];
  for (const { name, text } of files) {
    const table = parseTable(text.replace(/^\uFEFF/, ""));
    if (table.length < 2) throw new Error(`${name}: profile needs a header and at least one row.`);
    const headers = table[0].map((header) => header.trim().toLowerCase().replace(/[\s-]+/g, "_"));
    if (new Set(headers).size !== headers.length || required.some((header) => !headers.includes(header))) {
      throw new Error(`${name}: formula profile needs unique columns ${required.join(", ")}.`);
    }
    const unknown = headers.find((header) => !allowed.includes(header));
    if (unknown) throw new Error(`${name}: unknown column ${unknown}.`);
    for (const [index, fields] of table.slice(1).entries()) {
      const location = `${name} row ${index + 2}`;
      if (++rowCount > 500) throw new Error("Profiles may contain at most 500 rows.");
      if (fields.length !== headers.length) throw new Error(`${location}: column count does not match the header.`);
      const data = Object.fromEntries(headers.map((header, i) => [header, fields[i].trim()]));
      if (!data.trigger) data.trigger = "auto";
      if (!NAME.test(data.target) || ["self", "serial"].includes(data.target)) throw new Error(`${location}: invalid target.`);
      if (!["monetary", "percentage"].includes(data.type)) throw new Error(`${location}: type must be monetary or percentage.`);
      if (Object.hasOwn(types, data.target) && types[data.target] !== data.type) throw new Error(`${location}: conflicting types for ${data.target}.`);
      types[data.target] = data.type;
      if (data.default !== "") {
        const value = numeric(data.default, location);
        if (Object.hasOwn(defaults, data.target) && defaults[data.target] !== value) throw new Error(`${location}: conflicting defaults for ${data.target}.`);
        defaults[data.target] = value;
      }
      if (data.kind && data.kind !== "balance") throw new Error(`${location}: kind must be balance or empty.`);
      if (data.kind === "balance") balances.add(data.target);
      if (data.summary) {
        if (!["value", "contributions", "sum", "event"].includes(data.summary)) throw new Error(`${location}: unsupported summary.`);
        if (summaries[data.target] && summaries[data.target].mode !== data.summary) throw new Error(`${location}: conflicting summaries for ${data.target}.`);
        summaries[data.target] = { mode: data.summary, factor: 1, source: null };
      }
      if (data.trigger === "static") {
        if (data.operation || data.formula || data.start_year || data.annual_cap || data.weights || data.id || data.after) throw new Error(`${location}: static properties cannot have a rule.`);
        continue;
      }
      if (!TRIGGERS.includes(data.trigger) && data.trigger !== "auto") throw new Error(`${location}: unsupported trigger.`);
      if (!OPERATIONS.includes(data.operation)) throw new Error(`${location}: unsupported operation.`);
      if (data.id && !NAME.test(data.id)) throw new Error(`${location}: invalid rule id.`);
      const after = data.after ? data.after.split(";").map((id) => id.trim()) : [];
      if (after.some((id) => !NAME.test(id)) || new Set(after).size !== after.length) throw new Error(`${location}: after must contain unique rule ids separated by semicolons.`);
      if (data.start_year && data.trigger !== "yearly") throw new Error(`${location}: start_year requires a yearly trigger.`);
      const year = data.start_year ? numeric(data.start_year, location) : null;
      if (year !== null && (!Number.isInteger(year) || year < 1 || year > 9999)) throw new Error(`${location}: invalid start_year.`);
      if (data.annual_cap && (!["paycheck_26", "auto"].includes(data.trigger) || data.operation !== "set" || !/^\$[a-zA-Z0-9_]+$/.test(data.annual_cap))) {
        throw new Error(`${location}: annual_cap requires a paycheck set rule and a $property reference.`);
      }
      let formula = null, values = [], weights = null;
      if (data.operation === "emit") {
        if (data.trigger !== "paycheck_26" || data.formula || data.weights || data.annual_cap || after.length) {
          throw new Error(`${location}: emit requires paycheck_26 and no formula, weights, cap, or after.`);
        }
      } else if (data.operation === "sample") {
        values = numbers(data.formula, location);
        weights = numbers(data.weights, location);
        if (values.length !== weights.length || weights.some((weight) => weight < 0)) throw new Error(`${location}: weights must match values and be non-negative.`);
      } else {
        if (data.weights) throw new Error(`${location}: weights require a sample rule.`);
        formula = parseFormula(data.formula, location);
        if (data.operation === "set" && formula.references.includes(data.target)) throw new Error(`${location}: set cannot reference its own target.`);
      }
      rows.push({
        ...data, year, month: data.trigger === "yearly" ? 1 : null,
        id: data.id || `${data.trigger}_${data.target}`, after, event: data.trigger === "paycheck_26" ? "paycheck_26" : "",
        operation_type: "formula", source: "self", from: "", condition: "",
        formula, values, weights, distribution: "exact", step: null, defaultWeight: null,
        valueReference: null, limitFunction: data.annual_cap ? "annual_sum" : "",
        limitReference: data.annual_cap ? data.annual_cap.slice(1) : null, limit: null, location
      });
    }
  }
  for (const [name, type] of Object.entries(types)) {
    if (!Object.hasOwn(defaults, name)) throw new Error(`${name} needs a default in a profile row.`);
    if (type === "percentage" && summaries[name] && summaries[name].mode !== "value") throw new Error(`Summary for ${name}: percentages must use value.`);
    if (summaries[name]?.mode === "event" && !rows.some((row) => row.trigger === "paycheck_26")) throw new Error(`Summary for ${name}: event summary requires paycheck event rows.`);
  }
  for (const row of rows) {
    for (const name of [...(row.formula?.references ?? []), ...(row.formula?.previousReferences ?? []), ...(row.limitReference ? [row.limitReference] : [])]) {
      if (!Object.hasOwn(defaults, name)) throw new Error(`${row.location}: ${name} needs a default in a profile row.`);
    }
  }
  const ordered = [];
  const ids = new Set();
  for (const row of rows) {
    if (ids.has(row.id)) throw new Error(`${row.location}: duplicate rule id ${row.id}.`);
    ids.add(row.id);
  }
  const emitters = rows.filter((row) => row.operation === "emit");
  const automatic = rows.filter((row) => row.trigger === "auto");
  if (automatic.length && !emitters.length) throw new Error(`${automatic[0].location}: automatic rules need an event source.`);
  if (emitters.length && rows.some((row) => row.trigger === "paycheck_26" && row.operation !== "emit")) {
    throw new Error("Event sources cannot be combined with directly scheduled paycheck rules; use automatic rules.");
  }
  const roots = new Map(), rowRoots = new Map(automatic.map((row) => [row.id, new Set()]));
  for (const row of emitters) {
    if (roots.has(row.target)) throw new Error(`${row.location}: multiple event sources target ${row.target}.`);
    roots.set(row.target, new Set([row.id]));
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of automatic) {
      const dependencies = [...(row.formula?.references ?? []), ...(row.formula?.previousReferences ?? [])];
      for (const name of dependencies) {
        if (name === row.target) continue;
        for (const root of roots.get(name) ?? []) {
          if (!rowRoots.get(row.id).has(root)) {
            rowRoots.get(row.id).add(root);
            if (!roots.has(row.target)) roots.set(row.target, new Set());
            roots.get(row.target).add(root);
            changed = true;
          }
        }
      }
    }
  }
  for (const row of automatic) {
    if (!rowRoots.get(row.id).size) throw new Error(`${row.location}: automatic rule has no event source in its formula dependencies.`);
  }
  if (emitters.length) {
    for (const [name, summary] of Object.entries(summaries)) {
      if (summary.mode === "event" && !roots.has(name)) throw new Error(`Summary for ${name}: property has no event source.`);
    }
  }
  const eventIds = new Set([...emitters, ...automatic].map((row) => row.id));
  function orderGroup(group, trigger, eventSource = null) {
    const writers = new Map(), byId = new Map(group.map((row) => [row.id, row])), dependencies = new Map();
    for (const row of group) {
      if (!writers.has(row.target)) writers.set(row.target, []);
      writers.get(row.target).push(row);
    }
    for (const row of group) {
      const deps = new Set();
      for (const id of row.after) {
        if (!byId.has(id) && !(eventSource && eventIds.has(id))) throw new Error(`${row.location}: after references unknown ${trigger} rule ${id}.`);
        if (byId.has(id)) deps.add(id);
      }
      for (const name of [...(row.formula?.references ?? []), ...(row.limitReference ? [row.limitReference] : [])]) {
        if (name !== row.target) for (const writer of writers.get(name) ?? []) deps.add(writer.id);
      }
      dependencies.set(row.id, deps);
    }
    function dependsOn(id, target, seen = new Set()) {
      if (seen.has(id)) return false;
      seen.add(id);
      return [...dependencies.get(id)].some((dep) => dep === target || dependsOn(dep, target, seen));
    }
    for (const sameTarget of writers.values()) {
      for (let i = 0; i < sameTarget.length; i++) {
        for (let j = i + 1; j < sameTarget.length; j++) {
          if (!dependsOn(sameTarget[i].id, sameTarget[j].id) && !dependsOn(sameTarget[j].id, sameTarget[i].id)) {
            throw new Error(`${sameTarget[j].location}: rules targeting ${sameTarget[j].target} require explicit ordering with after.`);
          }
        }
      }
    }
    const visiting = new Set(), visited = new Set();
    function visit(row) {
      if (visited.has(row.id)) return;
      if (visiting.has(row.id)) throw new Error(`${row.location}: cyclic ${trigger} dependencies involving ${row.id}.`);
      visiting.add(row.id);
      for (const id of [...dependencies.get(row.id)].sort()) visit(byId.get(id));
      visiting.delete(row.id);
      visited.add(row.id);
      ordered.push(eventSource ? { ...row, event: "paycheck_26", eventSource } : row);
    }
    for (const row of group.sort((a, b) => a.id.localeCompare(b.id, "en"))) visit(row);
  }
  orderGroup(rows.filter((row) => row.trigger === "yearly"), "yearly");
  if (emitters.length) {
    for (const emitter of emitters.sort((a, b) => a.id.localeCompare(b.id, "en"))) {
      orderGroup([emitter, ...automatic.filter((row) => rowRoots.get(row.id).has(emitter.id))], "paycheck_26", emitter.id);
    }
  } else {
    orderGroup(rows.filter((row) => row.trigger === "paycheck_26"), "paycheck_26");
  }
  orderGroup(rows.filter((row) => row.trigger === "monthly"), "monthly");
  return { rows: ordered, defaults, types, summaries, balances };
}
