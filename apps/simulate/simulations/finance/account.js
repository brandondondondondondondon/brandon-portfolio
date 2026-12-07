export const ACCOUNT_SCENARIOS = Object.freeze({
  "samples/finance/savings.csv": { type: "deposit", title: "Savings", description: "Illustrative savings: $5,000 starting balance, $250 monthly deposits, approximately 4% effective annual return." },
  "samples/finance/cd.csv": { type: "deposit", title: "Certificate of deposit", description: "Illustrative CD: $10,000 starting balance and approximately 5% effective annual return; maturity and renewal are not modeled." },
  "samples/finance/401k.csv": { type: "investment", title: "401(k)", description: "Illustrative 401(k): $20,000 starting balance, $500 employee and $250 employer monthly contributions, with varying returns." },
  "samples/finance/401k-career.csv": { type: "investment", title: "401(k) with raises", description: "Illustrative 401(k): $25,000 starting balance, contributions and employer match increase yearly, and monthly returns vary." },
  "samples/finance/mortgage.csv": { type: "debt", title: "Home mortgage", description: "Illustrative fixed-rate mortgage: $360,000 initial principal, 6.5% nominal annual interest and 30-year principal-and-interest payments. Taxes, insurance, and escrow are excluded." },
  "samples/finance/auto-loan.csv": { type: "debt", title: "Car loan", description: "Illustrative car loan: $30,000 initial principal, 7.5% nominal annual interest and 72 monthly payments. Taxes, insurance, and fees are excluded." },
  "samples/finance/credit-card.csv": { type: "debt", title: "Credit card", description: "Illustrative credit card: $4,200 starting balance, 24.99% nominal annual interest, varying new charges and payments; actual card interest and minimum payments may use different rules." }
});
export const ACCOUNT_SAMPLES = Object.freeze(Object.keys(ACCOUNT_SCENARIOS));
export const ACCOUNT_TYPES = Object.freeze(["auto", "generic", "investment", "deposit", "debt"]);

export function accountContext(file, requestedType) {
  const scenario = Object.hasOwn(ACCOUNT_SCENARIOS, file) ? ACCOUNT_SCENARIOS[file] : null;
  const type = requestedType === "auto" ? scenario?.type ?? "generic" : requestedType;
  if (!ACCOUNT_TYPES.includes(requestedType) || type === "auto") throw new Error("Invalid account type.");
  return { type, scenario };
}

export function parseTable(text) {
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delimiter = firstLine.includes("\t") ? "\t" : ",";
  const rows = [];
  let row = [], field = "", quoted = false, closed = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else {
        field += char;
      }
    } else if (char === '"' && !field.trim() && !closed) {
      field = "";
      quoted = true;
    } else if (char === delimiter || char === "\n" || char === "\r") {
      row.push(field.trim());
      field = "";
      closed = false;
      if (char !== delimiter) {
        rows.push(row);
        row = [];
        if (char === "\r" && text[index + 1] === "\n") index++;
      }
    } else if (char === '"' || (closed && !/\s/.test(char))) {
      throw new Error("Invalid CSV quoting.");
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error("Unclosed quoted CSV field.");
  if (field || row.length) rows.push([...row, field.trim()]);
  while (rows.length && rows.at(-1).length === 1 && rows.at(-1)[0] === "") rows.pop();
  return rows;
}

function amount(raw, row, name) {
  if (!/^\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(raw)) {
    throw new Error(`Row ${row}: ${name} must be a non-negative number; quote amounts containing commas in CSV.`);
  }
  const value = Number(raw.replace(/[$,]/g, ""));
  if (!Number.isFinite(value)) throw new Error(`Row ${row}: ${name} is too large.`);
  return value;
}

export function parseAccount(text) {
  const rows = parseTable(text.replace(/^\uFEFF/, ""));
  if (rows.length < 2) throw new Error("The file must have a header and at least one monthly row.");
  if (rows.length > 1201) throw new Error("The file may contain at most 1200 monthly rows.");
  const headers = rows[0].map((header) => header.trim().toLowerCase().replace(/[\s_]+/g, "-"));
  if (new Set(headers).size !== headers.length) throw new Error("Column names must be unique.");
  const required = ["year", "month", "balance"];
  const columns = Object.fromEntries(required.map((name) => [name, headers.indexOf(name)]));
  if (required.some((name) => columns[name] === -1)) throw new Error("The file needs year, month, and balance columns.");
  const contributions = headers.flatMap((name, index) => /^contributions?(?:-.+)?$/.test(name) ? [index] : []);
  const withdrawals = headers.flatMap((name, index) => /^withdrawals?(?:-.+)?$/.test(name) ? [index] : []);
  if (!contributions.length || !withdrawals.length) {
    throw new Error("The file needs contribution and withdrawal columns (including zero values).");
  }
  return rows.slice(1).map((row, index) => {
    const number = index + 2;
    if (row.length !== headers.length) throw new Error(`Row ${number}: expected ${headers.length} columns; quote amounts containing commas in CSV.`);
    const year = Number(row[columns.year]);
    const month = Number(row[columns.month]);
    if (!/^\d{4}$/.test(row[columns.year]) || year < 1 ||
        !/^\d{1,2}$/.test(row[columns.month]) || month < 1 || month > 12) {
      throw new Error(`Row ${number}: use a four-digit year and month 1 to 12.`);
    }
    const serial = year * 12 + month - 1;
    if (index && serial !== Number(rows[index][columns.year]) * 12 + Number(rows[index][columns.month])) {
      throw new Error(`Row ${number}: months must be consecutive and in chronological order.`);
    }
    const details = (indexes) => Object.fromEntries(indexes.map((column) =>
      [headers[column], amount(row[column], number, headers[column])]
    ));
    const contributionDetails = details(contributions);
    const withdrawalDetails = details(withdrawals);
    const total = (values) => Object.values(values).reduce((sum, value) => sum + value, 0);
    const entry = {
      year, month, serial,
      contributions: total(contributionDetails),
      withdrawals: total(withdrawalDetails),
      contributionDetails, withdrawalDetails,
      balance: amount(row[columns.balance], number, "balance")
    };
    if (!Number.isFinite(entry.contributions) || !Number.isFinite(entry.withdrawals)) {
      throw new Error(`Row ${number}: combined amounts are too large.`);
    }
    return entry;
  });
}

export function validateAccountOptions(values) {
  if (!Number.isInteger(values["project-to"]) || values["project-to"] < 1 || values["project-to"] > 1200 ||
      !Number.isInteger(values.window) || values.window < 0 || values.window > 1200) {
    throw new Error("Project-to and window must be whole months within the indicated ranges.");
  }
}

export function equivalentAnnualRates(monthlyReturn) {
  if (!Number.isFinite(monthlyReturn) || monthlyReturn < -1) {
    throw new Error("Monthly return must be finite and at least -100%.");
  }
  const logMonthlyGrowth = Math.log1p(monthlyReturn);
  return {
    effective: Math.expm1(logMonthlyGrowth * 12),
    daily: Math.expm1(logMonthlyGrowth * 12 / 365) * 365,
    monthly: monthlyReturn * 12,
    quarterly: Math.expm1(logMonthlyGrowth * 3) * 4
  };
}

export function projectAccount(history, values) {
  validateAccountOptions(values);
  const futureMonths = values["project-to"];
  const window = values.window || history.length;
  if (!history.length) throw new Error("Account history must contain at least one month.");
  if (window > history.length) throw new Error("Window cannot exceed the number of historical months.");
  const start = history.length - window;
  const contributionNames = Object.keys(history[0].contributionDetails);
  const withdrawalNames = Object.keys(history[0].withdrawalDetails);
  const flowNames = [...contributionNames, ...withdrawalNames];
  const averageFlows = Object.fromEntries(flowNames.map((name) => [name, 0]));
  let contributions = 0, withdrawals = 0, returnSum = 0, returnCount = 0;
  for (let index = start; index < history.length; index++) {
    const row = history[index];
    contributions += row.contributions;
    withdrawals += row.withdrawals;
    for (const [name, value] of Object.entries({ ...row.contributionDetails, ...row.withdrawalDetails })) {
      averageFlows[name] += value / window;
    }
    if (index === 0) continue;
    const previous = history[index - 1].balance;
    const beforeFlow = row.balance - row.contributions + row.withdrawals;
    if (!Number.isFinite(beforeFlow)) throw new Error(`Row ${index + 2}: cash flows are too large to calculate a return.`);
    if (beforeFlow < -0.005) throw new Error(`Row ${index + 2}: balance and cash flows imply a negative pre-flow balance.`);
    if (previous === 0) {
      if (Math.abs(beforeFlow) > 0.005) throw new Error(`Row ${index + 2}: cannot infer a return from a zero previous balance.`);
      continue;
    }
    returnSum += Math.max(0, beforeFlow) / previous - 1;
    returnCount++;
  }
  const monthlyContributions = contributions / window;
  const monthlyWithdrawals = withdrawals / window;
  const monthlyReturn = returnCount ? returnSum / returnCount : null;
  const historicalContributions = history.reduce((total, row) => total + row.contributions, 0);
  const historicalWithdrawals = history.reduce((total, row) => total + row.withdrawals, 0);
  if (!Number.isFinite(monthlyContributions) || !Number.isFinite(monthlyWithdrawals) ||
      (monthlyReturn !== null && !Number.isFinite(monthlyReturn)) ||
      !Number.isFinite(historicalContributions) || !Number.isFinite(historicalWithdrawals)) {
    throw new Error("Account amounts are too large to calculate a projection.");
  }
  if (monthlyReturn === null) {
    throw new Error("Cannot project without an inferable monthly return; provide at least two months with a positive prior balance.");
  }
  const totals = Object.fromEntries(flowNames.map((name) => [name, 0]));
  let cumulativeGrowth = 0;
  const flowFields = () => Object.fromEntries(flowNames.map((name) => [`flow:${name}`, totals[name]]));
  const points = history.map((row, index) => {
    for (const [name, value] of Object.entries({ ...row.contributionDetails, ...row.withdrawalDetails })) totals[name] += value;
    if (index > 0) cumulativeGrowth += row.balance - history[index - 1].balance - row.contributions + row.withdrawals;
    return { serial: row.serial, historical: row.balance, projected: null, balance: row.balance, growth: cumulativeGrowth, ...flowFields() };
  });
  points.at(-1).projected = history.at(-1).balance;
  let balance = history.at(-1).balance;
  let projectedWithdrawals = 0, cappedMonths = 0;
  for (let month = history.length; month < history.length + futureMonths; month++) {
    const growth = balance * monthlyReturn;
    const available = balance + growth + monthlyContributions;
    if (!Number.isFinite(available)) throw new Error(`Projected balance is too large at month ${month + 1}.`);
    const paid = Math.min(monthlyWithdrawals, Math.max(0, available));
    if (paid < monthlyWithdrawals - 0.000001) cappedMonths++;
    for (const name of contributionNames) totals[name] += averageFlows[name];
    for (const name of withdrawalNames) totals[name] += monthlyWithdrawals ? paid * (averageFlows[name] / monthlyWithdrawals) : 0;
    projectedWithdrawals += paid;
    cumulativeGrowth += growth;
    balance = Math.max(0, available - paid);
    points.push({ serial: history[0].serial + month, historical: null, projected: balance, balance, growth: cumulativeGrowth, ...flowFields() });
  }
  const projectedContributions = monthlyContributions * futureMonths;
  const projectedGrowth = balance - history.at(-1).balance - projectedContributions + projectedWithdrawals;
  if (![projectedContributions, projectedWithdrawals, projectedGrowth, cumulativeGrowth, ...Object.values(totals)].every(Number.isFinite)) {
    throw new Error("Projected cash flows are too large to calculate.");
  }
  return {
    points, window, monthlyContributions, monthlyWithdrawals, monthlyReturn, returnCount,
    historicalContributions, historicalWithdrawals,
    balance, futureMonths, projectedContributions, projectedWithdrawals, projectedGrowth, cappedMonths,
    historicalGrowth: points[history.length - 1].growth,
    contributionNames, withdrawalNames
  };
}

export function accountDate(serial) {
  return `${String(Math.floor(serial / 12)).padStart(4, "0")}-${String(serial % 12 + 1).padStart(2, "0")}`;
}
