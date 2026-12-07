import test from "node:test";
import assert from "node:assert/strict";
import { 
  calculateLoan, 
  compareLoans,
  applyExtraPayments,
  getYearSummary,
  getLoanMilestones,
  exportLoanToCSV
} from "../apps/simulate/simulations/finance/loan.js";

function close(actual, expected, tolerance = 0.01) {
  assert.ok(Math.abs(actual - expected) < tolerance, 
    `${actual} should be near ${expected} (tolerance: ${tolerance})`);
}

// Test: Basic mortgage calculation against known values
test("calculateLoan produces correct monthly payment for standard 30-year mortgage", () => {
  const loan = calculateLoan({
    principal: 360000,
    annualRate: 6.5,
    termMonths: 360
  });
  
  // $360,000 at 6.5% for 30 years ≈ $2,275.44 monthly
  close(loan.monthlyPayment, 2275.44, 0.5);
  close(loan.totalPayments, 819160, 10);
  close(loan.totalInterest, 459160, 10);
  assert.equal(loan.payoffMonths, 360);
});

// Test: Auto loan calculation
test("calculateLoan handles shorter auto loan terms", () => {
  const loan = calculateLoan({
    principal: 30000,
    annualRate: 7.5,
    termMonths: 72
  });
  
  // $30,000 at 7.5% for 72 months = $518.70 monthly
  close(loan.monthlyPayment, 518.70, 0.01);
  close(loan.totalInterest, 7347.40, 1);
  assert.equal(loan.payoffMonths, 72);
});

// Test: 0% interest should divide principal evenly
test("calculateLoan with 0% interest divides principal into equal payments", () => {
  const loan = calculateLoan({
    principal: 12000,
    annualRate: 0,
    termMonths: 12
  });
  
  assert.equal(loan.monthlyPayment, 1000);
  assert.equal(loan.totalPayments, 12000);
  assert.equal(loan.totalInterest, 0);
});

// Test: 15-year mortgage should cost less in total interest
test("calculateLoan shows shorter terms reduce total interest", () => {
  const thirty = calculateLoan({
    principal: 300000,
    annualRate: 6.5,
    termMonths: 360
  });
  
  const fifteen = calculateLoan({
    principal: 300000,
    annualRate: 6.5,
    termMonths: 180
  });
  
  // 30-year should have more interest than 15-year
  assert.ok(thirty.totalInterest > fifteen.totalInterest);
  // But lower monthly payment
  assert.ok(thirty.monthlyPayment < fifteen.monthlyPayment);
  // 30-year monthly should be roughly 70-75% of 15-year monthly
  close(thirty.monthlyPayment / fifteen.monthlyPayment, 0.72, 0.05);
});

// Test: Higher interest rates increase total cost
test("calculateLoan shows interest rate impact on total cost", () => {
  const low = calculateLoan({
    principal: 300000,
    annualRate: 5.5,
    termMonths: 360
  });
  
  const high = calculateLoan({
    principal: 300000,
    annualRate: 7.5,
    termMonths: 360
  });
  
  // Higher rate = more interest = higher total cost
  assert.ok(high.totalInterest > low.totalInterest);
  assert.ok(high.monthlyPayment > low.monthlyPayment);
});

// Test: Amortization schedule properties
test("calculateLoan schedule shows decreasing interest and increasing principal", () => {
  const loan = calculateLoan({
    principal: 100000,
    annualRate: 12.0,  // Higher rate so interest portion is obvious early on
    termMonths: 120
  });
  
  const { schedule } = loan;
  
  // With 12% annual (1% monthly), early payments should show more interest
  assert.ok(schedule[0].interest > schedule[0].principal);
  
  // Last payment: more principal than interest
  assert.ok(schedule[119].principal > schedule[119].interest);
  
  // Interest should decrease over time
  for (let i = 1; i < 10; i++) {
    assert.ok(schedule[i].interest <= schedule[i-1].interest);
  }
  
  // Each payment should sum to fixed amount
  for (const entry of schedule) {
    close(entry.payment, entry.principal + entry.interest, 0.01);
  }
  
  // Balance should decrease each month
  for (let i = 1; i < schedule.length; i++) {
    assert.ok(schedule[i].balance < schedule[i-1].balance);
  }
  
  // Last balance should be near zero
  close(schedule[119].balance, 0, 0.01);
});

// Test: Extra payments reduce payoff time
test("applyExtraPayments reduces loan payoff time and interest", () => {
  const baseLoan = calculateLoan({
    principal: 200000,
    annualRate: 6.5,
    termMonths: 360
  });
  
  const withExtra = applyExtraPayments(baseLoan, 300);
  
  // Should pay off earlier
  assert.ok(withExtra.payoffMonths < baseLoan.payoffMonths);
  
  // Should save interest
  assert.ok(withExtra.interestSaved > 0);
  assert.ok(withExtra.totalInterest < baseLoan.totalInterest);
  
  // Months saved should match the difference
  assert.equal(withExtra.payoffMonths + withExtra.monthsSaved, 360);
  
  // Moderate extra payment: should save 50-100k on mortgage
  assert.ok(withExtra.interestSaved > 50000);
  assert.ok(withExtra.interestSaved < 200000);
});

// Test: Scenario comparison
test("compareLoans generates correct variations", () => {
  const scenario = {
    name: "Mortgage Options",
    params: { principal: 300000, annualRate: 6.5, termMonths: 360 },
    variations: {
      "30yr": {},
      "15yr": { termMonths: 180 },
      "5.5pct": { annualRate: 5.5 },
      "extra100": { extraPayment: 100 }
    }
  };
  
  const results = compareLoans(scenario);
  
  assert.equal(results.length, 4);
  
  // Find each scenario
  const loans = Object.fromEntries(results.map(r => [r.name, r]));
  
  // 30yr is baseline
  assert.ok(loans["30yr"]);
  
  // 15yr should have higher payment but less interest
  assert.ok(loans["15yr"].monthlyPayment > loans["30yr"].monthlyPayment);
  assert.ok(loans["15yr"].totalInterest < loans["30yr"].totalInterest);
  
  // 5.5pct should have lower payment than 30yr
  assert.ok(loans["5.5pct"].monthlyPayment < loans["30yr"].monthlyPayment);
  
  // extra100 should show interest savings
  assert.ok(loans["extra100"].interestSaved > 0);
});

// Test: Year summary
test("getYearSummary aggregates schedule into year-by-year view", () => {
  const loan = calculateLoan({
    principal: 100000,
    annualRate: 6.0,
    termMonths: 60
  });
  
  const years = getYearSummary(loan);
  
  // 60 months = 5 years
  assert.equal(years.length, 5);
  
  // Each year should show declining interest
  for (let i = 1; i < years.length; i++) {
    assert.ok(years[i].interestPaid < years[i-1].interestPaid);
    assert.ok(years[i].principalPaid > years[i-1].principalPaid);
  }
  
  // Last year balance should be near zero
  close(years[4].balance, 0, 0.01);
  
  // Total principal paid should equal initial principal
  const totalPrincipal = years.reduce((sum, y) => sum + y.principalPaid, 0);
  close(totalPrincipal, 100000, 0.01);
});

// Test: Loan milestones
test("getLoanMilestones identifies key payoff points", () => {
  const loan = calculateLoan({
    principal: 100000,
    annualRate: 6.0,
    termMonths: 360
  });
  
  const milestones = getLoanMilestones(loan);
  
  // Should have start and end milestones
  assert.ok(milestones.start);
  assert.ok(milestones.end);
  
  // Should have intermediate milestones
  assert.ok(milestones.payoff25);
  assert.ok(milestones.payoff50);
  assert.ok(milestones.payoff75);
  
  // Should be in chronological order
  assert.ok(milestones.payoff25.month < milestones.payoff50.month);
  assert.ok(milestones.payoff50.month < milestones.payoff75.month);
  assert.ok(milestones.payoff75.month < milestones.end.month);
  
  // 50% payoff should be less than 50% of months (due to interest)
  assert.ok(milestones.payoff50.month > 180); // More than half time
  
  // Total interest should match
  assert.ok(milestones.totalInterest > 0);
});

// Test: CSV export format
test("exportLoanToCSV produces valid CSV output", () => {
  const loan = calculateLoan({
    principal: 50000,
    annualRate: 6.0,
    termMonths: 60
  });
  
  const csv = exportLoanToCSV(loan, { year: 2024 });
  
  // Should contain header
  assert.ok(csv.includes("year,month,payment,principal,interest,balance"));
  
  // Should have loan metadata
  assert.ok(csv.includes("# Principal: $50,000"));
  assert.ok(csv.includes("# Rate: 6% annual"));
  
  // Should have 60 data rows (plus header)
  const lines = csv.split("\n").filter(line => line && !line.startsWith("#"));
  assert.ok(lines.length >= 60);
  
  // Parse first data row
  const headerLine = lines[0];
  const firstRow = lines[1].split(",");
  
  assert.ok(firstRow[0] === "2024"); // Year
  assert.ok(firstRow[1] === "1");    // Month
  assert.ok(Number(firstRow[3]) > 0); // Principal payment
});

// Test: Parameter validation
test("calculateLoan validates input parameters", () => {
  // Principal too low
  assert.throws(() => calculateLoan({ principal: 0, annualRate: 6, termMonths: 360 }));
  
  // Principal too high
  assert.throws(() => calculateLoan({ principal: 101000000, annualRate: 6, termMonths: 360 }));
  
  // Rate too high
  assert.throws(() => calculateLoan({ principal: 100000, annualRate: 101, termMonths: 360 }));
  
  // Rate negative
  assert.throws(() => calculateLoan({ principal: 100000, annualRate: -1, termMonths: 360 }));
  
  // Term too short
  assert.throws(() => calculateLoan({ principal: 100000, annualRate: 6, termMonths: 0 }));
  
  // Term too long
  assert.throws(() => calculateLoan({ principal: 100000, annualRate: 6, termMonths: 601 }));
  
  // Term not integer
  assert.throws(() => calculateLoan({ principal: 100000, annualRate: 6, termMonths: 360.5 }));
});

// Test: Real-world scenarios
test("calculateLoan matches real mortgage calculator examples", () => {
  // Verify against standard amortization examples
  
  // Example 1: $200k at 5% for 30 years ≈ $1,073.64/month
  const ex1 = calculateLoan({
    principal: 200000,
    annualRate: 5,
    termMonths: 360
  });
  close(ex1.monthlyPayment, 1073.64, 0.5);
  
  // Example 2: $100k at 3.5% for 15 years ≈ $714.73/month
  const ex2 = calculateLoan({
    principal: 100000,
    annualRate: 3.5,
    termMonths: 180
  });
  close(ex2.monthlyPayment, 714.73, 0.5);
});

// Test: Edge case - single month loan
test("calculateLoan handles single-month loan", () => {
  const loan = calculateLoan({
    principal: 1000,
    annualRate: 12,
    termMonths: 1
  });
  
  // One month at 1% (12/12) = $1000 + $10 interest
  close(loan.monthlyPayment, 1010, 0.01);
  assert.equal(loan.schedule.length, 1);
  close(loan.schedule[0].balance, 0, 0.01);
});

// Test: Very long loan (50 years)
test("calculateLoan handles extended terms", () => {
  const loan = calculateLoan({
    principal: 100000,
    annualRate: 4,
    termMonths: 600 // 50 years
  });
  
  // Should complete without error
  assert.equal(loan.payoffMonths, 600);
  assert.ok(loan.totalInterest > 0);
  close(loan.schedule[599].balance, 0, 0.01);
});

// Test: Large principal amounts
test("calculateLoan handles large loan amounts", () => {
  const loan = calculateLoan({
    principal: 50000000,  // $50 million
    annualRate: 6,
    termMonths: 360
  });
  
  // Should calculate without overflow
  assert.ok(loan.monthlyPayment > 0);
  assert.ok(Number.isFinite(loan.totalInterest));
  close(loan.schedule[359].balance, 0, 1); // Allow $1 rounding error at scale
});
