import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { parseProfileFiles, simulateProfiles } from "../apps/simulate/simulations/finance/profile.js";

/**
 * Test harness for profile file parsing and simulation.
 * Provides builders and helpers for creating realistic test data.
 * Supports:
 * - Direct profile building and simulation
 * - Loading sample files from filesystem
 * - Integration with terminal simulation for end-to-end testing
 * - Fluent assertion API
 */

/** Tolerance for numeric comparisons */
export function close(actual, expected, tolerance = 0.01) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} should be near ${expected}`);
}

/** Legacy inline profile format (year/month/operation) */
export const LEGACY_PROFILE_HEADER = "year,month,operation,operation_type,target,target_type,source,value,condition,default,from,limit_function,limit,weights,distribution,step,default_weight";

/** Default profile test options */
export const profileOptions = { year: 2026, month: 1, months: 2, seed: 1, set: "none", chart: "free_money" };

export function profile(...rows) {
  return parseProfileFiles([{ name: "test.csv", text: [LEGACY_PROFILE_HEADER, ...rows].join("\n") }]);
}

/**
 * Modern formula-based profile builder.
 * Column order: target, type, default, trigger, start_year, operation, formula, annual_cap, summary, weights, kind, id, after
 */
export class FormulaProfileBuilder {
  constructor() {
    this.rows = [];
  }

  static() {
    return new FormulaProfileBuilder();
  }

  /**
   * Add a static property with no rules
   * @param {string} target property name
   * @param {string} type "monetary" or "percentage"
   * @param {string|number} defaultValue the value
   * @param {object} options optional summary, weights
   */
  addStatic(target, type, defaultValue, options = {}) {
    this.rows.push({
      target,
      type,
      default: String(defaultValue),
      trigger: "static",
      start_year: "",
      operation: "",
      formula: "",
      annual_cap: "",
      summary: options.summary || "",
      weights: "",
      kind: "",
      id: "",
      after: ""
    });
    return this;
  }

  /**
   * Add a yearly rule (triggered once per year)
   * @param {string} target property name
   * @param {string} type "monetary" or "percentage"
   * @param {number} startYear first year this applies
   * @param {string} operation "set", "increase", "emit", etc.
   * @param {string} formula the value formula
   * @param {object} options id, after, annual_cap, summary, kind
   */
  addYearly(target, type, startYear, operation, formula, options = {}) {
    this.rows.push({
      target,
      type,
      default: "",
      trigger: "yearly",
      start_year: String(startYear),
      operation,
      formula,
      annual_cap: options.annual_cap || "",
      summary: options.summary || "",
      weights: "",
      kind: options.kind || "",
      id: options.id || "",
      after: options.after || ""
    });
    return this;
  }

  /**
   * Add a paycheck rule (triggered on paycheck events)
   * @param {string} target property name
   * @param {string} type "monetary" or "percentage"
   * @param {string} operation "set", "emit", "fund", etc.
   * @param {string} formula the value formula
   * @param {object} options id, after, summary, kind, annual_cap
   */
  addPaycheck(target, type, operation, formula, options = {}) {
    this.rows.push({
      target,
      type,
      default: "",
      trigger: "paycheck_26",
      start_year: "",
      operation,
      formula,
      annual_cap: options.annual_cap || "",
      summary: options.summary || "",
      weights: "",
      kind: options.kind || "",
      id: options.id || "",
      after: options.after || ""
    });
    return this;
  }

  /**
   * Add a monthly rule
   * @param {string} target property name
   * @param {string} type "monetary" or "percentage"
   * @param {string} operation "set", "fund", "compound", etc.
   * @param {string} formula the value formula
   * @param {object} options id, after, kind
   */
  addMonthly(target, type, operation, formula, options = {}) {
    this.rows.push({
      target,
      type,
      default: "",
      trigger: "monthly",
      start_year: "",
      operation,
      formula,
      annual_cap: "",
      summary: options.summary || "",
      weights: "",
      kind: options.kind || "",
      id: options.id || "",
      after: options.after || ""
    });
    return this;
  }

  /**
   * Add a custom trigger rule
   * @param {string} target property name
   * @param {string} type "monetary" or "percentage"
   * @param {string} trigger event name (paycheck_26, monthly, yearly, static, etc.)
   * @param {string} startYear optional start year
   * @param {string} operation rule operation
   * @param {string} formula the value formula
   * @param {object} options id, after, annual_cap, summary, kind, weights
   */
  addCustom(target, type, trigger, startYear, operation, formula, options = {}) {
    this.rows.push({
      target,
      type,
      default: "",
      trigger,
      start_year: startYear || "",
      operation,
      formula,
      annual_cap: options.annual_cap || "",
      summary: options.summary || "",
      weights: options.weights ? JSON.stringify(options.weights) : "",
      kind: options.kind || "",
      id: options.id || "",
      after: options.after || ""
    });
    return this;
  }

  /**
   * Build the parsed profile files
   * @param {string} fileName optional file name (default: "test.csv")
   */
  build(fileName = "test.csv") {
    const headers = ["target", "type", "default", "trigger", "start_year", "operation", "formula", "annual_cap", "summary", "weights", "kind", "id", "after"];
    const csvRows = [
      headers.join(","),
      ...this.rows.map((row) =>
        headers.map((h) => {
          const val = row[h] ?? "";
          // Quote values containing commas
          return val.includes(",") ? `"${val}"` : val;
        }).join(",")
      )
    ];
    return parseProfileFiles([{ name: fileName, text: csvRows.join("\n") }]);
  }

  /**
   * Simulate this profile with given options
   * @param {object} options year, month, months, seed, set, chart, breakdown
   */
  simulate(options = {}) {
    const defaults = {
      year: 2026,
      month: 1,
      months: 1,
      seed: 1,
      set: "none",
      chart: ""
    };
    return simulateProfiles(this.build(), { ...defaults, ...options });
  }
}

/**
 * Load and parse sample files from the filesystem
 */
export async function loadSampleFiles(...fileNames) {
  const basePath = new URL("../public/samples/finance/profiles/", import.meta.url);
  const files = {};
  for (const name of fileNames) {
    files[name] = await readFile(new URL(name, basePath), "utf8");
  }
  return files;
}

/**
 * Parse multiple sample files together
 * @param {object} sampleTexts keyed by filename
 */
export function parseSampleFiles(sampleTexts) {
  const files = Object.entries(sampleTexts).map(([name, text]) => ({ name, text }));
  return parseProfileFiles(files);
}

/**
 * Run a simulation with merged sample files
 * @param {object} sampleTexts keyed by filename
 * @param {object} options simulation options
 */
export function simulateSampleFiles(sampleTexts, options = {}) {
  return simulateProfiles(parseSampleFiles(sampleTexts), options);
}

/**
 * Assert that a simulation produces expected results
 */
export class SimulationAssertion {
  constructor(result) {
    this.result = result;
  }

  pointCount(expected) {
    assert.equal(this.result.points.length, expected, `Expected ${expected} points but got ${this.result.points.length}`);
    return this;
  }

  initialValue(property, expected, tolerance = 0.01) {
    close(this.result.initial[property], expected, tolerance);
    return this;
  }

  stateValue(property, expected, tolerance = 0.01) {
    close(this.result.state[property], expected, tolerance);
    return this;
  }

  finalValue(property, expected, tolerance = 0.01) {
    close(this.result.state[property], expected, tolerance);
    return this;
  }

  totalAdded(property, expected, tolerance = 0.01) {
    if (!this.result.totals[property]) {
      throw new Error(`No totals for ${property}`);
    }
    close(this.result.totals[property].added, expected, tolerance);
    return this;
  }

  totalRemoved(property, expected, tolerance = 0.01) {
    if (!this.result.totals[property]) {
      throw new Error(`No totals for ${property}`);
    }
    close(this.result.totals[property].removed, expected, tolerance);
    return this;
  }

  hasChart(chartName) {
    assert.ok(this.result.chart, "No chart data in result");
    assert.ok(this.result.chart[chartName], `No chart named ${chartName}`);
    return this;
  }
}

/**
 * Assert on simulation results
 */
export function assertSimulation(result) {
  return new SimulationAssertion(result);
}

/**
 * End-to-end terminal test helper.
 * Allows tests to:
 * - Execute terminal commands (simulate ...)
 * - Verify output format and correctness
 * - Load and validate profile files
 */
export class TerminalTestHelper {
  constructor(terminal) {
    this.terminal = terminal;
  }

  /**
   * Execute a simulate command and parse results
   * @param {string} command the command to execute
   * @returns {object} parsed result with app, options, output, etc.
   */
  async execute(command) {
    return await this.terminal.execute(command);
  }

  /**
   * Run a finance simulation from the terminal
   * @param {string} simulation simulation path (finance/profile, etc.)
   * @param {object} options command options
   * @returns {object} execution result
   */
  async simulate(simulation, options = {}) {
    const opts = Object.entries(options)
      .map(([key, value]) => {
        if (value === true) return `--${key}`;
        if (value === false) return ``;
        return `--${key} ${value}`;
      })
      .filter(Boolean)
      .join(" ");
    
    const command = `simulate ${simulation}${opts ? " " + opts : ""}`.trim();
    return await this.execute(command);
  }

  /**
   * Execute a simulate command and verify it succeeds (no error output)
   * @param {string} simulation simulation path
   * @param {object} options command options
   */
  async expectSuccess(simulation, options = {}) {
    const result = await this.simulate(simulation, options);
    assert.ok(!result.output.includes("Error") && !result.output.includes("Unable"), 
      `Expected success but got: ${result.output}`);
    return result;
  }

  /**
   * Execute a simulate command and verify it fails with expected error
   * @param {string} simulation simulation path
   * @param {object} options command options
   * @param {string|RegExp} expectedError the error message or pattern
   */
  async expectError(simulation, options = {}, expectedError = "") {
    const result = await this.simulate(simulation, options);
    if (typeof expectedError === "string") {
      assert.ok(result.output.includes(expectedError), 
        `Expected error containing "${expectedError}" but got: ${result.output}`);
    } else {
      assert.ok(expectedError.test(result.output), 
        `Expected error matching ${expectedError} but got: ${result.output}`);
    }
    return result;
  }

  /**
   * Load profile files and validate they can be parsed together
   * @param {...string} fileNames file names to load
   */
  async loadProfiles(...fileNames) {
    const sampleFiles = await loadSampleFiles(...fileNames);
    return parseSampleFiles(sampleFiles);
  }

  /**
   * Load and simulate sample files from terminal command
   * @param {string} fileSpec file specification for --file arguments
   * @param {object} options other simulation options
   */
  async simulateWithFiles(fileSpec, options = {}) {
    const files = Array.isArray(fileSpec) ? fileSpec : [fileSpec];
    const fileOpts = files.map(f => `--file ${f}`).join(" ");
    const command = `simulate finance/profile ${fileOpts}${
      Object.entries(options)
        .map(([k, v]) => ` --${k} ${v}`)
        .join("")
    }`;
    return await this.execute(command);
  }
}

/**
 * Helper to create a terminal test helper from a terminal instance
 * @param {object} terminal the terminal instance
 */
export function withTerminal(terminal) {
  return new TerminalTestHelper(terminal);
}
