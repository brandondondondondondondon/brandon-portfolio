# Profile CSV Tools

This directory contains utilities for managing, validating, and syncing finance profile CSV files.

## Tools

### `validate-profiles.mjs`

Validates finance profile CSV files against the schema defined in [CSV_PROFILE_SCHEMA.md](../docs/CSV_PROFILE_SCHEMA.md).

**Features:**
- Structural validation (column presence and format)
- Engine-level validation (parsing and rule checking)
- Detailed error messages with row numbers
- Color-coded output

**Usage:**
```bash
# Validate single file
node tools/validate-profiles.mjs public/samples/finance/profiles/historical.csv

# Validate multiple files
node tools/validate-profiles.mjs public/samples/finance/profiles/*.csv

# From npm scripts
npm run validate:profiles
```

**Output:**
```
✓ File has 15 rows (1 header + 14 data rows)
✓ Parsing successful
ℹ Contains 5 profile(s)
✓ All files valid!
```

### `sync-profiles.mjs`

Keeps CSV files in sync and checks for consistency across the profile ecosystem.

**Features:**
- Detects missing columns across files
- Analyzes property distribution
- Checks for type conflicts
- Auto-fixes column ordering
- Generates consistency reports

**Commands:**

```bash
# Check consistency only (non-destructive)
node tools/sync-profiles.mjs check

# Fix column ordering (modifies files)
node tools/sync-profiles.mjs fix

# Generate detailed report
node tools/sync-profiles.mjs report

# From npm scripts
npm run sync:profiles:check
npm run sync:profiles:fix
npm run sync:profiles:report
```

**Output Examples:**

```
Missing Columns Analysis
------------------------------------------------------------
✓ example.csv: Has all columns
⚠ 01-income.csv: Missing columns: id, after
```

```
Property Analysis
------------------------------------------------------------
ℹ job: appears in 01-income.csv, example.csv, historical.csv
ℹ 401k: appears in 02-investment.csv, 03-checking.csv, example.csv
ℹ Total unique properties: 66
```

## CSV Structure

All finance profile CSVs must follow the standard format defined in [CSV_PROFILE_SCHEMA.md](../docs/CSV_PROFILE_SCHEMA.md).

### Required Columns
- `target`: Property name
- `type`: `monetary` or `percentage`
- `default`: Initial value
- `trigger`: `static`, `yearly`, `paycheck_26`, `monthly`, or `auto`
- `operation`: `set`, `sample`, `increase`, `compound`, `fund`, `deduct`, or `emit`
- `formula`: Calculation formula

### Optional Columns
- `start_year`: Year when rule begins
- `annual_cap`: Annual limit reference
- `summary`: Aggregation type
- `weights`: JSON array for `sample` operations
- `kind`: Balance tracking (`balance` or empty)
- `id`: Rule identifier
- `after`: Ordering dependencies (semicolon-separated)

## Best Practices

### When Adding Properties
1. First, check if property already exists in other files
2. Ensure type is consistent across files
3. Provide a default value
4. Use descriptive names (snake_case)
5. Run validation after changes

### When Adding Rules
1. Use meaningful rule IDs (e.g., `job_2027`, `paycheck_401k`)
2. Add `after` ordering if rule targets same property multiple times
3. Include formula if operation requires calculation
4. Set `summary` for tracked aggregations
5. Use `kind: balance` for accumulated properties

### When Modifying Existing Files
1. Run `sync-profiles check` first to see current state
2. Keep column order consistent
3. Validate after changes
4. Test in simulations before committing

### File Organization

The profile files are organized by domain:

- **historical.csv**: Historical data (2002-2026)
  - Contains salary progression
  - Used for backtesting

- **projection.csv**: Future projections (2027+)
  - Contains salary growth formulas
  - Includes retirement calculations
  - Payroll and tax deductions
  - Investment and mortgage rules

- **01-income.csv**, **02-investment.csv**, **03-checking.csv**, **03-expenses.csv**
  - Modular definitions by domain
  - Used for specific scenario simulations

- **example.csv**: Complete example profile
  - Combines all domains
  - Good reference for new properties

## Validation Workflow

1. **Write CSV** with new properties/rules
2. **Run validator**: `npm run validate:profiles`
3. **Check sync**: `npm run sync:profiles:check`
4. **Review report**: `npm run sync:profiles:report`
5. **Fix issues** if any are found
6. **Run tests**: `npm test -- finance`
7. **Commit** when all pass

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `column count does not match the header` | Missing/extra comma in row | Recount columns |
| `property needs a default` | No default value provided | Add default in first row |
| `conflicting defaults for property` | Different defaults in different files | Use same default |
| `conflicting types for property` | Type mismatch across files | Align to `monetary` or `percentage` |
| `automatic rules need an event source` | Auto rule without paycheck event | Add `emit` operation or `paycheck_26` rule |
| `rules targeting property require explicit ordering with after` | Multiple rules, no ordering | Add `after` column with rule IDs |
| `emit requires paycheck_26 and no formula, weights, cap, or after` | Invalid emit operation | Remove formula, weights, annual_cap, after |

## Schema Reference

For detailed column descriptions, validation rules, examples, and patterns, see:
- [CSV_PROFILE_SCHEMA.md](../docs/CSV_PROFILE_SCHEMA.md)

## Implementation Details

### Validation Flow
1. File structure checks (CSV parsing, row/column count)
2. Schema validation (required columns, types)
3. Engine validation (formula parsing, rule ordering)
4. Consistency checks (types, defaults, dependencies)

### Sync Analysis
1. Load all profile files
2. Normalize column names
3. Collect properties and their definitions
4. Check for conflicts
5. Generate reports
6. Apply fixes if requested

## Contributing

When adding new properties or rules:

1. Update relevant CSV file(s)
2. Run validation tools to check for issues
3. Update [CSV_PROFILE_SCHEMA.md](../docs/CSV_PROFILE_SCHEMA.md) if adding new patterns
4. Add test cases in `tests/finance.test.mjs`
5. Document complex formulas in comments

## Debugging

If validation fails, check:

1. **Column names**: Are they spelled correctly?
   ```bash
   head -1 public/samples/finance/profiles/projection.csv
   ```

2. **Row structure**: Are all rows the same length?
   ```bash
   node tools/validate-profiles.mjs --verbose
   ```

3. **Formula syntax**: Are property references prefixed with `$`?
   - Correct: `$job * 0.14`
   - Wrong: `job * 0.14`

4. **Property defaults**: Does every property have a default?
   - Check first occurrence of each target

5. **Type consistency**: Is type the same across files?
   - Use `sync-profiles report` to check

6. **Dependencies**: Are all referenced properties defined?
   - Check formulas for `$property` references
   - Ensure each referenced property has a default

## See Also

- [TEST_HARNESS.md](TEST_HARNESS.md) - Profile testing utilities
- [CSV_PROFILE_SCHEMA.md](../docs/CSV_PROFILE_SCHEMA.md) - Detailed schema documentation
- `tests/finance.test.mjs` - Profile test examples
- `apps/simulate/simulations/finance/profile.js` - Profile parsing engine
