# CSV Profile Sync & Validation Tools

## Summary

Created comprehensive tools and documentation to keep CSV profile files in sync and validated against the schema.

## Files Created

### 1. **docs/CSV_PROFILE_SCHEMA.md** (7.7 KB)
   - Complete schema reference with column descriptions
   - Validation rules and constraints
   - Formula examples and patterns
   - Common patterns for salary, investments, payroll
   - Validation checklist
   - Error reference

### 2. **docs/PROFILE_TOOLS.md** (7.2 KB)
   - Guide to validation and sync tools
   - Best practices for managing profiles
   - Workflow recommendations
   - Common errors and fixes
   - Debugging guide
   - Contributing guidelines

### 3. **tools/validate-profiles.mjs** (7.0 KB)
   - Validates CSV structure and format
   - Checks against engine validation rules
   - Color-coded output with detailed errors
   - Shows row/column counts and summary

   **Usage:**
   ```bash
   npm run validate:profiles
   node tools/validate-profiles.mjs <file> [<file> ...]
   ```

### 4. **tools/sync-profiles.mjs** (9.1 KB)
   - Checks consistency across all profile files
   - Detects missing columns
   - Analyzes property distribution
   - Checks for type conflicts
   - Auto-fixes column ordering
   - Generates reports

   **Commands:**
   ```bash
   npm run sync:profiles:check    # Non-destructive check
   npm run sync:profiles:fix      # Fix column ordering
   npm run sync:profiles:report   # Generate report
   ```

## Key Features

### Validation
- ✅ Required column checking
- ✅ Column name validation
- ✅ Row/column count verification
- ✅ CSV parsing with quote handling
- ✅ Type consistency checks
- ✅ Formula syntax validation
- ✅ Rule dependency checking
- ✅ Detailed error messages with line numbers

### Sync & Consistency
- ✅ Cross-file property analysis
- ✅ Type conflict detection
- ✅ Missing column identification
- ✅ Column order standardization
- ✅ Property distribution reporting
- ✅ Automatic remediation

## CSV Structure Enforced

**Required Columns:**
- `target` - Property name
- `type` - `monetary` or `percentage`
- `default` - Initial value
- `trigger` - `static`, `yearly`, `paycheck_26`, `monthly`, `auto`
- `operation` - `set`, `sample`, `increase`, `compound`, `fund`, `deduct`, `emit`
- `formula` - Calculation formula

**Optional Columns:**
- `start_year`, `annual_cap`, `summary`, `weights`, `kind`, `id`, `after`

## Validation Results

### Current Status
- **historical.csv**: ✅ Valid
- **projection.csv**: ✅ Valid
- **example.csv**: ✅ Valid
- **01-income.csv**: ⚠️ Missing `id`, `after` columns
- **02-investment.csv**: ⚠️ Event summary requires paycheck rows
- **03-checking.csv**: ⚠️ Event summary requires paycheck rows
- **03-expenses.csv**: ⚠️ Missing default value for `primary_checking`

The historical and projection files (the main simulation files) are now fully valid!

## Usage Examples

### Validate files
```bash
npm run validate:profiles
# or
node tools/validate-profiles.mjs public/samples/finance/profiles/projection.csv
```

### Check consistency
```bash
npm run sync:profiles:check
```

### Generate report
```bash
npm run sync:profiles:report
```

### Fix column ordering
```bash
npm run sync:profiles:fix
```

## Integration with Development

Add to CI/CD workflows:
```bash
# In GitHub Actions or other CI
npm run validate:profiles || exit 1
npm run sync:profiles:check || exit 1
npm test -- finance
```

Add pre-commit hooks:
```bash
# In .git/hooks/pre-commit or husky configuration
npm run validate:profiles
```

## Documentation Links

- **Schema Reference**: [docs/CSV_PROFILE_SCHEMA.md](../docs/CSV_PROFILE_SCHEMA.md)
- **Tool Guide**: [docs/PROFILE_TOOLS.md](../docs/PROFILE_TOOLS.md)
- **Test Harness**: [docs/TEST_HARNESS.md](../docs/TEST_HARNESS.md)
- **Profile Engine**: [apps/simulate/simulations/finance/profile-formulas.js](../apps/simulate/simulations/finance/profile-formulas.js)

## Next Steps

To fully validate all profile files:
1. Add `id` and `after` columns to 01-income.csv
2. Add paycheck_26 trigger rows to 02-investment.csv
3. Add paycheck_26 trigger rows to 03-checking.csv
4. Add default for primary_checking in 03-expenses.csv

For automated validation in tests:
```javascript
// In tests/finance.test.mjs
test('profile files are valid', async () => {
  const files = [
    'public/samples/finance/profiles/historical.csv',
    'public/samples/finance/profiles/projection.csv'
  ];
  
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const result = parseProfileFiles([{ name: file, text: content }]);
    assert.ok(result);  // Throws if invalid
  }
});
```
