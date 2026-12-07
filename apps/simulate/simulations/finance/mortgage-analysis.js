#!/usr/bin/env node

/**
 * Mortgage Analysis Script
 * 
 * This script demonstrates practical mortgage calculations and comparisons.
 * Run with: node mortgage-analysis.js
 * 
 * Customize the values below to analyze your specific situation.
 */

import { 
  calculateLoan, 
  compareLoans,
  applyExtraPayments,
  getYearSummary,
  getLoanMilestones,
  exportLoanToCSV
} from "./loan.js";

// ============================================================================
// CUSTOMIZE THESE VALUES FOR YOUR SITUATION
// ============================================================================

const ANALYSIS_NAME = "My Home Purchase Analysis";

// Home purchase details
const HOME_PRICE = 450000;
const DOWN_PAYMENT_PERCENT = 0.20;  // 20% = $90,000
const DOWN_PAYMENT = HOME_PRICE * DOWN_PAYMENT_PERCENT;
const LOAN_AMOUNT = HOME_PRICE - DOWN_PAYMENT;

// Loan terms to compare
const CURRENT_RATE = 6.5;
const LOAN_TERMS_YEARS = [15, 20, 30];
const ALTERNATIVE_RATES = [5.5, 6.0, 6.5, 7.0];

// Extra payment analysis
const EXTRA_PAYMENTS = [0, 100, 200, 300, 500];

// Your monthly budget
const MONTHLY_GROSS_INCOME = 8000;  // Adjust to your income
const TARGET_HOUSING_RATIO = 0.28;  // 28% of gross typically recommended

// ============================================================================
// ANALYSIS FUNCTIONS
// ============================================================================

function formatCurrency(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatPercent(value) {
  return (value * 100).toFixed(1) + '%';
}

function divider(title = '') {
  const width = 80;
  if (title) {
    const padding = Math.floor((width - title.length - 2) / 2);
    console.log('='.repeat(padding) + ' ' + title + ' ' + '='.repeat(padding));
  } else {
    console.log('='.repeat(width));
  }
}

function header(title) {
  console.log('\n');
  divider(title);
}

function subheader(title) {
  console.log('\n' + title);
  console.log('-'.repeat(title.length));
}

function formatRow(label, value) {
  const maxLabel = 40;
  const paddedLabel = label.padEnd(maxLabel);
  const paddedValue = String(value).padStart(20, ' ');
  console.log(paddedLabel + paddedValue);
}

// ============================================================================
// ANALYSIS RESULTS
// ============================================================================

console.clear();
header(ANALYSIS_NAME);

console.log(`Analysis Date: ${new Date().toLocaleDateString()}`);
console.log(`Home Price: ${formatCurrency(HOME_PRICE)}`);
console.log(`Down Payment (${formatPercent(DOWN_PAYMENT_PERCENT)}): ${formatCurrency(DOWN_PAYMENT)}`);
console.log(`Loan Amount: ${formatCurrency(LOAN_AMOUNT)}`);
console.log(`Current Market Rate: ${CURRENT_RATE}%`);

// ============================================================================
// 1. STANDARD 30-YEAR MORTGAGE
// ============================================================================

header('STANDARD 30-YEAR MORTGAGE');

const standard30 = calculateLoan({
  principal: LOAN_AMOUNT,
  annualRate: CURRENT_RATE,
  termMonths: 360
});

formatRow('Monthly Payment', formatCurrency(standard30.monthlyPayment));
formatRow('Total Payments', formatCurrency(standard30.totalPayments));
formatRow('Total Interest', formatCurrency(standard30.totalInterest));
formatRow('Interest as % of Principal', formatPercent(standard30.totalInterest / LOAN_AMOUNT));

subheader('Budget Impact');
const monthlyPercentOfGross = standard30.monthlyPayment / MONTHLY_GROSS_INCOME;
const withinTarget = monthlyPercentOfGross <= TARGET_HOUSING_RATIO;
formatRow('% of Monthly Gross Income', formatPercent(monthlyPercentOfGross));
formatRow('Recommended Target', formatPercent(TARGET_HOUSING_RATIO));
console.log(`Status: ${withinTarget ? '✓ AFFORDABLE' : '✗ EXCEEDS RECOMMENDATION'}`);

// ============================================================================
// 2. COMPARE LOAN TERMS
// ============================================================================

header('COMPARE LOAN TERMS');

const termComparison = compareLoans({
  name: "Term Comparison",
  params: { principal: LOAN_AMOUNT, annualRate: CURRENT_RATE, termMonths: 360 },
  variations: Object.fromEntries(
    LOAN_TERMS_YEARS.map(years => [
      `${years}-year`,
      { termMonths: years * 12 }
    ])
  )
});

console.log('');
console.log('Term        | Monthly Pmt | Total Interest | Interest Savings');
console.log('------------|-------------|----------------|-----------------');
const baseInterest = standard30.totalInterest;
for (const loan of termComparison) {
  const savings = baseInterest - loan.totalInterest;
  console.log(
    `${loan.name.padEnd(10)} | ${formatCurrency(loan.monthlyPayment).padEnd(11)} | ` +
    `${formatCurrency(loan.totalInterest).padEnd(14)} | ${savings >= 0 ? '-' : ''}${formatCurrency(Math.abs(savings))}`
  );
}

// ============================================================================
// 3. INTEREST RATE COMPARISON
// ============================================================================

header('INTEREST RATE COMPARISON');

const rateComparison = compareLoans({
  name: "Rate Comparison",
  params: { principal: LOAN_AMOUNT, annualRate: 6.5, termMonths: 360 },
  variations: Object.fromEntries(
    ALTERNATIVE_RATES.map(rate => [
      `${rate}%`,
      { annualRate: rate }
    ])
  )
});

console.log('');
console.log('Rate  | Monthly Payment | Total Interest | Difference from 6.5%');
console.log('------|-----------------|----------------|-----------------------');
const baseRate = rateComparison.find(l => l.name === '6.5%');
for (const loan of rateComparison) {
  const diff = loan.monthlyPayment - baseRate.monthlyPayment;
  const monthlyDiff = diff >= 0 ? '+' : '';
  const interestDiff = loan.totalInterest - baseRate.totalInterest;
  const interestStr = interestDiff >= 0 ? '+' : '';
  
  console.log(
    `${loan.name.padEnd(5)} | ${formatCurrency(loan.monthlyPayment).padEnd(15)} | ` +
    `${formatCurrency(loan.totalInterest).padEnd(14)} | ${monthlyDiff}${formatCurrency(diff)}/mo, ` +
    `${interestStr}${formatCurrency(interestDiff)} total`
  );
}

// ============================================================================
// 4. EXTRA PAYMENT ANALYSIS
// ============================================================================

header('EXTRA PAYMENT ANALYSIS');

console.log('See how extra principal payments reduce interest and payoff time');
console.log('');

const baseLoan = calculateLoan({
  principal: LOAN_AMOUNT,
  annualRate: CURRENT_RATE,
  termMonths: 360
});

console.log('Extra/Mo | Total Payment | Total Interest | Interest Saved | Payoff Time');
console.log('---------|---------------|----------------|----------------|-------------');

for (const extra of EXTRA_PAYMENTS) {
  if (extra === 0) {
    console.log(
      `  ${extra === 0 ? '$0' : '+$' + extra}      | ` +
      `${formatCurrency(baseLoan.totalPayments).padEnd(13)} | ` +
      `${formatCurrency(baseLoan.totalInterest).padEnd(14)} | ` +
      `--             | ${(baseLoan.payoffMonths / 12).toFixed(1)} years`
    );
  } else {
    const withExtra = applyExtraPayments(baseLoan, extra);
    console.log(
      `  +$${String(extra).padEnd(5)}     | ` +
      `${formatCurrency(withExtra.totalPayments).padEnd(13)} | ` +
      `${formatCurrency(withExtra.totalInterest).padEnd(14)} | ` +
      `${formatCurrency(withExtra.interestSaved).padEnd(14)} | ` +
      `${(withExtra.payoffMonths / 12).toFixed(1)} years`
    );
  }
}

// ============================================================================
// 5. YEAR-BY-YEAR BREAKDOWN (FIRST 5 YEARS)
// ============================================================================

header('YEAR-BY-YEAR BREAKDOWN (FIRST 5 YEARS)');

const yearSummary = getYearSummary(baseLoan);
const ANNUAL_GROSS_INCOME = MONTHLY_GROSS_INCOME * 12;
const TAKE_HOME_PERCENT = 0.75;  // Approximate annual income after ~25% for taxes and benefits
const ANNUAL_GROSS_TAKE_HOME = ANNUAL_GROSS_INCOME * TAKE_HOME_PERCENT;

console.log('');
console.log('Year | Gross Income | Gross Take Home | Principal Paid | Interest Paid | Remaining Balance | Equity Built %');
console.log('-----|--------------|-----------------|----------------|---------------|-------------------|---------------');

for (let i = 0; i < Math.min(5, yearSummary.length); i++) {
  const year = yearSummary[i];
  const equityPercent = ((LOAN_AMOUNT - year.balance) / LOAN_AMOUNT * 100).toFixed(1);
  
  console.log(
    `  ${year.year} | ` +
    `${formatCurrency(ANNUAL_GROSS_INCOME).padEnd(12)} | ` +
    `${formatCurrency(ANNUAL_GROSS_TAKE_HOME).padEnd(15)} | ` +
    `${formatCurrency(year.principalPaid).padEnd(14)} | ` +
    `${formatCurrency(year.interestPaid).padEnd(13)} | ` +
    `${formatCurrency(year.balance).padEnd(17)} | ${equityPercent}%`
  );
}

subheader('Notes');
console.log('- Gross Income: Annual income before taxes');
console.log('- Gross Take Home: Approximate annual income after ~25% for taxes and benefits');
console.log('- Mortgage as % of Gross Take Home: ' + 
  formatPercent((standard30.monthlyPayment * 12) / ANNUAL_GROSS_TAKE_HOME));

// ============================================================================
// 6. PAYOFF MILESTONES
// ============================================================================

header('PAYOFF MILESTONES');

const milestones = getLoanMilestones(baseLoan);

console.log('');
console.log(`Start:               Principal: ${formatCurrency(milestones.start.balance)}, Month: ${milestones.start.month}`);
console.log('');

if (milestones.payoff25) {
  const years = (milestones.payoff25.month / 12).toFixed(1);
  console.log(`25% Paid Off:        ${years} years (Month ${milestones.payoff25.month})`);
  console.log(`                     Balance: ${formatCurrency(milestones.payoff25.balance)}, Interest Paid: ${formatCurrency(milestones.payoff25.interestPaidToDate)}`);
}

if (milestones.payoff50) {
  const years = (milestones.payoff50.month / 12).toFixed(1);
  console.log(`50% Paid Off:        ${years} years (Month ${milestones.payoff50.month})`);
  console.log(`                     Balance: ${formatCurrency(milestones.payoff50.balance)}, Interest Paid: ${formatCurrency(milestones.payoff50.interestPaidToDate)}`);
}

if (milestones.payoff75) {
  const years = (milestones.payoff75.month / 12).toFixed(1);
  console.log(`75% Paid Off:        ${years} years (Month ${milestones.payoff75.month})`);
  console.log(`                     Balance: ${formatCurrency(milestones.payoff75.balance)}, Interest Paid: ${formatCurrency(milestones.payoff75.interestPaidToDate)}`);
}

console.log('');
console.log(`Fully Paid:          Month ${milestones.end.month} (${(milestones.end.month / 12).toFixed(1)} years), Balance: $0`);
console.log(`Total Interest:      ${formatCurrency(milestones.totalInterest)}`);

// ============================================================================
// 7. SUMMARY & RECOMMENDATIONS
// ============================================================================

header('SUMMARY & KEY INSIGHTS');

console.log('');
subheader('What You Should Know');

console.log('');
console.log('1. TOTAL COST');
console.log(`   You'll pay ${formatCurrency(standard30.totalPayments)} total on a ${formatCurrency(LOAN_AMOUNT)} loan.`);
console.log(`   That's ${formatCurrency(standard30.totalInterest)} in interest (${formatPercent(standard30.totalInterest / LOAN_AMOUNT)}).`);

console.log('');
console.log('2. INTEREST FRONT-LOADING');
const firstYear = yearSummary[0];
const firstYearInterestPercent = (firstYear.interestPaid / (firstYear.interestPaid + firstYear.principalPaid) * 100).toFixed(0);
console.log(`   In Year 1, ${firstYearInterestPercent}% of your payments go to interest.`);
console.log(`   Only ${100 - firstYearInterestPercent}% actually builds home equity.`);

console.log('');
console.log('3. EXTRA PAYMENTS HELP');
const twoHundred = applyExtraPayments(baseLoan, 200);
console.log(`   Paying $200 extra per month saves ${formatCurrency(twoHundred.interestSaved)}.`);
console.log(`   That pays off your loan ${twoHundred.monthsSaved} months (${(twoHundred.monthsSaved / 12).toFixed(1)} years) faster.`);

console.log('');
console.log('4. RATE MATTERS');
const lowRate = calculateLoan({ principal: LOAN_AMOUNT, annualRate: 5.5, termMonths: 360 });
const highRate = calculateLoan({ principal: LOAN_AMOUNT, annualRate: 7.5, termMonths: 360 });
const rateDiff = highRate.totalInterest - lowRate.totalInterest;
console.log(`   Difference between 5.5% and 7.5% rates: ${formatCurrency(rateDiff)} in total interest.`);
console.log(`   That's worth ${formatCurrency((highRate.monthlyPayment - lowRate.monthlyPayment) * 360)} in extra payments.`);

console.log('');
console.log('5. AFFORDABILITY');
if (withinTarget) {
  console.log(`   ✓ Your mortgage is within recommended 28% of gross income.`);
} else {
  console.log(`   ✗ Your mortgage exceeds recommended 28% of gross income.`);
  const affordablePrice = (MONTHLY_GROSS_INCOME * TARGET_HOUSING_RATIO) * 12 / 0.006 + (HOME_PRICE * DOWN_PAYMENT_PERCENT);
  console.log(`   Consider a home around ${formatCurrency(affordablePrice)}.`);
}

divider();
console.log('');
