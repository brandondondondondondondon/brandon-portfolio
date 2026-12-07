# Finance Profile CSV Management

Complete guide for managing finance profile CSV files with schema documentation, validation tools, and best practices.

## Quick Start

Validate, sync, and fix profile files with the unified tool:

```bash
# Validate all files
npm run profile:validate

# Check cross-file consistency
npm run profile:sync

# Auto-fix column ordering
npm run profile:fix

# Generate analysis report
npm run profile:report
```

Directly:
```bash
node tools/profile-tool.mjs validate public/samples/finance/profiles/*.csv
node tools/profile-tool.mjs sync|fix|report
```

## CSV Schema

### Required Columns

| Column | Type | Description |
|--------|------|-------------|
| `target` | string | Property name (alphanumeric + underscore) |
| `type` | enum | `monetary` or `percentage` |
| `default` | number | Initial/fallback value |
| `trigger` | enum | `static`, `yearly`, `paycheck_26`, `monthly`, `auto` |
| `operation` | enum | `set`, `sample`, `increase`, `compound`, `fund`, `deduct`, `emit` |
| `formula` | string | Calculation formula |

### Optional Columns

| Column | Type | Description |
|--------|------|-------------|
| `start_year` | number | Year when rule begins (yearly triggers only) |
| `annual_cap` | reference | Annual limit for contributions |
| `summary` | enum | `value`, `contributions`, `sum`, `event` |
| `weights` | JSON array | Weights for `sample` operation |
| `kind` | enum | `balance` for balance tracking |
| `id` | string | Rule identifier |
| `after` | semicolon-list | Ordering dependencies |

## Validation Rules

### Type Safety
- Each property must have one type: `monetary` OR `percentage`
- Cannot mix types across files for the same property
- All properties must have a default value
- Percentage properties cannot use `contributions` or `sum` summary

### Trigger Rules
- **`static`**: Static properties; cannot have rules/formula/after
- **`yearly`**: Annual rules; can use `start_year`
- **`paycheck_26`**: Monthly paycheck events (~26/year)
- **`monthly`**: Monthly triggers
- **`auto`**: Automatic rules derived from paycheck event sources

### Operation Rules

| Operation | Trigger | Formula | Weights | After | Notes |
|-----------|---------|---------|---------|-------|-------|
| `set` | any | required | no | yes | Sets to formula value |
| `sample` | any | JSON array | required | yes | Random selection |
| `increase` | any | required | no | yes | Adds to current |
| `compound` | any | required | no | yes | Multiplies current |
| `fund` | any | required | no | yes | Accumulates |
| `deduct` | any | required | no | yes | Subtracts |
| `emit` | paycheck_26 | FORBIDDEN | FORBIDDEN | FORBIDDEN | Event trigger |

### Formula Constraints
- Maximum 1000 characters
- Maximum 200 tokens
- References: `$property_name`
- Previous values: `prev($property_name)`
- Operations: `+`, `-`, `*`, `/`, parentheses
- Cannot reference self in `set` operations

### Ordering & Dependencies
- Rules targeting same property need explicit `after` ordering
- Exception: `emit` operations cannot have `after`
- Circular dependencies forbidden
- `after` references must exist as rule IDs in same trigger group

### Event Rules
- If file has `emit` operations, cannot mix with direct `paycheck_26` rules
- Must use `auto` rules for event-driven operations
- Properties with `event` summary must have an event source

### ID Requirements
- Rule IDs must be unique across all rules
- Format: alphanumeric + underscore
- Auto-generated: `{trigger}_{target}` if not specified
- Example: `yearly_job`, `paycheck_26_401k`

## Formula Examples

### Simple Value
```
$job  # Reference to property
30000  # Literal number
```

### Arithmetic
```
$job * 0.14  # 14% of job
$salary / 12  # Monthly division
($salary - $taxes) * 0.5  # Complex expression
```

### Previous Values
```
prev($balance) * 1.0057  # Monthly compound growth
prev($mortgage) - $payment  # Mortgage amortization
```

### Conditional (via sample)
```csv
target,type,default,trigger,operation,formula,weights
bonus,monetary,0,yearly,sample,"[0, 5000, 10000]","[0.5, 0.3, 0.2]"
```

## Common Patterns

### Annual Salary Increase with Year Start
```csv
target,type,default,trigger,start_year,operation,formula,summary,id
job,monetary,30000,static,,,,,
job_raise_2027,monetary,,yearly,2027,increase,$job * 0.03,event,job_2027
```

### Monthly Compound Growth
```csv
target,type,default,trigger,operation,formula,kind,summary
balance,monetary,0,static,,,balance,
monthly_rate,percentage,0.0057,static,,,,value
growth,monetary,0,monthly,set,prev($balance) * $monthly_rate,,
balance,monetary,,monthly,increase,$growth,balance,
```

### Paycheck Contributions with Annual Cap
```csv
target,type,default,trigger,operation,formula,annual_cap,summary
401k_contribution_pct,percentage,0.14,static,,,,
annual_401k_limit,monetary,24000,static,,,,
401k_contributions,monetary,0,paycheck_26,set,$income * $401k_contribution_pct,$annual_401k_limit,contributions
401k,monetary,0,paycheck_26,fund,$401k_contributions * 1.5,,balance
```

### Paycheck Events with Auto Rules
```csv
target,type,default,trigger,operation,formula,summary,id
job,monetary,30000,paycheck_26,emit,,,job_income_event
take_home,monetary,0,auto,set,$job - $taxes,event,
401k,monetary,0,auto,fund,$take_home * 0.14,,
```

## Tools

### Validate
Checks CSV structure and formula parsing:
```bash
npm run profile:validate
npm run profile:validate public/samples/finance/profiles/historical.csv
```

Verifies:
- Column count matches header
- Required columns present
- No duplicate column names
- Type consistency across files
- Formula parsing (using simulation engine)

### Sync
Check cross-file consistency:
```bash
npm run profile:sync
```

Checks:
- Missing columns across files
- Type conflicts for shared properties
- Ordering consistency

### Fix
Auto-fix column ordering:
```bash
npm run profile:fix
```

Reorders columns to standard order while preserving data.

### Report
Generate analysis report:
```bash
npm run profile:report
```

Shows:
- Shared properties across files
- Optimal column ordering
- Property count and coverage

## Best Practices

### When Adding Properties
1. Define both `type` and `default` in first file
2. Use same `type` and `default` in other files
3. Add `id` for rules to enable ordering
4. Use clear, descriptive property names (snake_case)
5. Document in PROFILE_MANAGEMENT.md patterns section

### When Adding Rules
1. Give rules explicit `id` (not auto-generated)
2. If multiple rules target same property, use `after` ordering
3. Keep `formula` under 1000 characters
4. Test with `npm run test` before committing
5. Run `npm run profile:validate` to catch issues

### When Modifying Existing Files
1. Run `npm run profile:validate` first to establish baseline
2. Make changes incrementally
3. Validate after each change: `npm run profile:validate`
4. Run `npm run profile:sync` to check consistency
5. Use `npm run profile:fix` to maintain column order
6. Update PROFILE_MANAGEMENT.md if adding patterns

### File Organization
- **historical.csv**: Past financial data (2002-2026)
- **projection.csv**: Future projections (2027+)
- **01-income.csv**: Income sources and rules
- **02-investment.csv**: Investment accounts and growth
- **03-checking.csv**: Checking account transactions
- **03-expenses.csv**: Expense rules

Naming convention: `{number}-{category}.csv` for modular files.

## Validation Workflow

1. **Before editing**: `npm run profile:validate`
2. **After editing**: `npm run profile:validate`
3. **Before committing**: 
   - `npm run profile:validate`
   - `npm run profile:sync`
   - `npm run test`
4. **On CI/CD**: All three validation steps run automatically

## Common Errors

### "column count does not match the header"
- Likely missing commas or misaligned cell count
- Check row for quoted commas inside cells
- Run `npm run profile:fix` to sync column counts

### "duplicate rule id"
- Two rules have same `id`
- Auto-generated IDs can conflict
- Specify explicit `id` for each rule

### "rules targeting X require explicit ordering with after"
- Multiple rules modify same property
- Add `after` dependencies: `after: rule_id_1;rule_id_2`
- Order matters: earlier rules first

### "multiple event sources target X"
- Multiple `emit` operations define events for same property
- Keep one `emit` per event source
- Use different property names for different events

### "after references unknown rule"
- `after` value points to non-existent rule ID
- Check rule `id` spelling
- Verify rule exists in same trigger group

### "rules targeting X require explicit ordering with after"
- Occurs when combining historical.csv and projection.csv
- Each file has rules for `job`, `401k`, etc.
- Add `after: rule_id_from_historical_file` to projection.csv rules

## Implementation Details

### Validation Flow

1. **Structural**: CSV format, columns, types, counts
2. **Engine**: Formula parsing, rule ordering, circular dependencies
3. **Consistency**: Types match across files, ID uniqueness

### Sync Analysis

Analyzes all profile files to report:
- Columns present in each file
- Type definitions per property
- Dependencies and ordering

Provides optimal column ordering based on:
1. Required columns first (in order)
2. Optional columns (by frequency)
3. Unknown columns (alphabetical)

## Related Files

- **Validation code**: `apps/simulate/simulations/finance/profile-formulas.js`
- **Tool code**: `tools/profile-tool.mjs`
- **Test harness**: `tests/finance-harness.mjs`
- **Sample files**: `public/samples/finance/profiles/*.csv`
- **Tests**: `tests/4percent-rule.test.mjs`, `tests/profile-validation.test.mjs`

## Checklist Before Committing

- [ ] All properties have both `type` and `default`
- [ ] Types consistent across all files for each property
- [ ] All triggers valid: static, yearly, paycheck_26, monthly, auto
- [ ] All operations valid and match trigger requirements
- [ ] Formulas syntactically correct
- [ ] `sample` operations have formula array and weights array
- [ ] `emit` operations have no formula, weights, annual_cap, or after
- [ ] Multiple rules on same property have explicit `after` ordering
- [ ] All `after` references point to existing rule IDs
- [ ] No circular dependencies
- [ ] Column counts match header
- [ ] No duplicate rule IDs
- [ ] All referenced properties have defaults
- [ ] Percentage properties don't use contributions/sum
- [ ] Maximum 500 rows per file
- [ ] No unknown columns
- [ ] All validation and tests pass

## See Also

- [TEST_HARNESS.md](TEST_HARNESS.md) - Simulation test infrastructure
