# Finance Test Harness

A comprehensive testing framework for finance simulations with support for profile building, assertion fluency, and terminal integration.

## Overview

The test harness (`tests/finance-harness.mjs`) provides tools for writing clean, maintainable tests for finance simulations:

- **FormulaProfileBuilder**: Programmatic profile creation with fluent API
- **SimulationAssertion**: Fluent assertions for verifying simulation results
- **TerminalTestHelper**: End-to-end testing with terminal command execution
- **Sample File Utilities**: Loading and parsing profile files from disk

## FormulaProfileBuilder

### Creating Simple Profiles

The builder provides a fluent API for constructing profile files programmatically:

```javascript
import { FormulaProfileBuilder } from "./finance-harness.mjs";

// Create a salary profile with annual raises
const builder = new FormulaProfileBuilder()
  .addStatic("salary", "monetary", 120000)
  .addStatic("raise_rate", "percentage", 0.03)
  .addYearly("salary", "monetary", 2026, "increase", "$salary * (1 + $raise_rate)");

// Run the simulation
const result = builder.simulate({ months: 25, chart: "salary" });
```

### Building Formula Rows

#### Static Properties

Properties with no rules or dependencies:

```javascript
builder.addStatic("birth_year", "monetary", 1984);
builder.addStatic("retirement_age", "monetary", 67);
```

#### Yearly Rules

Rules triggered once per year:

```javascript
builder.addYearly(
  "salary",           // target property
  "monetary",         // type
  2026,               // start year
  "increase",         // operation
  "$salary * 1.03",   // formula
  { 
    id: "salary_2026",
    summary: "event"
  }
);
```

#### Paycheck Rules

Rules triggered on paycheck events:

```javascript
builder.addPaycheck(
  "gross",
  "monetary",
  "set",
  "$base * (1 + $rate)",
  { summary: "event" }
);

builder.addPaycheck(
  "checking",
  "monetary",
  "fund",
  "$gross - $tax",
  { kind: "balance" }  // balance updates accumulate
);
```

#### Monthly Rules

Rules triggered monthly:

```javascript
builder.addMonthly(
  "investment_growth",
  "monetary",
  "set",
  "prev($investment) * $monthly_return"
);

builder.addMonthly(
  "investment",
  "monetary",
  "fund",
  "$growth",
  { id: "deposit", after: "calculate_growth" }
);
```

### Simulation Options

After building, simulate with options:

```javascript
const result = builder.simulate({
  year: 2026,
  month: 1,
  months: 36,
  seed: 1,
  set: "salary:50000",  // override initial values
  chart: "salary,investment"
});
```

## SimulationAssertion

### Fluent Assertions

Verify simulation results with a fluent API:

```javascript
import { assertSimulation } from "./finance-harness.mjs";

assertSimulation(result)
  .pointCount(36)
  .initialValue("salary", 50000)
  .stateValue("investment", 10000)
  .finalValue("salary", 50000 * 1.03 * 3)
  .totalAdded("401k", 15000)
  .hasChart("salary");
```

### Methods

- `pointCount(n)`: Verify number of simulation points
- `initialValue(property, expected, tolerance)`: Check initial property value
- `stateValue(property, expected, tolerance)`: Check final state value
- `finalValue(property, expected, tolerance)`: Alias for stateValue
- `totalAdded(property, expected, tolerance)`: Check total added to property
- `totalRemoved(property, expected, tolerance)`: Check total removed from property
- `hasChart(name)`: Verify chart data exists

All methods return `this` for chaining.

## Sample File Utilities

### Loading Sample Files

Load pre-created profile files from the filesystem:

```javascript
import { loadSampleFiles, parseSampleFiles, simulateSampleFiles } from "./finance-harness.mjs";

// Load files
const files = await loadSampleFiles("historical.csv", "projection.csv");

// Parse them together
const parsed = parseSampleFiles(files);

// Or simulate directly
const result = simulateSampleFiles(files, {
  year: 2002,
  month: 1,
  months: 36,
  set: "job:30000",
  chart: "job,401k"
});
```

### File Structure

Sample files are stored in `public/samples/finance/profiles/`:

- **historical.csv**: Actual historical salary data (past years)
- **projection.csv**: Projection formulas for future years
- **example.csv**: Example data for demonstrations

Files follow the formula profile format with columns:
- target, type, default, trigger, start_year, operation, formula, annual_cap, summary, weights, kind, id, after

## Terminal Integration

### TerminalTestHelper

Execute simulations through the terminal and verify behavior:

```javascript
import { withTerminal } from "./finance-harness.mjs";
import { createTerminal } from "../terminal-core.mjs";

// Create terminal instance
const terminal = createTerminal(root, readJSON);
const helper = withTerminal(terminal);

// Execute simulation
const result = await helper.simulate("finance/profile", {
  "file": "samples/finance/profiles/historical.csv",
  "year": "2002",
  "months": "12"
});

// Verify success/error
await helper.expectSuccess("finance/401k", { months: "12" });
await helper.expectError("finance/profile", { file: "missing.csv" }, "not found");
```

### Methods

- `execute(command)`: Execute terminal command and return result
- `simulate(simulation, options)`: Run a simulate command
- `expectSuccess(simulation, options)`: Assert command succeeded
- `expectError(simulation, options, expectedError)`: Assert specific error occurred
- `loadProfiles(...files)`: Load and parse profile files
- `simulateWithFiles(fileSpec, options)`: Simulate with --file arguments

## Best Practices

### Profile Building

1. **Use meaningful IDs** for rules to aid debugging:
   ```javascript
   .addYearly("salary", "monetary", 2026, "increase", "...", { id: "salary_2026" })
   ```

2. **Order dependent rules** explicitly:
   ```javascript
   .addMonthly("investment", "monetary", "fund", "$growth", { 
     id: "deposit",
     after: "calculate_growth"
   })
   ```

3. **Document formulas** in complex calculations:
   ```javascript
   // Tax calculation: effective rate based on income bracket
   .addMonthly("tax", "monetary", "set", "$salary > 100000 ? $salary * 0.3 : $salary * 0.2")
   ```

### Assertions

1. **Use close() for float comparisons**:
   ```javascript
   import { close } from "./finance-harness.mjs";
   close(result.state.balance, 10000.50, 0.01);  // tolerance
   ```

2. **Chain assertions for readability**:
   ```javascript
   assertSimulation(result)
     .pointCount(12)
     .initialValue("salary", 50000)
     .stateValue("investment", 15000);
   ```

3. **Verify both state and totals**:
   ```javascript
   assertSimulation(result)
     .stateValue("checking", 5000)        // current balance
     .totalAdded("checking", 20000)       // total deposits
     .totalRemoved("checking", 15000);    // total withdrawals
   ```

### Sample Files

1. **Keep historical separate from projection**:
   - Historical files contain actual past data
   - Projection files contain future formulas
   - Merge them for complete simulations

2. **Use consistent naming**:
   - Rule IDs should include the year/event: `job_2025`, `salary_increase_2026`
   - Avoid duplicate IDs when merging files

3. **Document file purpose** at the top of files

## Running Tests

All tests are in `tests/finance.test.mjs` and can be run with:

```bash
npm test -- tests/finance.test.mjs
```

The harness is used throughout the test suite for:
- Creating test profiles programmatically
- Making assertions on simulation results
- Validating sample file parsing and merging
- End-to-end terminal command testing

## See Also

- [Finance App](../apps/simulate/simulations/finance/): Finance simulation source code
- [Terminal Core](../terminal-core.mjs): Terminal simulation framework
