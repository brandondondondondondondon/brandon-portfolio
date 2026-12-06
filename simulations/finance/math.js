function inRange(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function calculateLoan({ principal, rate, months }) {
  if (!inRange(principal, 1, 100000000) || !inRange(rate, 0, 100) ||
      !Number.isInteger(months) || !inRange(months, 1, 600)) {
    throw new Error("Enter values within the indicated ranges; months must be a whole number.");
  }
  const monthlyRate = rate / 1200;
  const payment = monthlyRate === 0
    ? principal / months
    : principal * monthlyRate / -Math.expm1(-months * Math.log1p(monthlyRate));
  const points = [{ balance: principal, interest: 0, principalPaid: 0 }];
  for (let month = 1; month <= months; month++) {
    const remaining = months - month;
    const balance = monthlyRate === 0
      ? principal * remaining / months
      : payment * -Math.expm1(-remaining * Math.log1p(monthlyRate)) / monthlyRate;
    const interest = Math.max(0, payment * month - (principal - balance));
    points.push({ balance, interest, principalPaid: principal - balance });
  }
  const totalPaid = payment * months;
  return { payment, interest: Math.max(0, totalPaid - principal), totalPaid, points };
}

export function calculateRetirement({ initial, contribution, employer, gain, years }) {
  if (!inRange(initial, 0, 100000000) || !inRange(contribution, 0, 1000000) ||
      !inRange(employer, 0, 1000000) || !inRange(gain, 0, 30) ||
      !Number.isInteger(years) || !inRange(years, 1, 60)) {
    throw new Error("Enter values within the indicated ranges; years must be a whole number.");
  }
  const monthlyRate = Math.expm1(Math.log1p(gain / 100) / 12);
  let balance = initial;
  const points = [{ balance, contributed: initial, employee: 0, employer: 0, growth: 0 }];
  for (let month = 1; month <= years * 12; month++) {
    balance = balance * (1 + monthlyRate) + contribution + employer;
    const employee = contribution * month;
    const employerPaid = employer * month;
    const contributed = initial + employee + employerPaid;
    points.push({ balance, contributed, employee, employer: employerPaid, growth: balance - contributed });
  }
  const employeeTotal = contribution * years * 12;
  const employerTotal = employer * years * 12;
  const contributed = initial + employeeTotal + employerTotal;
  return { balance, employeeTotal, employerTotal, contributed, growth: balance - contributed, points };
}
