import { calculateProjectile, projectileAtTime } from "./simulations/physics/math.js";
import { sortTrace } from "./simulations/computation/sort.js";
import { calculateLoan, calculateRetirement } from "./simulations/finance/math.js";
import { ACCOUNT_SAMPLES, ACCOUNT_TYPES, validateAccountOptions } from "./simulations/finance/account.js";
import { PROFILE_SAMPLE, PROFILE_HISTORICAL, PROFILE_PROJECTION, validateProfileOptions } from "./simulations/finance/profile.js";

const money = (value) => `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function sorting(label, algorithm) {
  return {
    label,
    project: "apps/simulate/simulations/computation/sorting.js",
    parameters: { values: "number-list" },
    description: `${label} sorts integers in ascending order.`,
    calculate: ({ values }) => sortTrace(algorithm, values),
    variables: (values) => ({ ...values, algorithm }),
    summary(values, options) {
      const { sorted, comparisons, swaps } = this.calculate(values);
      return `${label}: ${values.values.join(", ")}\nSorted: ${sorted.join(", ")}\nComparisons: ${comparisons} | Swaps: ${swaps}\nPlayback cap: ${options["max-duration"]} seconds.`;
    }
  };
}

export const SIMULATIONS = {
  projectile: {
    label: "Projectile",
    project: "apps/simulate/simulations/physics/projectile.js",
    parameters: { speed: "number", angle: "number", height: "number", gravity: "number" },
    description: "Projectile motion assumes level ground and no air resistance.",
    calculate: calculateProjectile,
    summary(values, options) {
      const { vx, vy, range, pathLength, flightTime, maxHeight } = this.calculate(values);
      const impact = projectileAtTime({ vx, vy, initialHeight: values.height, gravity: values.gravity }, flightTime);
      return `Projectile: speed ${values.speed} m/s, angle ${values.angle} degrees, height ${values.height} m, gravity ${values.gravity} m/s²\nHorizontal distance: ${range.toFixed(2)} m | Path length: ${pathLength.toFixed(2)} m\nFlight time: ${flightTime.toFixed(2)} s | Maximum height: ${maxHeight.toFixed(2)} m | Impact speed: ${impact.speed.toFixed(2)} m/s\nLevel ground; no air resistance. Playback cap: ${options["max-duration"]} seconds.`;
    }
  },
  "audio-profile": {
    label: "Audio profile",
    renderer: "audio",
    parameters: { audio: "file" },
    fileExtensions: { audio: [".wav", ".mp3"] },
    description: "Analyzes a local audio file without playing it; the app does not upload the file."
  },
  "finance-account": {
    label: "Account projection",
    renderer: "account",
    parameters: { file: "file", "project-to": "number", window: "number", "account-type": "choice" },
    fileExtensions: { file: [".csv", ".tsv"] },
    fileChoices: { file: ["ask", ...ACCOUNT_SAMPLES] },
    parameterChoices: { "account-type": ACCOUNT_TYPES },
    calculate: validateAccountOptions,
    description: "Reads a bundled sample or a locally selected account file. Project-to adds future months after history; window 0 uses all history. Estimates use average monthly cash flows and implied returns, not a guarantee. Monthly balances cannot identify the stated rate or compounding frequency."
  },
  "finance-profile": {
    label: "Financial profiles",
    renderer: "profile",
    parameters: { file: "file", year: "number", month: "number", months: "number", seed: "number", set: "text", chart: "text", "monthly-chart": "text", breakdown: "text", "breakdown-exclude": "text", "checkin-interval": "number" },
    fileExtensions: { file: [".csv", ".tsv"] },
    fileChoices: { file: ["ask", PROFILE_SAMPLE, PROFILE_HISTORICAL, PROFILE_PROJECTION] },
    calculate: validateProfileOptions,
    description: "Combines local behavior profiles or runs the bundled example. Chart selects projection properties; monthly-chart selects first-pay-period values or net changes; breakdown traces pay-period dependencies; checkin-interval shows snapshots every X years. Estimates are illustrative and not financial advice."
  },
  loan: {
    label: "Loan repayment",
    renderer: "finance",
    parameters: { principal: "number", rate: "number", months: "number" },
    description: "Fixed-rate loan with equal monthly payments. Excludes fees, taxes, insurance, and extra payments.",
    calculate: calculateLoan,
    chart: { series: [["balance", "Remaining balance"], ["principalPaid", "Principal paid"], ["interest", "Interest paid"]], time: "months" },
    summary(values) {
      const { payment, interest, totalPaid } = this.calculate(values);
      return `Loan: ${money(values.principal)} at ${values.rate}% annual interest for ${values.months} months\nMonthly payment: ${money(payment)} | Total interest: ${money(interest)} | Total paid: ${money(totalPaid)}\nFixed rate; monthly interest and payments. Excludes fees, taxes, insurance, and extra payments. Payments are estimates, not rounded each month.`;
    }
  },
  "401k": {
    label: "401(k) growth",
    renderer: "finance",
    parameters: { initial: "number", contribution: "number", employer: "number", gain: "number", years: "number" },
    description: "Projects a constant annual return with contributions at the end of each month; not a guarantee.",
    calculate: calculateRetirement,
    chart: { series: [["balance", "Projected balance"], ["employee", "Your contributions"], ["employer", "Employer contributions"], ["growth", "Investment growth"]], time: "months" },
    summary(values) {
      const { balance, employeeTotal, employerTotal, contributed, growth } = this.calculate(values);
      return `401(k): ${money(values.initial)} starting balance, ${money(values.contribution)}/month from you, ${money(values.employer)}/month from employer\n${values.years} years at ${values.gain}% effective annual return\nProjected balance: ${money(balance)} | Investment growth: ${money(growth)}\nYour contributions: ${money(employeeTotal)} | Employer contributions: ${money(employerTotal)} | Total including starting balance: ${money(contributed)}\nConstant return compounded monthly; contributions at month end. Excludes taxes, fees, inflation, contribution limits, and changing returns. Not a guarantee.`;
    }
  },
  bubble: sorting("Bubble sort", "bubble"),
  insertion: sorting("Insertion sort", "insertion"),
  selection: sorting("Selection sort", "selection")
};
