# Finance Profile CSV Schema

This document defines the structure and validation rules for finance profile CSV files used by the simulate engine.

## Overview

Finance profile CSVs define financial formulas and rules for simulations. They use a formula-based system with triggers and operations to calculate property values over time.

## Required Columns

| Column | Type | Description | Examples |
|--------|------|-------------|----------|
| `target` | string | Property name being defined (alphanumeric + underscore) | `job`, `401k`, `primary_checking` |
| `type` | enum | Data type: `monetary` or `percentage` | `monetary`, `percentage` |
| `default` | number | Initial/fallback value for the property | `0`, `30000`, `0.04` |
| `trigger` | enum | When the rule applies: `static`, `yearly`, `paycheck_26`, `monthly`, or `auto` | `yearly`, `paycheck_26` |
| `operation` | enum | Operation to perform: `set`, `sample`, `increase`, `compound`, `fund`, `deduct`, `emit` | `set`, `fund` |
| `formula` | string | Calculation formula (required except for `static` and `emit`) | `$job * 0.14`, `($salary / 12)` |

## Optional Columns

| Column | Type | Description | Usage |
|--------|------|-------------|-------|
| `start_year` | number | Year when rule begins (yearly triggers only) | `2027` |
| `annual_cap` | reference | Annual limit for contributions `$property_name` (paycheck_26 set only) | `$annual_401k_individual_limit` |
| `summary` | enum | Aggregation type: `value`, `contributions`, `sum`, `event` | `contributions` |
| `weights` | JSON array | Weights for `sample` operation: `[w1, w2, ...]` | `[0.50, 0.33, 0.17]` |
| `kind` | enum | Balance tracking: empty or `balance` | `balance` |
| `id` | string | Rule identifier for ordering (auto-generated if not provided) | `job_2027`, `paycheck_401k` |
| `after` | semicolon-list | Ordering dependencies: `id1;id2;...` | `job_2027;annual_raise` |

## Validation Rules

### Type Safety
- Each property must have exactly one type: `monetary` OR `percentage`
- Cannot mix types across files for the same property
- All properties must have a default value
- Percentage properties cannot use `contributions` or `sum` summary

### Trigger Rules
- **`static`**: Static properties cannot have rules, operation, formula, start_year, annual_cap, weights, id, or after
- **`yearly`**: Annual rules; can use `start_year` to begin in specific year
- **`paycheck_26`**: Monthly paycheck events (triggered ~26 times/year)
- **`monthly`**: Monthly triggers
- **`auto`**: Automatic rules derived from paycheck event sources

### Operation Rules

| Operation | Trigger | Formula | Weights | Annual Cap | After | Notes |
|-----------|---------|---------|---------|------------|-------|-------|
| `set` | any | required | no | optional | yes | Sets property to formula value |
| `sample` | any | JSON array | required | no | yes | Randomly selects from values |
| `increase` | any | required | no | no | yes | Adds formula result to current value |
| `compound` | any | required | no | no | yes | Multiplies current by formula |
| `fund` | any | required | no | no | yes | Accumulates formula result |
| `deduct` | any | required | no | no | yes | Subtracts formula result |
| `emit` | paycheck_26 only | FORBIDDEN | FORBIDDEN | FORBIDDEN | FORBIDDEN | Event trigger for auto rules |

### Formula Constraints
- Maximum 1000 characters per formula
- Maximum 200 tokens per formula
- References use `$property_name` syntax
- Previous values use `prev($property_name)` syntax
- Operations: `+`, `-`, `*`, `/`, parentheses
- Numbers: integers or decimals with optional scientific notation
- Cannot reference self in `set` operations

### Ordering & Dependencies
- Rules targeting the same property must have explicit `after` ordering
- Exception: `emit` operations cannot have `after`
- If property has multiple writers, later ones must reference earlier ones via `after`
- Circular dependencies are forbidden
- `after` references must exist as rule IDs in same trigger group

### Event Rules
- If file has `emit` operations, cannot mix with direct `paycheck_26` rules (must use `auto` rules)
- `auto` rules require an event source in formula dependencies
- Properties with `event` summary must have an event source (`emit` operation)

### ID Requirements
- Rule IDs must be unique across all rules
- IDs are alphanumeric + underscore
- Auto-generated: `{trigger}_{target}` if not specified
- Example: `yearly_job`, `paycheck_26_401k`

## Formula Examples

### Simple Value
```
$job  # Reference to job property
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
```
# Operation: sample
# Formula: [3000, 4000, 5000]
# Weights: [0.5, 0.3, 0.2]
```

## Common Patterns

### Annual Salary Increase with Year Start
```csv
target,type,default,trigger,start_year,operation,formula,summary,id,after
job,monetary,30000,static,,,,,
job_raise_2027,monetary,,yearly,2027,increase,$job * 0.03,event,job_2027,
```

### Monthly Compound Growth
```csv
target,type,default,trigger,operation,formula,kind,summary
balance,monetary,0,static,,,balance,
monthly_rate,percentage,0.0057,static,,,value,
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
# Emit event
job,monetary,30000,paycheck_26,emit,,,job_income_event

# Auto rules triggered by job_income_event
take_home,monetary,0,auto,set,$job - $taxes,event,
401k,monetary,0,auto,fund,$take_home * 0.14,,
```

## Validation Checklist

Before committing CSV files, verify:

- [ ] All properties have both `type` and `default` defined
- [ ] Types are consistent across all files for each property
- [ ] All triggers are valid: static, yearly, paycheck_26, monthly, or auto
- [ ] All operations are valid and match trigger requirements
- [ ] Formulas are syntactically correct (checked by validator)
- [ ] `sample` operations have matching formula array and weights array
- [ ] `emit` operations have no formula, weights, annual_cap, or after
- [ ] Multiple rules on same property have explicit `after` ordering
- [ ] All `after` references point to existing rule IDs
- [ ] No circular dependencies in `after` ordering
- [ ] Column counts match header in all rows
- [ ] No duplicate rule IDs
- [ ] All referenced properties have defaults
- [ ] Percentage properties don't use contributions/sum summary
- [ ] Maximum 500 rows per profile file
- [ ] No unknown columns

## Testing

Use the unified profile tool to check files:

```bash
npm run profile:validate
npm run profile:validate public/samples/finance/profiles/historical.csv
npm run profile:validate public/samples/finance/profiles/*.csv
```

See [PROFILE_MANAGEMENT.md](PROFILE_MANAGEMENT.md) for complete tool documentation.

Validation is also run in tests:
- `tests/finance.test.mjs` - Full suite including profile parsing
- Uses `FormulaProfileBuilder` for programmatic validation

## Related Files

- **Validation code**: `apps/simulate/simulations/finance/profile-formulas.js`
- **Test harness**: `tests/finance-harness.mjs`
- **Sample files**: `public/samples/finance/profiles/*.csv`
