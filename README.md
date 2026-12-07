# brandonOS

A static, browser-based terminal for a personal notebook. Its filesystem is
read-only and simulated; it cannot browse the visitor's device or run real
shell programs. Audio and financial simulations can read files the visitor
explicitly selects.
The site builds with Vite; animations use Motion Canvas.

## Run locally

With Node.js 22 installed, run this from the repository root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Keep the development server bound to
localhost. To preview a production build:

```sh
npm run build
npx vite preview --host 127.0.0.1
```

Opening `index.html` directly will not work; the site must be served over HTTP.

## Use the terminal

The terminal starts in the visitor's home directory, `/home/visitors` (shown as `~` in the
prompt). The simulated filesystem root is `/`; its Linux-style system
directories include placeholders. `/var/log` and `/logs` are separate empty
directories. Type `help` for the supported commands (`ls`, `cd`, `pwd`, `cat`,
`man`, `simulate`, and `clear`). For example:

```text
cd notebook
cat welcome.txt
```

Paths can use `~`, `/`, `.` and `..`. `pwd` shows the absolute path; `cd`
without an argument returns home. Commands accept at most one path; shell
quoting, pipes, and real programs are not supported. Use Up and Down
for command history, Tab for completion, and Tab twice for ambiguous matches.
Shift+Tab moves focus out of the input.

## Simulations

Type `man simulate` for the simulator manual, including discovery, shared
options, and examples. `man` completes available manual names with Tab and
displays them in terminal history rather than opening a pager. Manuals are
indexed under `/usr/share/man`; `man` currently documents `simulate`.

Run `simulate help physics/projectile` to list parameters and their short and
long flags. Simulation Tab completion omits the optional `.json` extension;
ordinary filesystem commands still show filenames with their extensions.
After a simulation path, Tab also completes available flags and fixed choices
such as `--audio ask` and `--output summary`; press Tab twice to list matches.
For example, `simulate physics/projectile -s 30 -a 45` runs with
the specified speed and angle; omitted parameters use their defaults. Projectile
motion calculates range, flight time, and maximum height for level ground.
Its animation includes velocity and gravity arrows, plus time graphs for
height, horizontal distance, total path length, and speed. Trajectory axes are
scaled independently; graphs show physical values.
For a fall from rest, use `simulate physics/projectile -s 0 -h 80 -g 10`.
The summary reports flight time and impact speed. Projectile motion assumes
constant gravity and no air resistance, so high-speed and high-altitude results
are idealized. Speed supports 0 to 2,000 m/s and height supports 0 to 20,000 m.

The computation simulations visualize bubble, insertion, and selection sort.
Run `simulate help computation/bubble` for options, or try:

```text
simulate computation/bubble --values 5,2,4,1
simulate computation/insertion -v 5,2,4,1
simulate computation/selection -v 5,2,4,1
```

Lists contain 1 to 12 comma-separated integers from 0 to 100, without spaces.
Highlighted bars show the values being compared or swapped. The summary
reports the sorted values, comparisons, and swaps. Insertion sort uses adjacent
swaps; bubble sort stops early when a pass makes no swaps.

`simulate audio/profile --audio ask` opens a file picker for a local WAV or
MP3 file. If the browser does not open it automatically, use the displayed
file input. The app decodes and analyzes the file locally, without playback or
uploading it. The page also loads Google Tag Manager, whose configured tags
are managed separately. Browser decoding support varies; invalid or
unsupported files produce an error. The fixed-width image covers the entire
track and shows overall, bass, mid, and treble RMS levels on the same -60 to 0
dBFS scale. Each track fills the same width, so timestamps vary with duration.
The band split is approximate and does not identify
genres. `--size` changes the display width, `--output summary` hides the image,
and `--output animation` shows only the image. `--max-duration` does not apply
to this static, full-track visualization.

Financial simulations show estimates and a static timeline:

```text
simulate finance/loan --principal 300000 --rate 6.5 --months 360
simulate finance/401k --initial 10000 --contribution 500 --employer 100 --gain 7 --years 30
simulate finance/account --file ask --project-to 120 --window 12
```

Use `simulate help finance/loan` or `simulate help finance/401k` for ranges and
defaults. Loan terms are whole months; the fixed annual rate is divided by 12
and payments are made monthly. The estimate excludes fees, taxes, insurance,
extra payments, and per-payment rounding. The chart compares remaining balance
with cumulative principal and interest paid.

#### Mortgage & Loan Modeling

The example profile includes mortgage and property tax calculations with full tracking:

```text
simulate finance/profile --file samples/finance/profiles/example.csv --months 360
```

Modify these variables in `example.csv` to customize:

**Mortgage:**
- `mortgage_principal`: Loan amount (e.g., 360000)
- `mortgage_annual_rate`: Interest rate (e.g., 6.5%)
- `mortgage_term_months`: Term in months (e.g., 360 for 30 years)
- `mortgage_monthly_payment`: Fixed payment amount

**Property Tax:**
- `property_appraised_value`: Home value for tax assessment (e.g., 500000)
- `property_tax_rate`: Local annual tax rate (e.g., 0.012 for 1.2%)

The profile tracks monthly:
- `mortgage_month_interest`: Interest accrued
- `mortgage_month_principal`: Principal paid
- `mortgage_balance`: Remaining balance
- `mortgage_interest_paid`: Cumulative interest
- `mortgage_principal_paid`: Cumulative principal
- `property_tax_monthly`: Monthly property tax (annual ÷ 12)
- `property_tax_paid`: Cumulative property tax

Customize with `--set` flags (comma-separated for multiple values):

```text
simulate finance/profile --file samples/finance/profiles/example.csv \
  --set "property_appraised_value:450000,property_tax_rate:0.015" \
  --months 360
```

#### Retirement Planning

The profile includes retirement age and 4% rule withdrawal modeling:

**Retirement Variables:**
- `birth_year`: Your birth year (default 1984, currently age 40-41)
- `retirement_age`: Target retirement age (default 65)
- `retirement_401k_at_retirement`: Captured 401k balance at retirement year
- `retirement_annual_withdrawal_rate`: Safe withdrawal rate (default 0.04 = 4% rule)
- `retirement_annual_withdrawal`: Annual amount based on 4% rule
- `retirement_monthly_withdrawal`: Monthly distribution to checking account

The 4% rule calculates withdrawals as: `portfolio_balance × 0.04 / 12 = monthly_income`

**Historical + Projection Example:**

Combine historical salary data with projection formulas for realistic lifetime planning:

```text
simulate finance/profile \
  --file samples/finance/profiles/historical.csv \
  --file samples/finance/profiles/example.csv \
  --year 2002 \
  --months 840 \
  --checkin-interval 12 \
  --chart 401k,primary_checking,retirement_monthly_withdrawal
```

This shows:
- **Ages 18-26 (2002-2026):** Actual historical salary progression from `historical.csv`
- **Ages 26+ (2026-2072):** Projected with 3% annual raises and 401k growth from `example.csv`
- **Age 65 (2049):** Automatic retirement transition; withdrawals begin
- **Lifetime view:** 70 years from age 18 through retirement at 65 and beyond

**Create your own historical profile** (`samples/finance/profiles/historical.csv`):

```csv
target,type,default,trigger,start_year,operation,formula,annual_cap,summary,weights,kind
job,monetary,30000,yearly,2002,set,30000,,event,,
job,monetary,,yearly,2003,set,31500,,event,,
job,monetary,,yearly,2004,set,33000,,event,,
job,monetary,,yearly,2010,set,42000,,event,,
job,monetary,,yearly,2015,set,55000,,event,,
job,monetary,,yearly,2020,set,60000,,event,,
job,monetary,,yearly,2026,set,65000,,event,,
job,monetary,,paycheck_26,,emit,,,,,
```

Then use both files to see your complete financial picture from age 18 through retirement!

**Single-file retirement planning:**

Plan your retirement with realistic projections:

```text
simulate finance/profile --file samples/finance/profiles/example.csv \
  --set "birth_year:1984,retirement_age:65,job:5000" \
  --months 540 \
  --chart 401k,retirement_monthly_withdrawal \
  --checkin-interval 5
```

Test different scenarios (retire early, late, or change market returns):

```text
# Retire at 60 instead of 65
simulate finance/profile --file samples/finance/profiles/example.csv \
  --set "birth_year:1984,retirement_age:60,job:5000" \
  --months 540 \
  --chart 401k,primary_checking,retirement_monthly_withdrawal

# Adjust to your birth year
simulate finance/profile --file samples/finance/profiles/example.csv \
  --set "birth_year:1980,retirement_age:67,401k_monthly_return:0.0065" \
  --months 600 \
  --chart 401k,retirement_monthly_withdrawal
```

You'll see the chart transition from accumulation (income phase) to distribution (retirement phase) automatically when you reach retirement age.

For loan analysis and scenario comparison, use:

```bash
node apps/simulate/simulations/finance/mortgage-analysis.js
```

This tool uses the underlying `loan.js` module to generate detailed reports comparing different rates, terms, and extra payment scenarios. Example: $360k at 6.5% for 30 years = $2,275/month. Adding $200/month extra saves $108,915 in interest and 6+ years.

See `apps/simulate/simulations/finance/loan.js` for the calculation library.

The profile simulation displays an annual breakdown summarizing the first year's income and deductions:

- **Gross Income (annual)**: Total income over 12 months
- **Deductions**: Insurance, HSA, 401(k), and tax contributions
- **Gross Take-Home Pay (annual)**: Income after all deductions

Filter and customize the annual breakdown with `--breakdown`:

```text
simulate finance/profile --file samples/finance/profiles/example.csv \
  --breakdown income:take_home_pay \
  --breakdown-exclude annual_401k_individual_limit \
  --months 360
```

The 401(k) projection uses a constant *effective* annual return converted to an
equivalent monthly rate. Your and your employer's fixed dollar contributions
are added at each month end. The summary separates contributions, starting
balance, and investment growth; the chart shows balance, employee and employer
contributions, and investment growth separately. It excludes taxes, fees, inflation,
contribution limits, changing returns, and other plan rules. Returns are not
guaranteed and the result is not financial advice.

For these static charts, `--output animation` shows only the chart and
`--max-duration` has no effect; `--size` and `--output summary` work as above.

The account simulation accepts `--file ask` to open a file picker and read a
local CSV or tab-separated `.tsv` file. If the picker is blocked or cancelled,
run the command again to retry. The page also loads Google Tag Manager, whose
configured tags are managed separately. The file must contain one consecutive,
chronologically ordered row per month, with `year`, `month`, `balance`, and at least one contribution
and withdrawal column. Column names are case-insensitive; singular or plural
names and suffixes such as `contribution-self`, `contributions-employer`, and
`withdrawals-tax` are accepted. All contribution columns are summed, as are
all withdrawal columns, so do not include both totals and their components.
Amounts, including withdrawals, must be non-negative; use zero for no activity.
Currency symbols and thousands separators are supported. In comma-separated
files, quote amounts containing commas:

```csv
year,month,contributions-self,contributions-employer,withdrawals,balance
2026,1,$360,$180,$0,$540
2026,2,$360,$180,$0,"$1,080"
```

`--project-to` is the number of additional future months after the input rows;
60 historical months and `--project-to 120` produce 120 projected months,
or 180 months total. It defaults to 120 and accepts 1 to 1200 months. `--window 0`
(the default) uses all history; `--window 12` uses the latest 12 rows to
estimate monthly contributions, withdrawals, and returns. The implied return
for a row is `(balance - contributions + withdrawals) / previous balance - 1`,
assuming cash flows at month-end. The first row has no previous balance; rows
with a zero previous balance do not supply a return. A selected window may use
the preceding row outside the window as its starting balance. The arithmetic
average of measurable monthly returns and average monthly cash flows are held
constant during projection; the summary shows the number of measurable
returns. At least one return is required to project. Inconsistent cash flows,
missing months, or insufficient history produce an error rather than a partial
projection. Projected withdrawals are capped at the available balance, and
multiple withdrawal columns share the available amount proportionally. The
summary reports when capping occurs. Returns can vary and estimates are not
financial advice.

The account chart shows balance, each contribution and withdrawal column as
separate cumulative totals, and cumulative net growth / interest. Solid lines
are historical; dashed lines are projected. Net growth / interest is the
change in balance excluding cash flows since the first recorded balance; it
can include fees or other adjustments, not just interest or investment gains.
The first month's growth is unknown because its starting balance is missing.
For a positive outstanding debt balance, record new borrowing as contributions
and payments as withdrawals. Under that convention positive net growth can
represent interest charged; fees and other adjustments cannot be distinguished
from interest. When a projected payment exhausts the balance it is capped,
with later payments capped as well if no new funds are added.

`--account-type auto` (the default) recognizes the bundled samples as debt,
investment, or deposit accounts. Local files use generic explanations unless
you specify `--account-type debt`, `investment`, or `deposit`; `generic` forces
the neutral explanation for any file. This changes labels and guidance, not the
projection calculation.

The summary annualizes the average monthly return *as if it repeated every
month* and shows equivalent nominal annual rates for daily, monthly, quarterly,
and annual compounding. The daily scenario assumes a 365-day year and an
equal-length average month. These are alternative assumptions, not identified
account terms: monthly balances cannot uniquely reveal a stated rate or
compounding frequency. Actual accrual and crediting dates, changing rates,
cash-flow timing, fees, and rounding can change the result. A 401(k) typically
has variable investment returns, not a fixed interest rate; the annualized
average is not its realized historical return or a guaranteed future return.

Try these downloadable, fictional five-year histories:

- [Savings](public/samples/finance/savings.csv): $5,000 initial balance,
  $250 monthly contributions, approximately 4% effective annual return.
- [401(k)](public/samples/finance/401k.csv): $20,000 initial balance,
  $500 monthly employee and $250 employer contributions, with varying
  positive and negative monthly investment returns.
- [CD](public/samples/finance/cd.csv): $10,000 initial balance, no additional
  deposits or withdrawals, approximately 5% effective annual return.

Use any bundled sample directly without opening a file picker:

```text
simulate finance/account --file samples/finance/savings.csv --project-to 120
simulate finance/account --file samples/finance/401k.csv --project-to 120
simulate finance/account --file samples/finance/cd.csv --project-to 120
```

Tab completes bundled sample paths. Only listed bundled paths are accepted; use
`--file ask` for files on your computer. The first recorded balance is the
baseline; the simulator measures returns from the following month. Values are rounded to cents.
Projecting the CD beyond its sample assumes the same rate continues; it does
not model maturity, renewal, penalties, or rate changes.

These additional fictional histories cover January 2023 through December 2025:

- [Home mortgage](public/samples/finance/mortgage.csv): $360,000 initial
  principal, 6.5% nominal annual interest, and $2,275.44 monthly
  principal-and-interest payments over a 30-year term; no escrow, insurance,
  or property taxes.
- [Car loan](public/samples/finance/auto-loan.csv): $30,000 initial principal,
  7.5% nominal annual interest, and $518.70 monthly payments over 72 months.
- [Credit card](public/samples/finance/credit-card.csv): $4,200 initial
  balance, 24.99% nominal annual interest, varying new charges and payments.
  The balance grows in this example; real cards may calculate interest and
  minimum payments differently.
- [401(k) with raises](public/samples/finance/401k-career.csv): $25,000
  initial balance; monthly employee and employer contributions rise each year
  from $600 and $300 to $660 and $330, with variable positive and negative returns.

The debt examples use the nominal annual rate divided by 12, month-end flows,
and balances rounded to cents. These rates are illustrative, not current market
quotes. Try:

```text
simulate finance/account --file samples/finance/mortgage.csv --project-to 120
simulate finance/account --file samples/finance/auto-loan.csv --project-to 120
simulate finance/account --file samples/finance/credit-card.csv --project-to 120
simulate finance/account --file samples/finance/401k-career.csv --project-to 120
simulate finance/account --file ask --account-type debt --project-to 120
```

### Behavior-driven financial profiles

`finance/profile` simulates named properties from one or more behavior CSV/TSV
profiles. This is separate from the historical account projection above.

#### Run the complete career profile

The bundled [example.csv](public/samples/finance/profiles/example.csv) contains
all the career behaviors in one file. Run this in the brandonOS terminal:

```text
simulate finance/profile --file samples/finance/profiles/example.csv --set job:5000,disability:0 --months 360 --seed 1 --breakdown income:take_home_pay --chart primary_checking,401k,401k_contributions,401k_gains
```

This sets gross job income to $5,000 per paycheck, monthly disability income
to $0, and runs 360 months (30 years). Set `job` to your gross biweekly
paycheck and `disability` to your monthly amount. To edit the behaviors,
download the CSV, make your changes, and use `--file ask` to select your copy.
Only the bundled example path can be used directly for `finance/profile`;
other local files must be selected through the picker.

The bundled figures are fictional. For personal scenarios, pass values with
`--set` or select a private profile stored outside the repository. Overrides
do not modify the CSV; commands and results remain visible in the terminal
and its in-memory history until the page is reloaded.

#### Build the same simulation from separate profiles

Download these files into the same local folder:

1. [01-income.csv](public/samples/finance/profiles/01-income.csv) defines job
  and disability income and raises.
2. [02-investment.csv](public/samples/finance/profiles/02-investment.csv) defines
  payroll deductions, contribution totals, and the employer match.
3. [03-checking.csv](public/samples/finance/profiles/03-checking.csv) adds
  job take-home pay and disability income to checking and applies 401(k) growth.

Run the following command and select all three files together in the picker:

```text
simulate finance/profile --file ask --set job:5000,disability:0 --months 360 --seed 1 --breakdown income:take_home_pay --chart primary_checking,401k,401k_contributions,401k_gains
```

With the same inputs and seed, these profiles reproduce the single-file example.
Optionally also select [03-expenses.csv](public/samples/finance/profiles/03-expenses.csv)
to deduct $3,500 per month from checking; that changes the results. Formulas
and explicit rule dependencies determine execution order, independently of
file and row order. A profile can define multiple properties, and a property
referenced in one file can be defined in another. Files are read locally;
separately managed page tags still apply.

The projection chart plots month-end values. The default is `take_home_pay`;
use `--chart` for up to 12 comma-separated properties. Add
`--breakdown start:end` to trace the first simulated month's active calculations
back from `end`; `start` must be among its dependencies. The bar chart shows
the first paycheck's end values for those properties, including other inputs,
intermediate calculations, and referenced limits. A property changed after it
was used is shown at its end-of-month value, not necessarily the value used.
The bars can include overlapping amounts and different time periods, so they
should not be added together. Monetary and percentage dependencies are shown
separately. The breakdown is off by default (`--breakdown none`).
To hide individual bars without changing the simulation or dependency tracing,
add `--breakdown-exclude annual_401k_individual_limit` (or a comma-separated list). The start
and end properties cannot be excluded. For example:

```text
simulate finance/profile --file samples/finance/profiles/example.csv --set job:5000 --months 360 --breakdown income:take_home_pay --breakdown-exclude annual_401k_individual_limit --chart primary_checking,401k,401k_contributions,401k_gains
```

The annual 401k limit still affects contributions and remains in the property table.

Alternatively, add `--monthly-chart`
to show a separate first-month breakdown with up to 12 properties. A bare
property name shows its end-of-month value; `name:change` shows its net change
from the starting default or `--set` override. Use `:change` for cumulative
deduction and contribution properties, and bare names for paycheck values such as
`income` and `take_home_pay`. These paycheck values show the last event in the
first simulated month. The breakdown is a snapshot, not an average or a
forecast of every month's paycheck. It
does not distinguish deposits from withdrawals within that month.
Choose monetary or percentage properties, not both, for a single breakdown.
The monthly chart is off by default (`--monthly-chart none`).
Other profiles without a
`take_home_pay` property must specify a property they define with `--chart`.
Monetary values and percentages appear in separate charts with their own scales.
Older profiles using `unaccounted` or `free_money` can still be charted with
`--chart unaccounted` or `--chart free_money`.
The table reports initial, first-year and final values, total contributions,
and cumulative increases and decreases. The first year covers the first 12
simulated months, or the whole simulation when shorter; its header shows the
last included month. Profile `summary` rules determine whether the first-year
value is a balance, a sum of periodic amounts, or contributions. Without a rule,
it is the property value at the end of that period. Total contributions count
positive amounts added by `fund` and `transfer`, excluding starting balances,
investment growth and `set` changes; a `sum` rule instead totals periodic
amounts over the whole simulation; an `event` rule sums paycheck-event values.
Total increases and decreases also include
investment growth and changes caused by `set`, not just cash flows.
The initial value is normally a nonzero CSV default or a `--set` override
(including zero). For a zero default without an override, it is the first
calculated or set value; for a paycheck-event target it is the completed first
event's value, rather than an intermediate calculation. Formula profiles can
mark a property as a `balance` to show its actual starting value, including
zero. An `event` summary takes precedence and shows the actual first-event
value, even if the starting value was overridden. If no operation runs, it
remains at its default or override. Negative property balances are allowed.
`--set` overrides starting values using
comma-separated `name:value` pairs; in legacy profiles the override also takes
precedence over a monetary `set` in the first simulation month. `--year`, `--month`, and
`--months` set the start and duration (1–1200 months); `--seed` controls
repeatable random choices. A later start uses the supplied defaults as its
starting state; earlier transactions are not replayed.

#### Formula profiles

The bundled examples use the formula format. Each file needs the columns
`target,type,default,trigger,operation,formula`. Optional columns are
`start_year`, `annual_cap`, `summary`, `weights`, `kind`, `id`, and `after`.
Each property needs a numeric default in at least one row targeting it; types
are `monetary` or `percentage`. Use `trigger=static` with no operation or
formula for inputs that do not change automatically. Defaults and types must
agree across rows and files.

- Triggers run in this order: `yearly` (each January, optionally beginning
  with `start_year`), `paycheck_26` (three events in January and July, two
  in other months), then `monthly` (once after paychecks). Each paycheck is
  a separate event; a midyear start does not replay earlier events.
- Give an income source `trigger=paycheck_26` and `operation=emit` to emit
  an event without changing its value. Leave `formula` blank for `emit`.
  Leave the trigger blank (or use `auto`) on downstream formula rules: they
  run when an event reaches a property referenced in their formula, including
  transitively through other automatic rules. Static inputs and yearly
  changes do not themselves emit events. For example:

  ```csv
  target,type,default,trigger,operation,formula
  job,monetary,5000,paycheck_26,emit,
  income,monetary,0,,set,$job
  health,monetary,0,,set,$income * 0.02
  ```

  An automatic rule must connect to an event source; disconnected rules are
  errors. A `sample` has no property references and needs an explicit
  scheduled trigger. Directly scheduled paycheck rules remain supported, but
  cannot be mixed with emitted sources in the same profile.
- If an automatic rule depends on multiple sources, it runs once for each
  source's event, using the latest values of its other inputs. Each source's
  paycheck events are interleaved by rule ID; actual dates are not modeled.
  An `event` summary for an emitted source or automatic target includes only
  events that reached that property.
- A formula can contain numeric literals, `$property` references, parentheses,
  and `+`, `-`, `*`, `/`. For example, `$income * $health_fraction` computes
  a health deduction. `prev($property)` reads its value at the start of the
  current trigger execution: for paychecks, at the start of that source's
  event; for monthly rules, after that month's paychecks. Both current and
  `prev` references can connect automatic rules to event sources. Formulas
  cannot run arbitrary code.
- `set` replaces the target; `increase`, `compound`, and `fund` add the
  formula's result; `deduct` subtracts it. `fund` records a contribution.
  For `sample`, put a JSON number array in `formula` and a matching
  non-negative weight array in `weights`, quoting the arrays in CSV. Choices
  use `--seed`. `set` cannot read its own current value via `$target`; use
  `prev($target)` or an additive operation instead.
- Current-value references and `annual_cap` automatically order rules within
  each trigger. Missing properties and cyclic dependencies are errors.
  `prev` reads the trigger-start snapshot and does not add an ordering
  dependency. Independent rules use their IDs for a deterministic order.
  To order side effects, give rules unique `id` values and list prerequisite
  IDs in `after`, separated by semicolons. Multiple rules writing the same
  property in one trigger must be explicitly ordered. By default a rule's ID
  is its trigger and target joined by an underscore. Ordering applies when
  both rules are active; `after` does not activate a rule before its
  `start_year`.
- `annual_cap` accepts a `$property` reference on a paycheck-triggered `set` rule;
  its result is limited to the remaining calendar-year cap. The accumulated
  amount resets in January and is shared across source events for the same
  target. The example uses this for employee 401(k) contributions.
- Set `kind=balance` to report the starting default or override as the
  initial value, even when it is zero. `summary` can be `value`,
  `contributions`, `sum`, or `event`, as described above; percentages only
  support `value`.

The formula format and the legacy format below cannot be mixed in one run.
To use the optional expenses file with the bundled profiles, select it along
with the other three files; its `after` rule orders it after monthly disability
funding.

#### Legacy behavior profiles

Existing legacy profiles remain supported. Their rules use row order rather
than formula dependencies, so select legacy files in the intended order. The
following columns and rules apply only to the legacy format:

Each profile needs the columns `year,month,operation,operation_type,target,
source,value,default`. The optional columns are `target_type`, `from`,
`condition`, `id`, `limit_function`, `limit`, `weights`, `distribution`,
`step`, `default_weight`, `summary`, and `event`; `target_type` can be `monetary` (the default)
or `percentage`. Names use
letters, digits, or underscores. Every named property needs a numeric `default`
in at least one row targeting it; conflicting defaults are an error. `self`
means the target itself as the source. Defaults are starting values, not
automatic monthly income.

- A specific year starts a recurring behavior in that year; `*` means all
  years. A month number runs each year in that month; `*` runs every month.
  Exception: `set,monetary` runs once in its exact year and month. Use
  `sample,monetary` to set a recurring value, including a weighted choice.
- A later start year replaces an earlier rule with the same operation,
  target, source, `from`, and month. Use an optional `id` to distinguish
  otherwise identical rules; rules with the same `id` and month replace each
  other. Conflicting rules with the same start year are rejected. Active
  rules execute in file/row order, so put funding before transfers or expenses.
- Set `event` to `paycheck_26` for a contiguous block of paycheck rules; leave
  it blank for monthly rules. The block executes once per paycheck: three times
  in January and July, twice in other months. Monthly rules before and after the
  block run once, in order. The same block may span multiple profile files.
- `set` and `sample` replace the target; `increase`, `compound`, and `fund` add to it;
  `deduct` subtracts; `transfer` adds to the target and subtracts from
  `from` (or `source` if `from` is empty). `fund` creates money without
  subtracting the source, e.g. salary deposited into a paycheck. Investment
  growth stays in the investment until transferred out.
- `monetary` uses `value` as an amount; `percentage` multiplies the source
  by `value`; `annualized_pct` multiplies the source by `value / 12`.
  Percentages are decimals: `0.03` is 3%. `from` lets one property determine
  a transfer amount while another property supplies the funds. A `value` or
  `limit` can reference another property using `$name`, such as
  `$annual_raise` or `$annual_401k_individual_limit`; referenced properties need defaults.
- `limit_function` `maximum` or `minimum` bounds the resulting target value
  by `limit`, e.g. cap the salary after a raise. `annual_sum` caps the
  cumulative amounts of limited rows sharing an operation and target per
  calendar year; it resets in January. Only rows with `annual_sum` count
  toward that cap. `under_annual_limit` requires this function;
  `remaining_balance` transfers the full current `from`/source balance.
  Flows are not otherwise capped to available funds.
- To sample a value, put JSON arrays in `value` and `weights` (quote each
  array in CSV). Weights must be non-negative and their total across possible
  values must be positive; they are normalized even if they do not sum to one.
  `distribution=exact` chooses one listed value. `distribution=step` builds
  a grid from the first to last listed value using a positive `step`; listed
  values use their supplied weights and unlisted grid values use
  `default_weight`. Listed values must be increasing and aligned to the grid.
- Optional `summary` metadata is specified on a row targeting the property.
  `value` (the default) shows its first-year-end value; `contributions` shows
  positive `fund` and `transfer` additions in the first year; `sum` adds each
  month's end value, `sum:factor` multiplies each monthly value by a positive
  factor before adding it, and `sum:$property` sums another defined monetary
  property's monthly values. `event` sums the property's value after each
  paycheck. For `sum` and `event` rules the total-contributions column
  uses the same sum over the full simulation. Percentages use `value` only.
  Conflicting rules for a property are rejected.

The bundled career example starts with fictional gross job pay (`job`) of
$5,000 per paycheck, monthly disability income of $0, and a $0 401(k).
It models exactly 26 paychecks each calendar year: three in January and July,
and two in every other month. This matches the supplied 2026 payday pattern,
but repeats the same months in later years rather than tracking actual dates;
real biweekly schedules can have 27 paydays in a year.
`income` is gross pay per event. Each January from 2027, job pay receives a
sampled 3%, 4%, 5%, or 10% raise with no salary cap. Disability income has
no automatic raise.

The first paycheck illustrates the job's payroll calculation:

- Gross income is $5,000. Pre-tax deductions are $100 health, $10 dental,
  $5 vision, $250 HSA, and $700 for the 401(k), leaving $3,935 in
  `taxable_pay`. The deduction fractions (`health_fraction`, `dental_fraction`,
  etc.) are configurable via `--set`. You can either override the fraction directly
  (`--set health_fraction:0.03`) or pass the desired dollar amount
  (`--set health:150`), which is automatically converted to a fraction based on
  the job income. For example, `--set job:5000,health:150,dental:20` on a
  $5000 paycheck sets the health and dental deductions to $150 and $20.
- Federal income tax is 25% of taxable pay; state income tax defaults to 0%
  and can be set with `--set state_tax_rate:0.05` for a 5% rate.
  Social Security and Medicare are 6.2%
  and 1.45% of pay after health, dental, vision, and HSA deductions, but
  before the pre-tax 401(k) deduction.
- Life insurance is $5 and `take_home_pay` is $2,591.67. The
  `payroll_deduction_roth_life_insurance` name denotes an after-tax deduction
  in this example; it does not model a Roth retirement account.

Each paycheck is calculated separately, including any partial 401(k)
contribution when the annual cap is reached. The chart and monthly breakdown
show month-end values, so paycheck properties represent the last paycheck in
the month. Investment growth is applied once a month. Disability income is added directly to
`primary_checking` each month and is not included in job income, payroll
deductions. The example assumes the amount entered is the
amount deposited; it does not calculate any taxes or withholding on disability
income. Actual tax treatment depends on the benefit and circumstances.
The monthly breakdown can also show `health:change` and
`401k_contributions:change` for that month's contributions. `health`, `dental`,
`vision`, `hsa`, `income_tax`, `social_security`, `medicare`, and
`life_insurance` are cumulative tracking totals, not additional income.
HSA contributions have no modeled annual cap, investment growth, or withdrawals.

In the table, `job`, `income`, payroll deduction, tax, and take-home initial
values represent the first paycheck, while first-year and total-contributions
values sum the simulated paycheck events. For example, a full calendar year
at $5,000 per paycheck totals $130,000. A partial year or a year spanning a
raise sums only the paychecks in that simulated period. `401k` and
`primary_checking` initial values are starting balances. Each paycheck's
take-home pay is added to `primary_checking`.

The example calculates the employee pre-tax 401(k) contribution as
`income * 401k_contribution_fraction`, initially 14% of gross pay.
HSA contributions use `hsa_contribution_fraction`, initially 5%. Health,
dental, vision, and life insurance use `health_fraction` (2%),
`dental_fraction` (0.2%), `vision_fraction` (0.1%), and
`life_insurance_fraction` (0.1%) of gross pay on every paycheck.
These are illustrative starting assumptions, not actual premiums.
As pay or the number of paychecks changes, the dollar amounts change too.
Override fractions as decimals, for example
`--set health_fraction:0.02,dental_fraction:0.002,vision_fraction:0.001`.
To estimate a fraction from a per-paycheck premium, divide that premium by
gross pay per paycheck. Amount properties such as
`payroll_pretax_deduction_insurance_health` remain
displayed in dollars; override the fraction rather than the calculated amount.

The illustrative employee 401(k) limit starts at $24,000 and rises by $1,000
each January; set `annual_401k_individual_limit` to change its starting value. Contributions
stop at the remaining calendar-year limit, including a partial contribution
in the paycheck on which it is reached, and resume in January. The employer contributes
50% of actual employee contributions. The simulation applies 401(k) growth
once after each month's contributions. A simulation starting midyear does not
replay or account for earlier contributions. Deductions and contributions may
be unaffordable at low incomes. If taxable pay or take-home pay is negative,
the example reports an error rather than projecting a shortfall; adjust the
assumptions for your situation.

The 401(k) earns a realistic 0.57% monthly return after contributions,
equivalent to approximately 7% annualized. This represents a conservative
long-term average for a diversified portfolio; actual returns vary by year and
asset allocation. `401k_contributions` tracks employee contributions, `employer_match` tracks
employer contributions, and `401k_gains` tracks investment gains or losses
since the simulation started. They are already included in the 401(k) balance;
do not add them to it again. The starting balance is $0; use `--set 401k:...`
to supply another starting balance. An initial balance is separate from the
tracked contributions and gains.
The `401k_monthly_return` property sets the rate for both the gain tracker and
the 401(k) balance; for example, `--set 401k_monthly_return:0.005` uses 0.5%
monthly (approximately 6.2% annualized) instead.

These figures are fictional, not current tax limits or market forecasts. The
flat income tax is not a tax-bracket calculation; Social Security has no wage
cap in this example, and additional Medicare tax is not modeled. Actual benefit
and tax treatment varies. The simulation does not automatically model taxes,
inflation, legal contribution limits, or investment risk; the payroll rules
above are explicit sample behaviors. Results are not financial advice.

All simulations accept `--output both|animation|summary` (default `both`),
`--size small|medium|large` (default `medium`), and `--max-duration` in seconds
(1 to 60, default 15). For example:

```text
simulate physics/projectile -s 100 -a 45 --max-duration 10
simulate physics/projectile -s 0 -h 12000 --output summary
```

Sizes limit animation width to 400, 700, or 960 pixels and shrink to fit the
terminal. Physics playback runs in real time until the configured maximum;
longer simulations are accelerated to fit. Sorting playback uses the same
maximum. Reported times remain physical times. Animations stop on their final
frame: click an animation or focus its Replay button and press Enter or Space to
replay it. Output remains in terminal history until `clear`. Settings are not
saved.

The shared `/bin/simulate` app reads `/etc/simulate.json` to find its default
simulation directory, `/usr/share/brandonos/simulations`. The definitions are
under its `physics/`, `computation/`, `audio/`, and `finance/` directories; their JSON sets
parameter descriptions, ranges, and defaults. Supply an absolute path, `~/`
path, or a path starting with `./` or `../` to open a definition outside the
configured directory. The `.json` extension is optional. Simulation types must be
supported by the app; files cannot execute arbitrary code.

The shared simulator command, path completion, and renderer live in
`apps/simulate/`. Simulation implementations live in its `simulations/physics/`,
`simulations/computation/`, `simulations/audio/`, and `simulations/finance/` directories. Supported types are
registered in `apps/simulate/registry.js`; the build uses this registry to include their
projects. Adding a simulation also requires a definition in `file-system/`
and an entry in the filesystem index; a JSON file alone cannot register a new
implementation.

## Architecture & Components

### Core Simulation System

The simulation framework in `apps/simulate/` provides extensible calculation and rendering infrastructure:

- **`core.js`**: Command-line parsing, parameter validation, and option handling. Processes `--file`, `--set`, numeric, choice, and text parameters; handles multiple `--file` arguments for profile composition.
- **`registry.js`**: Registers all available simulations with their parameters, descriptions, file extensions, and choices. Maps simulation types to implementations.
- **`command.js`**: Terminal command completion and help text generation for the CLI interface.

### Finance Simulations

The finance module in `apps/simulate/simulations/finance/` supports account projections, loan analysis, and profile-based lifetime planning:

**Core Calculations:**
- **`math.js`**: Low-level calculators for loans (`calculateLoan`), retirement (`calculateRetirement`), and financial formulas.
- **`loan.js`**: Fixed-rate amortization library with payment calculation, interest tracking, and schedule generation (used by mortgage-analysis.js).

**Profile System** (for detailed, event-driven simulations):
- **`profile.js`**: Parses CSV profile files, validates operations (set, fund, transfer, deduct, compound, increase, sample), and coordinates multi-file simulation. Exports `PROFILE_SAMPLE` and `PROFILE_HISTORICAL` for bundled examples.
- **`profile-formulas.js`**: Evaluates formula expressions (sums, percentages, arithmetic) and resolves dependencies between profile properties.
- **`account.js`**: Handles account projection files, samples, and cash-flow analysis. Provides `ACCOUNT_SAMPLES` and historical context.

**UI & Rendering:**
- **`profile-ui.js`**: Browser component for profile simulation display, file picker integration, tables, charts, and breakdown summaries.
- **`account-ui.js`**: Browser component for account projection display.
- **`ui.js`**: Shared utilities for rendering breakdowns and charts.

**Analysis Tools:**
- **`mortgage-analysis.js`**: Standalone Node.js tool that uses `loan.js` to generate detailed mortgage comparisons and scenario analysis.

### Physics & Computation Simulations

- **`simulations/physics/`**: Projectile motion calculations and animation.
- **`simulations/computation/`**: Sorting algorithm implementations (bubble, insertion, selection) with comparison and swap tracking.

### Audio Simulation

- **`simulations/audio/`**: Local audio file analysis (WAV/MP3) with frequency band decomposition and RMS level visualization.

### Profile File Format

Profile CSV files define financial scenarios with columns:
- `year, month`: Timeline (use `*` for recurring rules)
- `operation`: set, fund, transfer, deduct, compound, increase, sample, emit
- `operation_type`: monetary, percentage, annualized_pct
- `target`: Property name (e.g., `401k`, `salary`, `free_money`)
- `value, formula`: Amount or expression
- `condition, default`: Conditional execution and fallback values
- Additional columns for limits, weights, and distributions

Multiple profiles can be combined in one simulation for historical + projection analysis.

## Add content

The [filesystem index](file-system/index.json) maps virtual directories and
files to JSON data under `file-system/`. All published content is public. To
add a file:

1. Create a JSON file, such as `file-system/home/visitors/note.json`, containing a string
   `content` property: `{"content": "My note"}`.
2. Add `"note.txt": {"type": "file", "source": "home/visitors/note.json"}` to the
   `/home/visitors` directory's `entries` in the index.
3. Reload the page and run `cat ~/note.txt`.

The `source` path is relative to `file-system/`. To add a directory, add an
entry with `"type": "directory"` and an `entries` object. Virtual names may
contain letters, numbers, `.`, `_`, and `-`, except `.` and `..`. Source path
components use letters, numbers, `_`, and `-`, with `.json` on the filename.
Creating a JSON file alone does not make it visible in the terminal.
Use `"format": "json"` on an indexed file to display its JSON directly with
`cat`. Apps are explicitly registered in the terminal code; adding an arbitrary
app entry to the index will not execute it.

The former notebook page URLs have been replaced by terminal content.

## Test

Tests live in `tests/`. Run `npm test` from the repository root to check terminal
behavior, physics calculations, sorting behavior, playback, audio analysis,
and financial projections.

## Customize the style

The colors and font stacks are CSS variables at the top of `style.css`. Adjust
them to change the site's visual theme; the rest of the stylesheet controls the
shared layout and components.

## Google Tag Manager

The page loads the `GTM-5JTNXQGX` container. Configure and publish the
desired tags in Google Tag Manager; the container itself does not configure
analytics.

## Shared Copilot agent

The `site-maintainer` custom agent is in `.github/agents/`. In VS Code, select
it from the Copilot Chat agent dropdown when working on this repository.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/) for commit
messages: `type(scope): description`. The scope is optional. For example:

- `feat(notebook): add a new chapter`
- `fix: correct a navigation link`
- `docs: explain how to publish the site`
- `chore: update project configuration`

For breaking changes, add `!` after the type or scope, or include a
`BREAKING CHANGE:` footer. This convention is documented but not automatically
enforced.

## Publish on GitHub Pages

In **Settings → Pages**, select **GitHub Actions** as the source. Once selected,
pushes to `main` run the included workflow, which installs dependencies, tests
and builds the site, then publishes `dist/`. The workflow can also be run
manually from the Actions tab. Branch-based deployment will not build the site.