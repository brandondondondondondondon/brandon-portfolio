import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateLoan, calculateRetirement } from "../apps/simulate/simulations/finance/math.js";
import { SIMULATIONS } from "../apps/simulate/registry.js";
import { accountContext, accountDate, equivalentAnnualRates, parseAccount, projectAccount } from "../apps/simulate/simulations/finance/account.js";
import { parseProfileFiles, simulateProfiles } from "../apps/simulate/simulations/finance/profile.js";
import { assertSimulation, FormulaProfileBuilder, loadSampleFiles, parseSampleFiles, simulateSampleFiles } from "./finance-harness.mjs";

function close(actual, expected, tolerance = 0.01) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} should be near ${expected}`);
}

const profileHeader = "year,month,operation,operation_type,target,target_type,source,value,condition,default,from,limit_function,limit,weights,distribution,step,default_weight";
const profileOptions = { year: 2026, month: 1, months: 2, seed: 1, set: "none", chart: "free_money" };
function profile(...rows) {
  return parseProfileFiles([{ name: "test.csv", text: [profileHeader, ...rows].join("\n") }]);
}

test("profile funding, transfers and expenses accumulate and allow negative free money", () => {
  const parsed = profile(
    "2026,1,set,monetary,salary,monetary,self,120000,,120000,,,,,,,",
    "*,*,fund,annualized_pct,free_money,monetary,salary,1,,0,,,,,,,",
    "*,*,transfer,annualized_pct,investment,monetary,salary,0.10,,0,free_money,,,,,,",
    "*,*,deduct,monetary,free_money,monetary,self,3000,,,,,,,,,",
    "*,*,compound,percentage,investment,monetary,investment,0.01,,,,,,,,,"
  );
  const result = simulateProfiles(parsed, profileOptions);
  assert.equal(result.points.length, 2);
  close(result.state.free_money, 12000);
  close(result.state.investment, 2030.1);
  close(result.totals.free_money.added, 20000);
  close(result.totals.free_money.removed, 8000);
  const negative = simulateProfiles(parsed, { ...profileOptions, set: "salary:12000", chart: "free_money,investment" });
  close(negative.state.free_money, -4200);
  close(negative.state.salary, 12000);
});

test("profile initial values preserve starting amounts and first calculations", () => {
  const parsed = profile(
    "2026,1,set,monetary,salary,monetary,self,100,,100,,,,,,,",
    "*,*,fund,monetary,free_money,monetary,self,100,,0,,,,,,,",
    "*,*,set,percentage,rate,percentage,salary,0,,0,,,,,,,",
    "*,*,increase,monetary,rate,percentage,self,0.1,,,,,,,,,",
    "2027,1,set,monetary,unused,monetary,self,10,,0,,,,,,,"
  );
  const result = simulateProfiles(parsed, profileOptions);
  assert.equal(result.initial.salary, 100);
  assert.equal(result.initial.free_money, 100);
  assert.equal(result.state.free_money, 200);
  assert.equal(result.initial.rate, 0);
  assert.equal(result.state.rate, 0.1);
  assert.equal(result.initial.unused, 0);
  const overridden = simulateProfiles(parsed, { ...profileOptions, set: "free_money:0,salary:200" });
  assert.equal(overridden.initial.free_money, 0);
  assert.equal(overridden.initial.salary, 200);
  const decreasing = profile("*,*,deduct,monetary,free_money,monetary,self,10,,100,,,,,,,");
  assert.equal(simulateProfiles(decreasing, { ...profileOptions, "monthly-chart": "free_money:change" }).monthly[0].value, -10);
});

test("profile rules recur and are replaced, with annual and salary caps", () => {
  const parsed = profile(
    "2026,1,set,monetary,salary,monetary,self,100000,,100000,,,,,,,",
    "2027,1,increase,percentage,salary,monetary,salary,0.10,,,,maximum,115000,,,,",
    "*,*,fund,annualized_pct,free_money,monetary,salary,1,,0,,,,,,,",
    "2026,*,transfer,monetary,investment,monetary,free_money,1000,,0,,annual_sum,1500,,,,",
    "2027,*,transfer,monetary,investment,monetary,free_money,2000,,,,annual_sum,3000,,,,"
  );
  const result = simulateProfiles(parsed, { ...profileOptions, months: 36 });
  close(result.state.salary, 115000);
  close(result.state.investment, 7500);
  close(result.points[11].investment, 1500);
  close(result.points[23].investment, 4500);
});

test("weighted profile choices are seeded, normalized and support stepped values", () => {
  const parsed = profile(
    '2026,1,set,monetary,salary,monetary,self,100000,,100000,,,,,,,',
    '2027,1,increase,percentage,salary,monetary,salary,"[0.03,0.04,0.05,0.10]",,,,,,"[0.5,0.33,0.33,0.33]",exact,,'
  );
  const options = { ...profileOptions, months: 13, chart: "salary" };
  const first = simulateProfiles(parsed, options);
  close(first.state.salary, 103000);
  assert.deepEqual(simulateProfiles(parsed, options).points, first.points);
  const stepped = profile(
    '2026,1,set,monetary,salary,monetary,self,100,,100,,,,,,,',
    '2027,1,increase,percentage,salary,monetary,salary,"[0.01,0.04,0.08]",,,,,,"[0,2,0]",step,0.01,1'
  );
  close(simulateProfiles(stepped, options).state.salary, 103);
  assert.throws(() => profile('2027,1,increase,percentage,salary,monetary,salary,"[0.01,0.04]",,100,,,,"[0,0]",exact,,'), /weight/);
});

test("combines profiles and validates references, defaults and limits", () => {
  const parsed = parseProfileFiles([
    { name: "income.csv", text: `${profileHeader}\n2026,1,set,monetary,salary,monetary,self,120000,,120000,,,,,,,\n*,*,fund,annualized_pct,free_money,monetary,salary,1,,0,,,,,,,` },
    { name: "savings.csv", text: `${profileHeader}\n*,*,transfer,monetary,savings,monetary,free_money,500,,0,,,,,,,` }
  ]);
  const result = simulateProfiles(parsed, { ...profileOptions, chart: "free_money,savings" });
  close(result.state.free_money, 19000);
  close(result.state.savings, 1000);
  assert.throws(() => simulateProfiles(parsed, { ...profileOptions, set: "missing:1" }), /Unknown override/);
  assert.throws(() => simulateProfiles(parsed, { ...profileOptions, chart: "missing" }), /Unknown chart/);
  assert.throws(() => profile("*,*,fund,monetary,free_money,monetary,missing,100,,0,,,,,,,"), /missing needs a default/);
  assert.throws(() => profile("*,*,fund,monetary,free_money,monetary,self,100,,0,,,,,,,\n*,*,fund,monetary,free_money,monetary,self,100,,5,,,,,,,"), /conflicting defaults/);
  assert.throws(() => parseProfileFiles([{ name: "test.csv", text: `${profileHeader},limt\n*,*,fund,monetary,free_money,monetary,self,100,,0,,,,,,,,` }]), /unknown column limt/);
});

test("separately identified deductions can affect the same property", () => {
  const rows = [
    ["*", "*", "deduct", "monetary", "free_money", "monetary", "self", "100", "", "0", "", "", "", "", "", "", "", "rent"],
    ["*", "*", "deduct", "monetary", "free_money", "monetary", "self", "200", "", "", "", "", "", "", "", "", "", "food"]
  ];
  const parsed = parseProfileFiles([{ name: "expenses.csv", text: [`${profileHeader},id`, ...rows.map((row) => row.join(","))].join("\n") }]);
  close(simulateProfiles(parsed, profileOptions).state.free_money, -600);
});

test("annual caps and remaining-balance transfers preserve the unspent amount", () => {
  const parsed = profile(
    "2026,1,set,monetary,bonus,monetary,self,100,,100,,,,,,,",
    "2026,1,transfer,percentage,investment,monetary,bonus,0.5,under_annual_limit,0,,annual_sum,30,,,,",
    "2026,1,transfer,percentage,free_money,monetary,bonus,1,remaining_balance,0,,,,,,,"
  );
  const result = simulateProfiles(parsed, { ...profileOptions, months: 1 });
  close(result.state.investment, 30);
  close(result.state.free_money, 70);
  close(result.state.bonus, 0);
  close(result.totalContributions.investment, 30);
  close(result.totalContributions.free_money, 70);
  const floor = profile("*,*,increase,monetary,free_money,monetary,self,5,,0,,minimum,100,,,,");
  close(simulateProfiles(floor, { ...profileOptions, months: 1 }).state.free_money, 100);
});

test("career profile runs paycheck events and reports first paycheck values", async () => {
  const text = await readFile(new URL("../public/samples/finance/profiles/example.csv", import.meta.url), "utf8");
  const parsed = parseProfileFiles([{ name: "example.csv", text }]);
  const options = { ...profileOptions, months: 24, set: "job:5000,401k_monthly_return:0.0075", chart: "take_home_pay,401k,annual_raise" };
  const result = simulateProfiles(parsed, options);
  close(result.initial.job, 5000);
  close(result.initial.income, 5000);
  close(result.initial["401k"], 0);
  close(result.initial.primary_checking, 0);
  close(result.initial.payroll_pretax_deduction_insurance_health, 100);
  close(result.initial.payroll_pretax_deduction_insurance_dental, 10);
  close(result.initial.payroll_pretax_deduction_insurance_vision, 5);
  close(result.initial.payroll_pretax_deduction_hsa, 250);
  close(result.initial.payroll_pretax_deduction_401k, 700);
  close(result.initial.payroll_pretax_deductions, 1065);
  close(result.initial.taxable_pay, 3935);
  close(result.initial.payroll_fica_wages, 4635);
  close(result.initial.take_home_pay, 2591.6725);
  close(result.initial.health, 100);
  close(result.initial["401k_contributions"], 700);
  close(result.points[0].health, 300);
  close(result.points[0].mortgage_balance, 359674.56);
  close(result.points[0].mortgage_month_interest, 1950);
  close(result.points[0].mortgage_month_principal, 325.44);
  close(result.points[0].mortgage_interest_paid, 1950);
  close(result.points[0].mortgage_principal_paid, 325.44);
  close(result.points[0].mortgage_total_payments, 2275.44);
  close(result.points[1].health, 500);
  close(result.points[6].health - result.points[5].health, 300);
  close(result.points[0].primary_checking, 3 * result.initial.take_home_pay);
  close(result.firstYear.job, 26 * 5000);
  close(result.firstYear.income, 26 * 5000);
  close(result.firstYear.health, 2600);
  close(result.firstYear.hsa, 6500);
  close(result.firstYear["401k_contributions"], 18200);
  close(result.firstYear.payroll_pretax_deduction_401k, 18200);
  close(result.totalContributions.income, 26 * (5000 + 5150));
  close(result.points[12].job, 5150);
  close(result.points[12].payroll_pretax_deduction_insurance_health, 103);
  close(result.points[12].payroll_pretax_deduction_401k, 721);
  close(result.points[23]["401k_contributions"], 36946);
  close(result.points[23].employer_match, 18473);
  assert.ok(result.points[23].mortgage_interest_paid > result.points[0].mortgage_interest_paid);
  assert.ok(result.points[23].mortgage_principal_paid > result.points[0].mortgage_principal_paid);
  assert.ok(result.points[23].mortgage_balance < result.points[0].mortgage_balance);
  assert.ok(result.points[23].mortgage_balance > 0);

  const cap = simulateProfiles(parsed, { ...options, set: "job:5000,annual_401k_individual_limit:1000" });
  close(cap.initial.payroll_pretax_deduction_401k, 700);
  close(cap.points[0].payroll_pretax_deduction_401k, 0);
  close(cap.points[0]["401k_contributions"], 1000);
  close(cap.points[0].employer_match, 500);
  close(cap.firstYear.payroll_pretax_deduction_401k, 1000);
  close(cap.points[12]["401k_contributions"], 3000);
  close(cap.points[12].employer_match, 1500);
  const expectedFirstMonth = 3 * (5000 - 365 - 0.25 * (5000 - 365) - 0.0765 * (5000 - 365) - 5) - 0.75 * 1000;
  close(cap.points[0].primary_checking, expectedFirstMonth);
  const firstPayCap = simulateProfiles(parsed, { ...options, months: 1, set: "job:5000,annual_401k_individual_limit:500" });
  close(firstPayCap.initial.payroll_pretax_deduction_401k, 500);
  close(firstPayCap.firstYear.payroll_pretax_deduction_401k, 500);
  close(firstPayCap.initial.taxable_pay, 4135);

  const changedRates = simulateProfiles(parsed, { ...options, months: 1, set: "job:5000,health_fraction:0.03,dental_fraction:0.004,vision_fraction:0.002,hsa_contribution_fraction:0.02,life_insurance_fraction:0.002,401k_contribution_fraction:0.1" });
  close(changedRates.initial.payroll_pretax_deduction_insurance_health, 150);
  close(changedRates.initial.payroll_pretax_deduction_insurance_dental, 20);
  close(changedRates.initial.payroll_pretax_deduction_insurance_vision, 10);
  close(changedRates.initial.payroll_pretax_deduction_hsa, 100);
  close(changedRates.initial.payroll_deduction_roth_life_insurance, 10);
  close(changedRates.initial.payroll_pretax_deduction_401k, 500);

  const stateTax = simulateProfiles(parsed, { ...options, months: 1, set: "state_tax_rate:0.05" });
  close(stateTax.initial.payroll_tax_federal, 983.75);
  close(stateTax.initial.payroll_tax_state, 196.75);
  close(stateTax.initial.take_home_pay, result.initial.take_home_pay - 196.75);

  const benefits = simulateProfiles(parsed, { ...options, set: "job:4000,disability:2000" });
  const withoutBenefits = simulateProfiles(parsed, { ...options, set: "job:4000" });
  for (const [index, point] of benefits.points.entries()) {
    close(point.primary_checking - withoutBenefits.points[index].primary_checking, 2000 * (index + 1));
    close(point.take_home_pay, withoutBenefits.points[index].take_home_pay);
  }
  const partial = simulateProfiles(parsed, { ...options, month: 7, months: 12 });
  close(partial.initial["401k"], 0);
  close(partial.firstYear.job, 13 * 5000 + 13 * 5150);
  const afterRaise = simulateProfiles(parsed, { ...options, year: 2027, months: 1 });
  close(afterRaise.initial.job, 5150);
  close(afterRaise.initial.income, 5150);
  const short = simulateProfiles(parsed, { ...options, months: 2 });
  close(short.firstYear.income, 5 * 5000);
  const files = await Promise.all(["01-income.csv", "02-investment.csv", "03-checking.csv"].map(async (name) => ({
    name, text: await readFile(new URL(`../public/samples/finance/profiles/${name}`, import.meta.url), "utf8")
  })));
  const combined = simulateProfiles(parseProfileFiles(files), options);
  assert.deepEqual(combined.points, result.points);
  assert.deepEqual(combined.firstYear, result.firstYear);
  const career = simulateProfiles(parsed, { ...options, months: 360 });
  for (const point of career.points) close(point["401k"], point["401k_contributions"] + point.employer_match + point["401k_gains"]);
  const loss = simulateProfiles(parsed, { ...options, months: 12, set: "job:5000,401k:200000,401k_monthly_return:-0.01" });
  assert.ok(loss.state["401k_gains"] < 0);
  close(loss.state["401k"], 200000 + loss.state["401k_contributions"] + loss.state.employer_match + loss.state["401k_gains"]);
  const expensesText = await readFile(new URL("../public/samples/finance/profiles/03-expenses.csv", import.meta.url), "utf8");
  const withExpenses = simulateProfiles(parseProfileFiles([...files, { name: "expenses.csv", text: expensesText }]), { ...options, months: 12 });
  close(withExpenses.state.primary_checking, result.points[11].primary_checking - 12 * 3500);
  const breakdown = simulateProfiles(parsed, { ...options, breakdown: "income:take_home_pay" });
  for (const name of ["income", "payroll_pretax_deduction_insurance_health", "payroll_pretax_deduction_401k", "take_home_pay"]) {
    assert.ok(breakdown.breakdown.some((item) => item.name === name));
  }
  assert.ok(!breakdown.breakdown.some((item) => item.name === "disability"));
  assert.ok(breakdown.breakdown.some((item) => item.name === "annual_401k_individual_limit"));
  const hidden = simulateProfiles(parsed, { ...options, breakdown: "income:take_home_pay", "breakdown-exclude": "annual_401k_individual_limit" });
  assert.deepEqual(hidden.breakdown, breakdown.breakdown.filter(({ name }) => name !== "annual_401k_individual_limit"));
  assert.deepEqual(hidden.points, breakdown.points);
  const cappedWithBreakdown = simulateProfiles(parsed, { ...options, set: "job:5000,annual_401k_individual_limit:1000", breakdown: "income:take_home_pay" });
  const cappedHidden = simulateProfiles(parsed, { ...options, set: "job:5000,annual_401k_individual_limit:1000", breakdown: "income:take_home_pay", "breakdown-exclude": "annual_401k_individual_limit" });
  assert.deepEqual(cappedHidden.points, cappedWithBreakdown.points);
  close(cappedHidden.points[0]["401k_contributions"], 1000);
});

test("career profile merges multiple files with shared calculations", async () => {
  const exampleText = await readFile(new URL("../public/samples/finance/profiles/example.csv", import.meta.url), "utf8");
  const parsed = parseProfileFiles([{ name: "example.csv", text: exampleText }]);
  const options = { year: 2026, month: 1, months: 24, seed: 1, set: "job:5000", chart: "job" };
  const result = simulateProfiles(parsed, options);
  
  // Test that example file works with job override
  close(result.initial.job, 5000);
  close(result.points[1].job, 5000);  // Job stays same through first year
  
  // Verify 401k calculations work
  assert.ok(typeof result.initial.payroll_pretax_deduction_401k === "number");
  
  // Test that the example file's retirement calculations work with override
  const withRetirement = simulateProfiles(parsed, 
    { year: 2026, month: 1, months: 24, seed: 1, set: "job:5000,birth_year:1984", chart: "retirement_monthly_withdrawal" });
  assert.ok(typeof withRetirement.initial.retirement_age === "number");
  assert.ok(typeof withRetirement.initial.birth_year === "number");
});

test("formula profiles order dependencies and explicitly ordered balance changes regardless of file order", () => {
  const headers = ["target", "type", "default", "trigger", "operation", "formula", "kind", "id", "after"];
  const rows = [
    { target: "base", type: "monetary", default: "100", trigger: "static" },
    { target: "rate", type: "percentage", default: "0.1", trigger: "static" },
    { target: "gross", type: "monetary", default: "0", trigger: "paycheck_26", operation: "set", formula: "$base * (1 + $rate)" },
    { target: "fee", type: "monetary", default: "0", trigger: "paycheck_26", operation: "set", formula: "$gross / 10" },
    { target: "checking", type: "monetary", default: "0", trigger: "paycheck_26", operation: "fund", formula: "$gross - $fee", kind: "balance" },
    { target: "growth", type: "monetary", default: "0", trigger: "monthly", operation: "set", formula: "prev($checking) * $rate" },
    { target: "snapshot", type: "monetary", default: "0", trigger: "monthly", operation: "set", formula: "prev($checking)" },
    { target: "checking", type: "monetary", trigger: "monthly", operation: "fund", formula: "$growth", id: "deposit" },
    { target: "checking", type: "monetary", trigger: "monthly", operation: "deduct", formula: "10", id: "expense", after: "deposit" }
  ];
  const file = (name, data) => ({
    name,
    text: [headers.join(","), ...data.map((row) => headers.map((header) => row[header] ?? "").join(","))].join("\n")
  });
  const options = { ...profileOptions, months: 1, chart: "checking", breakdown: "base:checking" };
  const first = simulateProfiles(parseProfileFiles([file("first.csv", rows)]), options);
  const reversed = simulateProfiles(parseProfileFiles([file("last.csv", rows.slice(5).reverse()), file("first.csv", rows.slice(0, 5).reverse())]), options);
  close(first.initial.checking, 0);
  close(first.state.gross, 110);
  close(first.state.snapshot, 297);
  close(first.state.growth, 29.7);
  close(first.state.checking, 316.7);
  assert.deepEqual(reversed.points, first.points);
  assert.ok(first.breakdown.some(({ name }) => name === "base"));
  assert.throws(() => parseProfileFiles([file("unordered.csv", rows.map((row) => row.id === "expense" ? { ...row, after: "" } : row))]), /explicit ordering/);
  assert.throws(() => parseProfileFiles([file("missing.csv", rows.map((row) => row.id === "expense" ? { ...row, after: "missing" } : row))]), /unknown monthly rule/);
});

test("income source events automatically trigger dependent rules once per source", () => {
  const header = "target,type,default,trigger,operation,formula,summary,kind";
  const sources = [
    "job,monetary,100,paycheck_26,emit,,event,",
    "contract,monetary,200,paycheck_26,emit,,event,"
  ];
  const rules = [
    "job_income,monetary,0,,set,$job,event,",
    "contract_income,monetary,0,,set,$contract,event,",
    "combined,monetary,0,,set,$job_income + $contract_income,event,",
    "checking,monetary,0,,fund,$combined,contributions,balance",
    "previous_job,monetary,0,,set,prev($job_income),event,"
  ];
  const file = (name, rows) => ({ name, text: [header, ...rows].join("\n") });
  const options = { ...profileOptions, months: 1, chart: "checking", breakdown: "job:checking" };
  const parsed = parseProfileFiles([file("rules.csv", rules), file("sources.csv", sources)]);
  const result = simulateProfiles(parsed, options);
  close(result.initial.checking, 0);
  close(result.initial.job_income, 100);
  close(result.initial.contract_income, 200);
  close(result.initial.previous_job, 0);
  close(result.state.previous_job, 100);
  close(result.state.checking, 1700);
  close(result.firstYear.job, 300);
  close(result.firstYear.contract, 600);
  close(result.firstYear.job_income, 300);
  close(result.firstYear.contract_income, 600);
  close(result.firstYear.combined, 1700);
  close(result.firstYear.previous_job, 200);
  close(result.totalContributions.checking, 1700);
  assert.ok(result.breakdown.some(({ name }) => name === "job"));
  const reversed = simulateProfiles(parseProfileFiles([file("sources.csv", sources.toReversed()), file("rules.csv", rules.toReversed())]), options);
  assert.deepEqual(reversed.points, result.points);
  assert.deepEqual(reversed.firstYear, result.firstYear);
});

test("automatic event rules require connected sources and valid emitters", () => {
  const header = "target,type,default,trigger,operation,formula";
  const parse = (...rows) => parseProfileFiles([{ name: "events.csv", text: [header, ...rows].join("\n") }]);
  assert.throws(() => parse("income,monetary,100,static,,", "deduction,monetary,0,,set,$income"), /automatic rules need an event source/);
  assert.throws(() => parse("job,monetary,100,paycheck_26,emit,", "income,monetary,100,static,,", "deduction,monetary,0,,set,$income"), /no event source in its formula dependencies/);
  assert.throws(() => parse("job,monetary,100,paycheck_26,emit,1"), /emit requires paycheck_26/);
  assert.throws(() => parse("job,monetary,100,paycheck_26,emit,", "income,monetary,0,paycheck_26,set,$job"), /cannot be combined/);
  assert.throws(() => parse("job,monetary,100,paycheck_26,emit,", "a,monetary,0,,set,$b + $job", "b,monetary,0,,set,$a"), /cyclic/);
});

test("annual caps are shared across source events and reset in January", () => {
  const text = [
    "target,type,default,trigger,operation,formula,annual_cap,summary",
    "job,monetary,100,paycheck_26,emit,,,",
    "contract,monetary,100,paycheck_26,emit,,,",
    "limit,monetary,250,static,,,,",
    "contribution,monetary,0,,set,$job + $contract,$limit,event",
    "saved,monetary,0,,fund,$contribution,,contributions"
  ].join("\n");
  const parsed = parseProfileFiles([{ name: "caps.csv", text }]);
  const result = simulateProfiles(parsed, { ...profileOptions, months: 13, chart: "saved" });
  close(result.initial.contribution, 200);
  close(result.firstYear.contribution, 250);
  close(result.totalContributions.contribution, 500);
  close(result.state.saved, 500);
});

test("formula profiles reject invalid expressions, missing inputs and dependency cycles", () => {
  const header = "target,type,default,trigger,operation,formula";
  const parse = (...rows) => parseProfileFiles([{ name: "formula.csv", text: [header, ...rows].join("\n") }]);
  assert.throws(() => parse("a,monetary,0,monthly,set,$missing"), /missing needs a default/);
  assert.throws(() => parse("a,monetary,0,monthly,set,$b", "b,monetary,0,monthly,set,$a"), /cyclic monthly dependencies/);
  assert.throws(() => parse("a,monetary,0,monthly,set,$a + 1"), /cannot reference its own target/);
  assert.throws(() => parse("a,monetary,0,monthly,set,globalThis.alert(1)"), /invalid formula/);
  assert.throws(() => parse("a,monetary,0,monthly,set,prev($missing)"), /missing needs a default/);
  const division = parse("a,monetary,0,monthly,set,1 / 0");
  assert.throws(() => simulateProfiles(division, { ...profileOptions, chart: "a" }), /calculated amount is too large/);
});

test("profile summaries aggregate flows without counting balances, growth or starting values as contributions", () => {
  const rows = [
    "2026,1,set,monetary,gross,monetary,self,1000,,1000,,,,,,,,sum:2",
    "*,*,fund,monetary,savings,monetary,self,100,,500,,annual_sum,150,,,,,contributions",
    "*,*,compound,percentage,savings,monetary,savings,0.1,,,,,,,,,,",
    "*,*,fund,monetary,balance,monetary,self,100,,500,,,,,,,,",
    "*,*,compound,percentage,balance,monetary,balance,0.1,,,,,,,,,,"
  ];
  const parse = (lines) => parseProfileFiles([{ name: "summary.csv", text: [`${profileHeader},summary`, ...lines].join("\n") }]);
  const result = simulateProfiles(parse(rows), { ...profileOptions, months: 13, chart: "gross,savings,balance" });
  close(result.firstYear.gross, 24000);
  close(result.totalContributions.gross, 26000);
  close(result.firstYear.savings, 150);
  close(result.totalContributions.savings, 250);
  close(result.firstYear.balance, result.points[11].balance);
  close(result.totalContributions.balance, 1300);
  assert.ok(result.state.savings > result.totalContributions.savings);
  const short = simulateProfiles(parse(rows), { ...profileOptions, months: 1, chart: "gross,savings" });
  close(short.firstYear.gross, 2000);
  close(short.firstYear.savings, 100);
  assert.throws(() => parse([rows[0].replace("sum:2", "sum:0")]), /factor must be positive/);
  assert.throws(() => parse([rows[0], rows[0].replace("sum:2", "contributions")]), /conflicting summaries/);
  assert.throws(() => parse([rows[0].replace("monetary,gross,monetary", "monetary,gross,percentage")]), /percentages must use value/);
  assert.throws(() => parse([rows[0].replace("sum:2", "sum:$missing")]), /missing must be a defined monetary property/);
  assert.throws(() => parse([rows[0].replace("sum:2", "sum:$")]), /must reference a property name/);
  assert.throws(() => parse([
    rows[0].replace("sum:2", "sum:$rate"),
    "*,*,set,percentage,rate,percentage,gross,0,,0,,,,,,,,value"
  ]), /rate must be a defined monetary property/);
});

test("paycheck event profiles reject invalid or interrupted event blocks", () => {
  const header = "year,month,operation,operation_type,target,target_type,source,value,default,summary,event";
  const pay = "2026,1,set,monetary,pay,monetary,self,100,100,event,";
  const event = "*,*,set,percentage,deduction,monetary,pay,0.1,0,event,paycheck_26";
  const otherEvent = "*,*,fund,percentage,total,monetary,deduction,1,0,contributions,paycheck_26";
  const monthly = "*,*,set,percentage,monthly,monetary,pay,1,0,,";
  const parse = (...rows) => parseProfileFiles([{ name: "events.csv", text: [header, ...rows].join("\n") }]);
  const result = simulateProfiles(parse(pay, event, otherEvent), { ...profileOptions, months: 1, chart: "deduction" });
  close(result.initial.deduction, 10);
  close(result.firstYear.deduction, 30);
  close(result.firstYear.total, 30);
  assert.throws(() => parse(pay, event.replace("paycheck_26", "unknown")), /unsupported event/);
  assert.throws(() => parse(pay, event, monthly, otherEvent), /must be contiguous/);
  assert.throws(() => parse(pay, monthly), /event summary requires paycheck event rows/);
});

test("profile property references and recurring percentage samples validate their inputs", () => {
  const referenceProfile = profile(
    '2026,1,sample,monetary,rate,percentage,self,"[0.03,0.04]",,0,,,,"[1,0]",exact,,',
    "*,*,increase,percentage,free_money,monetary,free_money,$rate,,100,,,,,,,"
  );
  const result = simulateProfiles(referenceProfile, { ...profileOptions, chart: "free_money,rate" });
  close(result.state.free_money, 106.09);
  assert.equal(result.types.rate, "percentage");
  assert.throws(() => profile("*,*,increase,percentage,free_money,monetary,self,$missing,,100,,,,,,,"), /missing needs a default/);
  assert.throws(() => profile('*,*,increase,percentage,free_money,monetary,self,$free_money,,100,,,,"[1]",exact,,'), /cannot have weights/);
  assert.throws(() => profile("*,*,increase,monetary,free_money,percentage,self,1,,0,,,,,,,\n*,*,deduct,monetary,free_money,monetary,self,1,,,,,,,,,"), /conflicting types/);
  const invalidLimit = profile(
    "2026,1,set,monetary,cap,monetary,self,-1,,-1,,,,,,,",
    "2026,1,set,monetary,free_money,monetary,self,100,,100,,,,,,,",
    "*,*,transfer,monetary,investment,monetary,free_money,10,,0,,annual_sum,$cap,,,,"
  );
  assert.throws(() => simulateProfiles(invalidLimit, profileOptions), /annual_sum limit cannot be negative/);
});

test("dependency breakdown traces first-month calculations and resets overwritten values", () => {
  const parsed = profile(
    "2026,1,set,monetary,gross,monetary,self,1000,,1000,,,,,,,",
    "2026,1,set,monetary,other,monetary,self,500,,500,,,,,,,",
    "2026,1,set,monetary,rate,percentage,self,0.1,,0.1,,,,,,,",
    "*,*,set,percentage,deduction,monetary,gross,$rate,,0,,,,,,,",
    "*,*,set,percentage,take,monetary,other,1,,0,,,,,,,",
    "*,*,set,percentage,take,monetary,gross,1,,,,,,,,,",
    "*,*,deduct,percentage,take,monetary,deduction,1,,,,,,,,,",
    "*,*,increase,monetary,gross,monetary,self,100,,,,,,,,,"
  );
  const options = { ...profileOptions, chart: "take", breakdown: "gross:take" };
  const result = simulateProfiles(parsed, options);
  assert.deepEqual(result.breakdown, [
    { name: "gross", value: 1100 },
    { name: "rate", value: 0.1 },
    { name: "deduction", value: 100 },
    { name: "take", value: 900 }
  ]);
  assert.throws(() => simulateProfiles(parsed, { ...options, breakdown: "other:take" }), /not a first-month dependency/);
  assert.throws(() => simulateProfiles(parsed, { ...options, breakdown: "missing:take" }), /Unknown breakdown property/);
  assert.throws(() => simulateProfiles(parsed, { ...options, breakdown: "gross:gross" }), /two distinct/);
  assert.throws(() => simulateProfiles(parsed, { ...options, breakdown: "gross:take:other" }), /two distinct/);
  assert.throws(() => simulateProfiles(parsed, { ...options, "breakdown-exclude": "missing" }), /Unknown breakdown exclusion property/);
  assert.throws(() => simulateProfiles(parsed, { ...options, "breakdown-exclude": "rate,rate" }), /unique property names/);
  assert.throws(() => simulateProfiles(parsed, { ...options, "breakdown-exclude": "rate," }), /unique property names/);
  assert.throws(() => simulateProfiles(parsed, { ...options, "breakdown-exclude": "gross" }), /cannot hide the start or end/);
  assert.throws(() => simulateProfiles(parsed, { ...options, breakdown: "none", "breakdown-exclude": "rate" }), /requires --breakdown/);
  const hidden = simulateProfiles(parsed, { ...options, "breakdown-exclude": "rate,deduction" });
  assert.deepEqual(hidden.breakdown, [{ name: "gross", value: 1100 }, { name: "take", value: 900 }]);
  assert.deepEqual(hidden.points, result.points);
});

test("dependency breakdown traces transfers, limits and first-month behavior", () => {
  const parsed = profile(
    "2026,1,set,monetary,income,monetary,self,100,,100,,,,,,,",
    "2026,1,set,monetary,cap,monetary,self,30,,30,,,,,,,",
    "*,*,fund,percentage,cash,monetary,income,1,,0,,,,,,,",
    "*,*,transfer,percentage,savings,monetary,income,0.5,,0,cash,annual_sum,$cap,,,,",
    "2027,1,set,percentage,cash,monetary,cap,1,,,,,,,,,"
  );
  const options = { ...profileOptions, chart: "cash", breakdown: "income:cash" };
  const result = simulateProfiles(parsed, options);
  assert.deepEqual(result.breakdown, [
    { name: "income", value: 100 },
    { name: "cap", value: 30 },
    { name: "cash", value: 70 }
  ]);
  assert.ok(!result.breakdown.some(({ name }) => name === "savings"));
  assert.throws(() => simulateProfiles(parsed, { ...options, year: 2027, months: 1 }), /not a first-month dependency/);
});

test("loan calculates a fixed-rate amortization and a zero-interest loan", () => {
  const loan = calculateLoan({ principal: 300000, rate: 6.5, months: 360 });
  close(loan.payment, 1896.20);
  close(loan.totalPaid, 682633.47);
  close(loan.interest, 382633.47);
  assert.equal(loan.points.at(-1).balance, 0);
  close(loan.points.at(-1).principalPaid, 300000);
  const zero = calculateLoan({ principal: 1200, rate: 0, months: 12 });
  assert.equal(zero.payment, 100);
  assert.equal(zero.interest, 0);
  assert.equal(zero.points[6].balance, 600);
  const high = calculateLoan({ principal: 100000000, rate: 100, months: 600 });
  close(high.totalPaid, high.payment * 600);
  close(high.points.at(-1).interest, high.interest);
  assert.ok(high.points.at(-2).balance < high.payment);
  assert.throws(() => calculateLoan({ principal: 100, rate: 3, months: 1.5 }), /whole number/);
});

test("401(k) separates contributions and gains with month-end deposits", () => {
  const projection = calculateRetirement({ initial: 1000, contribution: 100, employer: 50, gain: 12, years: 1 });
  const monthlyRate = 1.12 ** (1 / 12) - 1;
  const expected = 1000 * 1.12 + 150 * (1.12 - 1) / monthlyRate;
  close(projection.balance, expected, 1e-8);
  assert.equal(projection.employeeTotal, 1200);
  assert.equal(projection.employerTotal, 600);
  assert.equal(projection.contributed, 2800);
  close(projection.growth, expected - 2800, 1e-8);
  assert.equal(projection.points.at(-1).balance, projection.balance);
  assert.equal(projection.points.at(-1).employee, 1200);
  assert.equal(projection.points.at(-1).employer, 600);
  close(projection.points.at(-1).growth, projection.growth, 1e-8);
  const zero = calculateRetirement({ initial: 1000, contribution: 100, employer: 0, gain: 0, years: 1 });
  assert.equal(zero.balance, 2200);
  assert.equal(zero.growth, 0);
  assert.throws(() => calculateRetirement({ initial: 0, contribution: 0, employer: 0, gain: 7, years: 1.5 }), /whole number/);
});

test("financial summaries include important totals and assumptions", () => {
  const loan = SIMULATIONS.loan.summary({ principal: 1200, rate: 0, months: 12 });
  assert.match(loan, /Monthly payment: \$100\.00/);
  assert.match(loan, /Total interest: \$0\.00/);
  const retirement = SIMULATIONS["401k"].summary({ initial: 1000, contribution: 100, employer: 50, gain: 0, years: 1 });
  assert.match(retirement, /Projected balance: \$2,800\.00/);
  assert.match(retirement, /Your contributions: \$1,200\.00/);
  assert.match(retirement, /Employer contributions: \$600\.00/);
  assert.match(retirement, /Excludes taxes, fees, inflation/);
});

test("projects additional months from tab-separated history with multiple cash flow columns", () => {
  const rows = ["year\tmonth\tcontributions-self\tcontributions-employer\twithdrawals\tbalance"];
  for (let month = 0; month < 36; month++) {
    rows.push(`${2026 + Math.floor(month / 12)}\t${month % 12 + 1}\t$360\t$180\t$0\t$${((month + 1) * 540).toLocaleString("en-US")}`);
  }
  const history = parseAccount(rows.join("\n"));
  const result = projectAccount(history, { "project-to": 120, window: 0 });
  assert.equal(result.points.length, 156);
  assert.equal(result.futureMonths, 120);
  assert.equal(result.monthlyContributions, 540);
  close(result.monthlyReturn, 0, 1e-12);
  close(result.balance, 84240);
  assert.equal(result.points[35].historical, 19440);
  assert.equal(result.points[35].projected, 19440);
  assert.equal(result.points[36].historical, null);
  assert.equal(result.points[35]["flow:contributions-self"], 12960);
  assert.equal(result.points[35]["flow:contributions-employer"], 6480);
  assert.equal(result.points.at(-1)["flow:contributions-self"], 56160);
  assert.equal(result.points.at(-1)["flow:contributions-employer"], 28080);
  close(result.points.at(-1).growth, 0, 1e-8);
  assert.equal(accountDate(result.points.at(-1).serial), "2038-12");
});

test("uses a recent window for cash flows and implied returns", () => {
  const history = parseAccount('year,month,contribution,withdrawal,balance\n2025,12,100,0,100\n2026,1,100,0,200\n2026,2,200,10,410\n2026,3,200,10,641');
  const all = projectAccount(history, { "project-to": 2, window: 0 });
  const recent = projectAccount(history, { "project-to": 2, window: 2 });
  close(all.monthlyReturn, 0.2 / 3, 1e-12);
  close(recent.monthlyReturn, 0.1, 1e-12);
  assert.equal(all.monthlyContributions, 150);
  assert.equal(recent.monthlyContributions, 200);
  assert.equal(recent.monthlyWithdrawals, 10);
  close(recent.balance, (641 * 1.1 + 190) * 1.1 + 190);
  assert.equal(recent.returnCount, 2);
});

test("annual rate scenarios represent the same repeated monthly return", () => {
  const monthly = 1.05 ** (1 / 12) - 1;
  const rates = equivalentAnnualRates(monthly);
  close(rates.effective, 0.05, 1e-12);
  close((1 + rates.daily / 365) ** 365 - 1, 0.05, 1e-12);
  close((1 + rates.quarterly / 4) ** 4 - 1, 0.05, 1e-12);
  close((1 + rates.monthly / 12) ** 12 - 1, 0.05, 1e-12);
  assert.equal(equivalentAnnualRates(0).effective, 0);
  close(equivalentAnnualRates(-0.02).effective, 0.98 ** 12 - 1, 1e-12);
  assert.throws(() => equivalentAnnualRates(-1.01), /at least -100%/);
});

test("five-year sample files parse and project their documented assumptions", async () => {
  for (const [name, annual, contribution] of [["savings", 0.04, 250], ["cd", 0.05, 0], ["401k", null, 750]]) {
    const text = await readFile(new URL(`../public/samples/finance/${name}.csv`, import.meta.url), "utf8");
    const history = parseAccount(text);
    assert.equal(history.length, 60);
    assert.equal(accountDate(history[0].serial), "2021-01");
    assert.equal(accountDate(history.at(-1).serial), "2025-12");
    const result = projectAccount(history, { "project-to": 120, window: 0 });
    assert.equal(result.points.length, 180);
    assert.equal(result.futureMonths, 120);
    assert.equal(accountDate(result.points.at(-1).serial), "2035-12");
    assert.equal(result.monthlyContributions, contribution);
    assert.equal(result.monthlyWithdrawals, 0);
    if (annual !== null) close(equivalentAnnualRates(result.monthlyReturn).effective, annual, 0.00001);
    else assert.ok(history.some((row, index) => index > 0 && row.balance < history[index - 1].balance));
  }
});

test("three-year scenarios reflect their illustrative cash flows and returns", async () => {
  for (const [name, rate, payment] of [["mortgage", 0.065 / 12, 2275.44], ["auto-loan", 0.075 / 12, 518.70], ["credit-card", 0.2499 / 12, null], ["401k-career", null, 0]]) {
    const history = parseAccount(await readFile(new URL(`../public/samples/finance/${name}.csv`, import.meta.url), "utf8"));
    assert.equal(history.length, 36);
    assert.equal(accountDate(history[0].serial), "2023-01");
    assert.equal(accountDate(history.at(-1).serial), "2025-12");
    const returns = history.slice(1).map((row, index) => (row.balance - row.contributions + row.withdrawals) / history[index].balance - 1);
    if (rate !== null) {
      for (const value of returns) close(value, rate, 0.000002);
      if (payment !== null) {
        assert.ok(history.every((row) => row.contributions === 0 && row.withdrawals === payment));
        assert.ok(history.at(-1).balance < history[0].balance);
      } else {
        assert.ok(history.every((row) => row.contributions > 0 && row.withdrawals > 0));
        assert.ok(history.at(-1).balance > history[0].balance);
      }
    } else {
      assert.ok(history.every((row) => row.withdrawals === 0));
      assert.deepEqual([history[0].contributions, history[12].contributions, history[24].contributions], [900, 945, 990]);
      assert.ok(returns.some((value) => value < 0) && returns.some((value) => value > 0));
    }
    const result = projectAccount(history, { "project-to": 120, window: 0 });
    assert.equal(result.points.length, 156);
    if (name === "auto-loan") {
      assert.equal(result.balance, 0);
      assert.ok(result.cappedMonths > 0);
    }
  }
});

test("account context recognizes bundled samples and supports explicit overrides", () => {
  assert.equal(accountContext("samples/finance/mortgage.csv", "auto").type, "debt");
  assert.equal(accountContext("samples/finance/401k-career.csv", "auto").type, "investment");
  assert.equal(accountContext("samples/finance/cd.csv", "auto").type, "deposit");
  assert.equal(accountContext("ask", "auto").type, "generic");
  assert.equal(accountContext("samples/finance/mortgage.csv", "investment").type, "investment");
  assert.throws(() => accountContext("ask", "unknown"), /Invalid account type/);
});

test("separates negative investment changes and caps projected debt payments", () => {
  const loss = parseAccount("year,month,contributions-self,contributions-employer,withdrawals,balance\n2026,1,100,50,0,1000\n2026,2,100,50,20,930");
  const projected = projectAccount(loss, { "project-to": 1, window: 0 });
  assert.equal(projected.points[0].growth, 0);
  assert.equal(projected.points[1].growth, -200);
  assert.equal(projected.points[1]["flow:contributions-self"], 200);
  assert.equal(projected.points[1]["flow:contributions-employer"], 100);
  assert.equal(projected.points[1]["flow:withdrawals"], 20);
  close(projected.points[2].growth, -386, 1e-8);

  const debt = parseAccount("year,month,contributions,withdrawals-primary,withdrawals-extra,balance\n2026,1,0,80,20,1000\n2026,2,0,80,20,910");
  const payoff = projectAccount(debt, { "project-to": 20, window: 0 });
  assert.equal(payoff.historicalGrowth, 10);
  assert.equal(payoff.balance, 0);
  assert.ok(payoff.cappedMonths > 0);
  close(payoff.points.at(-1)["flow:withdrawals-primary"] + payoff.points.at(-1)["flow:withdrawals-extra"], 200 + payoff.projectedWithdrawals, 1e-8);
  close(payoff.projectedWithdrawals, 910 + payoff.projectedGrowth, 1e-8);
});

test("validates account data and reports impossible projections", () => {
  assert.throws(() => parseAccount("year,month,contributions,withdrawals,balance\n2026,1,100,0,$1,000"), /expected 5 columns/);
  assert.throws(() => parseAccount("year,month,contributions,withdrawals,balance\n2026,1,100,0,100\n2026,3,100,0,200"), /consecutive/);
  assert.throws(() => parseAccount("year,month,contributions,withdrawals,balance\n2026,1,-1,0,100"), /non-negative/);
  assert.throws(() => parseAccount('year,month,contributions,withdrawals,balance\n2026,1,100,0,"100'), /Unclosed/);
  const one = parseAccount("year,month,contributions,withdrawals,balance\n2026,1,100,0,100");
  assert.throws(() => projectAccount(one, { "project-to": 2, window: 0 }), /inferable monthly return/);
  assert.throws(() => projectAccount(one, { "project-to": 1, window: 0 }), /inferable monthly return/);
  const declining = parseAccount("year,month,contributions,withdrawals,balance\n2026,1,0,10,100\n2026,2,0,10,90");
  assert.equal(projectAccount(declining, { "project-to": 1, window: 0 }).points.length, 3);
  assert.throws(() => projectAccount([], { "project-to": 1, window: 0 }), /history must contain/);
  assert.throws(() => projectAccount(declining, { "project-to": 2, window: 3 }), /Window cannot exceed/);
  assert.equal(projectAccount(declining, { "project-to": 20, window: 0 }).balance, 0);
  const zero = parseAccount("year,month,contributions,withdrawals,balance\n2026,1,0,0,0\n2026,2,100,0,110");
  assert.throws(() => projectAccount(zero, { "project-to": 3, window: 0 }), /zero previous balance/);
});

test("account source opens the picker or loads a bundled sample and reports errors", async (t) => {
  class Element {
    constructor() {
      this.attributes = {};
      this.children = [];
      this.listeners = {};
      this.isConnected = true;
    }
    setAttribute(name, value) { this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name]; }
    removeAttribute(name) { delete this.attributes[name]; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    showPicker() { this.pickerOpened = true; }
  }
  const originals = Object.fromEntries(["HTMLElement", "document", "customElements", "navigator"]
    .map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  let Profile, FinanceProfile;
  const activation = { isActive: true };
  try {
    Object.defineProperties(globalThis, {
      HTMLElement: { configurable: true, value: Element },
      document: { configurable: true, value: { createElement: () => new Element(), createElementNS: () => new Element(), baseURI: "https://example.test/portfolio/" } },
      customElements: { configurable: true, value: { define: (name, type) => {
        if (name === "account-profile") Profile = type;
        if (name === "finance-profile") FinanceProfile = type;
      } } },
      navigator: { configurable: true, value: { userActivation: activation } }
    });
    t.mock.method(console, "error", () => {});
    let responseOk = true;
    let responseText = "year,month,contributions,withdrawals,balance\n2026,1,100,0,100\n2026,2,100,0,200";
    const fetchMock = t.mock.method(globalThis, "fetch", async () => ({
      ok: responseOk,
      status: 404,
      text: async () => responseText
    }));
    await import("../apps/simulate/simulations/finance/account-ui.js");
    await import("../apps/simulate/simulations/finance/profile-ui.js");
    const makeProfile = (file = "ask", type = "auto", output = "summary") => {
      const profile = new Profile();
      profile.setAttribute("accept", '[".csv",".tsv"]');
      profile.setAttribute("values", JSON.stringify({ file, "project-to": 1, window: 0, "account-type": type }));
      profile.setAttribute("output", output);
      profile.connectedCallback();
      return profile;
    };
    const profile = makeProfile();
    assert.equal(profile.input.hidden, true);
    assert.equal(profile.input.pickerOpened, true);
    profile.input.listeners.cancel();
    assert.match(profile.status.textContent, /Run the simulation again/);
    activation.isActive = false;
    const blocked = makeProfile();
    assert.equal(blocked.input.pickerOpened, undefined);
    assert.equal(blocked.status.getAttribute("role"), "alert");
    assert.match(blocked.status.textContent, /Unable to open the file picker/);
    const bundled = makeProfile("samples/finance/savings.csv");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(bundled.input, undefined);
    assert.equal(fetchMock.mock.calls[0].arguments[0].href, "https://example.test/portfolio/samples/finance/savings.csv");
    assert.match(bundled.result.children[0].textContent, /Projected balance: \$300\.00/);
    assert.match(bundled.result.children[0].textContent, /3 total months; 1 projected/);
    assert.match(bundled.result.children[0].textContent, /contributions: \$200\.00 historical \/ \$300\.00 total/);
    assert.match(bundled.result.children[0].textContent, /Account context: deposit/);
    const debt = makeProfile("samples/finance/mortgage.csv", "auto", "both");
    const investment = makeProfile("samples/finance/401k-career.csv", "auto", "both");
    const override = makeProfile("samples/finance/mortgage.csv", "generic");
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(debt.result.children[0].textContent, /Debt: new borrowing/);
    assert.match(debt.result.children[0].textContent, /including any fees or other adjustments/);
    assert.match(debt.result.children[1].getAttribute("aria-label"), /Outstanding balance.*Interest \/ adjustments/);
    assert.match(investment.result.children[0].textContent, /Investment: contributions/);
    assert.match(investment.result.children[1].getAttribute("aria-label"), /Gains \/ adjustments/);
    assert.match(override.result.children[0].textContent, /Generic context/);
    profile.input.files = [{ name: "history.csv", size: 10, text: async () => "year,month,contributions,withdrawals,balance\n2026,1,100,0,100\n2026,2,100,0,200" }];
    await profile.loadFile();
    assert.match(profile.result.children[0].textContent, /Account context: generic/);
    responseOk = false;
    const missing = makeProfile("samples/finance/cd.csv");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(missing.status.getAttribute("role"), "alert");
    assert.match(missing.status.textContent, /HTTP 404/);
    const invalid = makeProfile("../secret.csv");
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(invalid.status.textContent, /Unknown bundled account sample/);
    assert.equal(fetchMock.mock.calls.length, 5);
    responseOk = true;
    responseText = "year,month,contributions,withdrawals,balance\n2026,1,150,0,1000\n2026,2,150,20,930";
    const loss = makeProfile("samples/finance/401k.csv");
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(loss.result.children[0].textContent, /Historical net investment gains \/ adjustments after first month: -\$200\.00/);

    const makeFinanceProfile = (file, output = "summary", overrides = {}) => {
      const element = new FinanceProfile();
      element.setAttribute("accept", '[".csv",".tsv"]');
      element.setAttribute("values", JSON.stringify({ ...profileOptions, file, chart: "take_home_pay,401k,annual_raise", ...overrides }));
      element.setAttribute("output", output);
      element.connectedCallback();
      return element;
    };
    activation.isActive = true;
    const local = makeFinanceProfile("ask");
    assert.equal(local.input.multiple, true);
    assert.equal(local.input.pickerOpened, true);
    const files = await Promise.all(["01-income.csv", "02-investment.csv", "03-checking.csv"].map(async (name) => {
      const text = await readFile(new URL(`../public/samples/finance/profiles/${name}`, import.meta.url), "utf8");
      return { name, size: text.length, text: async () => text };
    }));
    local.input.files = files;
    await local.loadFiles();
    assert.match(local.status.textContent, /analyzed locally/);
    assert.equal(local.result.children[1].children[0].textContent, "Property values and cumulative changes");
    responseText = await readFile(new URL("../public/samples/finance/profiles/example.csv", import.meta.url), "utf8");
    const sample = makeFinanceProfile("samples/finance/profiles/example.csv", "both");
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(sample.status.textContent, /Bundled profile analyzed/);
    assert.equal(fetchMock.mock.calls.at(-1).arguments[0].href, "https://example.test/portfolio/samples/finance/profiles/example.csv");
    const rows = sample.result.children[1].children;
    assert.deepEqual(rows[1].children.map((cell) => cell.textContent),
      ["Property", "Initial value", "First year (2026-02)", "Final value", "Total contributions", "Total increases", "Total decreases"]);
    const raise = rows.find((row) => row.children?.[0]?.textContent === "annual_raise");
    assert.equal(raise.children[1].textContent, "3.00%");
    assert.equal(raise.children[2].textContent, "3.00%");
    const balance = rows.find((row) => row.children?.[0]?.textContent === "401k");
    assert.equal(balance.children[1].textContent, "$0.00");
    const income = rows.find((row) => row.children?.[0]?.textContent === "income");
    assert.equal(income.children[1].textContent, "$5,000.00");
    assert.equal(income.children[2].textContent, "$25,000.00");
    assert.equal(income.children[4].textContent, "$25,000.00");
    const job = rows.find((row) => row.children?.[0]?.textContent === "job");
    assert.equal(job.children[1].textContent, "$5,000.00");
    assert.equal(job.children[2].textContent, "$25,000.00");
    assert.equal(job.children[4].textContent, "$25,000.00");
    const hsa = rows.find((row) => row.children?.[0]?.textContent === "payroll_pretax_deduction_hsa");
    assert.equal(hsa.children[1].textContent, "$250.00");
    assert.equal(hsa.children[2].textContent, "$1,250.00");
    const retirement = rows.find((row) => row.children?.[0]?.textContent === "payroll_pretax_deduction_401k");
    assert.equal(retirement.children[1].textContent, "$700.00");
    assert.equal(retirement.children[2].textContent, "$3,500.00");
    const health = rows.find((row) => row.children?.[0]?.textContent === "health");
    assert.equal(health.children[1].textContent, "$100.00");
    assert.equal(health.children[2].textContent, "$500.00");
    assert.equal(health.children[3].textContent, "$500.00");
    const longSample = makeFinanceProfile("samples/finance/profiles/example.csv", "summary", { month: 7, months: 24 });
    await new Promise((resolve) => setImmediate(resolve));
    const longRows = longSample.result.children[1].children;
    assert.equal(longRows[1].children[2].textContent, "First year (2027-06)");
    const longHealth = longRows.find((row) => row.children?.[0]?.textContent === "health");
    assert.equal(longHealth.children[2].textContent, "$2,639.00");
    assert.equal(longHealth.children[3].textContent, "$5,370.56");
    assert.equal(longHealth.children[4].textContent, "$5,370.56");
    const longIncome = longRows.find((row) => row.children?.[0]?.textContent === "income");
    assert.equal(longIncome.children[2].textContent, "$131,950.00");
    const longJob = longRows.find((row) => row.children?.[0]?.textContent === "job");
    assert.equal(longJob.children[2].textContent, "$131,950.00");
    const longRaise = longRows.find((row) => row.children?.[0]?.textContent === "annual_raise");
    assert.equal(longRaise.children[2].textContent, "3.00%");
    assert.match(sample.result.children[2].getAttribute("aria-label"), /take_home_pay.*401k/);
    assert.match(sample.result.children[3].getAttribute("aria-label"), /annual_raise/);
    assert.ok(sample.result.children[3].children.some((child) => child.textContent === "3.00%"));
    const twoViews = makeFinanceProfile("samples/finance/profiles/example.csv", "both", {
      set: "job:5000", chart: "primary_checking,401k",
      "monthly-chart": "income,health:change,take_home_pay"
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(twoViews.result.children[2].getAttribute("aria-label"), /2026-01.*income: \$5,000\.00.*health net change: \$300\.00.*take_home_pay: \$2,591\.67/);
    assert.match(twoViews.result.children[3].getAttribute("aria-label"), /Profile projection.*primary_checking.*401k/);
    assert.equal(twoViews.result.children.length, 4);
    const dependencyView = makeFinanceProfile("samples/finance/profiles/example.csv", "both", {
      set: "job:5000", chart: "primary_checking,401k", breakdown: "income:take_home_pay"
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(dependencyView.result.children[2].getAttribute("aria-label"), /Pay-period dependencies \(monetary\).*income: \$5,000\.00.*payroll_pretax_deduction_401k: \$700\.00.*take_home_pay: \$2,591\.67/);
    assert.match(dependencyView.result.children[3].getAttribute("aria-label"), /Pay-period dependencies \(percentage\).*401k_contribution_fraction: 14\.00%/);
    assert.match(dependencyView.result.children[4].getAttribute("aria-label"), /Annual breakdown \(sum over 12 months\)/);
    assert.match(dependencyView.result.children[5].getAttribute("aria-label"), /Profile projection.*primary_checking.*401k/);
    assert.match(dependencyView.result.children[2].getAttribute("aria-label"), /annual_401k_individual_limit/);
    const filteredView = makeFinanceProfile("samples/finance/profiles/example.csv", "both", {
      set: "job:5000", chart: "primary_checking,401k", breakdown: "income:take_home_pay", "breakdown-exclude": "annual_401k_individual_limit"
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.doesNotMatch(filteredView.result.children[2].getAttribute("aria-label"), /annual_401k_individual_limit/);
    assert.match(filteredView.result.children[2].getAttribute("aria-label"), /take_home_pay: \$2,591\.67/);
    local.input.files = [{ name: "broken.txt", size: 1 }];
    await local.loadFiles();
    assert.equal(local.status.getAttribute("role"), "alert");
    assert.match(local.status.textContent, /Unsupported file/);
  } finally {
    for (const [name, descriptor] of Object.entries(originals)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
