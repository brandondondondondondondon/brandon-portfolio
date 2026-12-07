/**
 * Loan/Mortgage Utilities for Financial Simulations
 * 
 * Provides flexible loan and mortgage calculations that can be used in profile-based
 * simulations to understand amortization, compounding interest, and different payment scenarios.
 * 
 * Key Features:
 * - Calculate monthly payment given principal, rate, and term
 * - Amortization schedule with breakdown of principal vs interest
 * - Support for different loan types (mortgage, auto, home equity, etc.)
 * - Payment scenario modeling (extra payments, different rates, etc.)
 */

/**
 * Loan parameters with validation
 * @typedef {Object} LoanParams
 * @property {number} principal - Initial loan amount in dollars (1-100,000,000)
 * @property {number} annualRate - Annual interest rate as percentage (0-100)
 * @property {number} termMonths - Loan term in months (1-600)
 * @property {string} [type] - Loan type for reference (mortgage, auto-loan, home-equity, etc.)
 * @property {string} [description] - Human-readable loan description
 */

/**
 * Loan scenario - set of varying terms to compare
 * @typedef {Object} LoanScenario
 * @property {string} name - Scenario name
 * @property {LoanParams} params - Base loan parameters
 * @property {Object.<string, number>} variations - Alternative values to test
 */

/**
 * Validate loan parameters are within acceptable ranges
 * @param {LoanParams} params - Loan parameters to validate
 * @throws {Error} If parameters are outside acceptable ranges
 */
function validateLoanParams(params) {
  const { principal, annualRate, termMonths } = params;
  
  if (!Number.isFinite(principal) || principal < 1 || principal > 100000000) {
    throw new Error("Principal must be between $1 and $100,000,000");
  }
  
  if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 100) {
    throw new Error("Annual interest rate must be between 0% and 100%");
  }
  
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 600) {
    throw new Error("Loan term must be between 1 and 600 months");
  }
}

/**
 * Calculate monthly loan payment using standard amortization formula
 * @param {number} principal - Loan principal
 * @param {number} monthlyRate - Monthly interest rate (as decimal, e.g., 0.005 for 0.5%)
 * @param {number} months - Number of payments
 * @returns {number} Monthly payment amount
 */
function calculatePayment(principal, monthlyRate, months) {
  if (monthlyRate === 0) {
    return principal / months;
  }
  // Standard amortization formula: P = L[c(1+c)^n]/[(1+c)^n-1]
  return principal * monthlyRate / (1 - Math.pow(1 + monthlyRate, -months));
}

/**
 * Calculate remaining balance after N payments
 * @param {number} principal - Original principal
 * @param {number} payment - Monthly payment amount
 * @param {number} monthlyRate - Monthly interest rate
 * @param {number} paymentNumber - Which payment (1-indexed)
 * @returns {number} Remaining balance after payment
 */
function calculateRemainingBalance(principal, payment, monthlyRate, paymentNumber) {
  if (monthlyRate === 0) {
    return Math.max(0, principal - payment * paymentNumber);
  }
  // Balance formula: B = P[(1+c)^n - (1+c)^p] / [(1+c)^n - 1]
  const factor = Math.pow(1 + monthlyRate, -paymentNumber);
  return payment * (1 - factor) / monthlyRate;
}

/**
 * Calculate interest portion of a specific payment
 * @param {number} balance - Remaining balance before payment
 * @param {number} monthlyRate - Monthly interest rate
 * @returns {number} Interest portion of this month's payment
 */
function calculateInterestPortion(balance, monthlyRate) {
  return balance * monthlyRate;
}

/**
 * Complete loan calculation with full amortization schedule
 * 
 * @param {LoanParams} params - Loan parameters
 * @returns {Object} Loan details including payment, total interest, and schedule
 * @returns {number} return.monthlyPayment - Fixed monthly payment amount
 * @returns {number} return.totalPayments - Total amount paid over loan life
 * @returns {number} return.totalInterest - Total interest paid
 * @returns {number} return.payoffMonths - Number of months to payoff
 * @returns {Array} return.schedule - Month-by-month amortization schedule
 */
export function calculateLoan(params) {
  validateLoanParams(params);
  
  const { principal, annualRate, termMonths } = params;
  const monthlyRate = annualRate / 1200;
  const monthlyPayment = calculatePayment(principal, monthlyRate, termMonths);
  
  const schedule = [];
  let balance = principal;
  let totalInterest = 0;
  
  for (let month = 1; month <= termMonths; month++) {
    const interest = calculateInterestPortion(balance, monthlyRate);
    const principalPayment = monthlyPayment - interest;
    balance = Math.max(0, balance - principalPayment);
    totalInterest += interest;
    
    schedule.push({
      month,
      payment: monthlyPayment,
      principal: principalPayment,
      interest,
      balance,
      totalInterestPaid: totalInterest,
      totalPrincipalPaid: principal - balance
    });
  }
  
  const totalPayments = monthlyPayment * termMonths;
  
  return {
    monthlyPayment: Math.round(monthlyPayment * 100) / 100,
    totalPayments: Math.round(totalPayments * 100) / 100,
    totalInterest: Math.round(totalInterest * 100) / 100,
    payoffMonths: termMonths,
    schedule,
    params
  };
}

/**
 * Compare multiple loan scenarios (different rates, terms, etc.)
 * 
 * @param {LoanScenario} scenario - Scenario configuration with base params and variations
 * @returns {Array} Array of loan calculations for each variation
 * 
 * @example
 * const scenario = {
 *   name: "Mortgage Options",
 *   params: { principal: 360000, annualRate: 6.5, termMonths: 360 },
 *   variations: {
 *     "standard-30yr": {},
 *     "15-year": { termMonths: 180 },
 *     "5.5-percent": { annualRate: 5.5 },
 *     "extra-100-monthly": { extraPayment: 100 }
 *   }
 * };
 * const results = compareLoans(scenario);
 */
export function compareLoans(scenario) {
  const { params: baseParams, variations } = scenario;
  const results = [];
  
  for (const [name, variation] of Object.entries(variations)) {
    const params = { ...baseParams, ...variation };
    const loan = calculateLoan(params);
    
    // Apply extra payment if specified
    if (variation.extraPayment) {
      const adjusted = applyExtraPayments(loan, variation.extraPayment);
      results.push({ name, ...adjusted, baseMonthlyPayment: loan.monthlyPayment });
    } else {
      results.push({ name, ...loan });
    }
  }
  
  return results;
}

/**
 * Calculate impact of making extra principal payments
 * 
 * @param {Object} baseLoan - Loan calculation from calculateLoan()
 * @param {number} extraPayment - Additional principal payment each month
 * @returns {Object} Adjusted loan with early payoff information
 */
export function applyExtraPayments(baseLoan, extraPayment) {
  const { params, monthlyPayment } = baseLoan;
  const { principal, annualRate } = params;
  const monthlyRate = annualRate / 1200;
  
  let balance = principal;
  let month = 0;
  let totalInterest = 0;
  let totalPayments = 0;
  
  while (balance > 0) {
    month++;
    const interest = balance * monthlyRate;
    const totalPaymentThisMonth = monthlyPayment + extraPayment;
    const principalPayment = Math.min(balance, totalPaymentThisMonth - interest);
    balance -= principalPayment;
    totalInterest += interest;
    totalPayments += totalPaymentThisMonth;
    
    if (month > 600) {
      throw new Error("Loan calculation exceeded 600 months");
    }
  }
  
  const monthsSaved = params.termMonths - month;
  const interestSaved = baseLoan.totalInterest - totalInterest;
  
  return {
    monthlyPayment,
    extraPayment,
    totalMonthlyPayment: monthlyPayment + extraPayment,
    totalPayments: Math.round(totalPayments * 100) / 100,
    totalInterest: Math.round(totalInterest * 100) / 100,
    payoffMonths: month,
    monthsSaved,
    interestSaved: Math.round(interestSaved * 100) / 100,
    params
  };
}

/**
 * Generate year-by-year loan summary from amortization schedule
 * Useful for high-level understanding of loan paydown over time
 * 
 * @param {Object} loan - Loan calculation from calculateLoan()
 * @returns {Array} Year-by-year summary showing principal paid, interest paid, remaining balance
 */
export function getYearSummary(loan) {
  const { schedule } = loan;
  const years = new Map();
  
  for (const entry of schedule) {
    const year = Math.ceil(entry.month / 12);
    if (!years.has(year)) {
      years.set(year, {
        year,
        principalPaid: 0,
        interestPaid: 0,
        balance: 0,
        paymentsCount: 0
      });
    }
    
    const yearData = years.get(year);
    yearData.principalPaid += entry.principal;
    yearData.interestPaid += entry.interest;
    yearData.balance = entry.balance;
    yearData.paymentsCount++;
  }
  
  return Array.from(years.values()).map(y => ({
    ...y,
    principalPaid: Math.round(y.principalPaid * 100) / 100,
    interestPaid: Math.round(y.interestPaid * 100) / 100,
    balance: Math.round(y.balance * 100) / 100
  }));
}

/**
 * Calculate loan payoff timeline showing key milestones
 * @param {Object} loan - Loan calculation from calculateLoan()
 * @returns {Object} Key milestones (25%, 50%, 75% payoff dates and amounts)
 */
export function getLoanMilestones(loan) {
  const { schedule, totalInterest } = loan;
  const milestones = {
    start: { month: 1, balance: schedule[0]?.balance + schedule[0]?.principal },
    payoffQuarter: null,
    payoffHalf: null,
    payoffThreeQuarters: null,
    end: { month: schedule.length, balance: 0 }
  };
  
  const startBalance = milestones.start.balance;
  const principals = [0.25, 0.5, 0.75];
  
  for (const entry of schedule) {
    for (const principal of principals) {
      const threshold = startBalance * principal;
      const key = `payoff${Math.round(principal * 100)}`;
      if (!milestones[key] && startBalance - entry.balance >= threshold) {
        milestones[key] = {
          month: entry.month,
          balance: entry.balance,
          principalPaid: startBalance - entry.balance,
          interestPaidToDate: entry.totalInterestPaid,
          percentComplete: ((startBalance - entry.balance) / startBalance * 100).toFixed(1)
        };
      }
    }
  }
  
  milestones.totalInterest = totalInterest;
  return milestones;
}

/**
 * Export loan data in CSV format for use in simulations
 * @param {Object} loan - Loan calculation from calculateLoan()
 * @param {Object} options - Export options
 * @returns {string} CSV format amortization schedule
 */
export function exportLoanToCSV(loan, options = {}) {
  const { params } = loan;
  const year0 = options.year || new Date().getFullYear();
  
  let csv = `# Loan: ${params.type || "Loan"}\n`;
  csv += `# Principal: $${params.principal.toLocaleString()}\n`;
  csv += `# Rate: ${params.annualRate}% annual\n`;
  csv += `# Term: ${params.termMonths} months (${(params.termMonths / 12).toFixed(1)} years)\n`;
  csv += `# Monthly Payment: $${loan.monthlyPayment.toLocaleString()}\n`;
  csv += `# Total Interest: $${loan.totalInterest.toLocaleString()}\n\n`;
  csv += `year,month,payment,principal,interest,balance\n`;
  
  for (const entry of loan.schedule) {
    const absMonth = entry.month;
    const year = year0 + Math.floor((absMonth - 1) / 12);
    const month = ((absMonth - 1) % 12) + 1;
    csv += `${year},${month},${entry.payment.toFixed(2)},${entry.principal.toFixed(2)},${entry.interest.toFixed(2)},${entry.balance.toFixed(2)}\n`;
  }
  
  return csv;
}
