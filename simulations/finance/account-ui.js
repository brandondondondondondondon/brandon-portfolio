import { ACCOUNT_SAMPLES, accountContext, accountDate, equivalentAnnualRates, parseAccount, projectAccount } from "./account.js";
import { appendFinanceChart } from "./ui.js";

const money = (value) => `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const percent = (value) => Number.isFinite(value * 100) ? `${(value * 100).toFixed(2)}%` : "out of range";

function accountSummary(history, projection, context) {
  const first = history[0];
  const last = history.at(-1);
  const historicalPoint = projection.points[history.length - 1];
  const end = projection.points.at(-1);
  const rate = projection.monthlyReturn === null ? "unavailable" : percent(projection.monthlyReturn);
  const annualRates = projection.monthlyReturn === null ? null : equivalentAnnualRates(projection.monthlyReturn);
  const scenarios = annualRates
    ? `If this average repeats: effective annual rate ${percent(annualRates.effective)}
Equivalent nominal annual rates: daily (365 days) ${percent(annualRates.daily)} | monthly ${percent(annualRates.monthly)} | quarterly ${percent(annualRates.quarterly)} | annual ${percent(annualRates.effective)}`
    : "Equivalent annual rates: unavailable without a measurable return.";
  const breakdown = [...projection.contributionNames, ...projection.withdrawalNames]
    .map((name) => `${name}: ${money(historicalPoint[`flow:${name}`])} historical / ${money(end[`flow:${name}`])} total`)
    .join(" | ");
  const debt = context.type === "debt";
  const addLabel = debt ? "new borrowing" : "contributions";
  const removeLabel = debt ? "payments" : "withdrawals";
  const growthLabel = debt ? "interest / adjustments" : context.type === "investment" ? "investment gains / adjustments" : "growth / interest";
  let explanation;
  if (debt) {
    explanation = "Debt: new borrowing increases the outstanding balance; payments reduce it. In this monthly model, the payment must exceed new borrowing plus net interest and adjustments for the balance to fall. Actual interest, fees, and payment rules may differ.";
  } else if (context.type === "investment") {
    explanation = "Investment: contributions add money, while gains and losses change its value. Reinvested gains can compound, but market returns can be negative and past returns do not guarantee future results.";
  } else if (context.type === "deposit") {
    explanation = "Deposit: contributions add money and withdrawals reduce it. Interest left in the account can itself earn interest; account terms, rates, and crediting dates may vary.";
  } else {
    explanation = "Generic context: contributions increase the balance and withdrawals decrease it. Use --account-type debt, investment, or deposit for a context-specific explanation.";
  }
  return `Account context: ${context.type}${context.scenario ? ` | Sample: ${context.scenario.title}\n${context.scenario.description}` : ""}
${explanation}
History: ${accountDate(first.serial)} to ${accountDate(last.serial)} (${history.length} months) | Latest balance: ${money(last.balance)}
Historical ${addLabel}: ${money(projection.historicalContributions)} | ${removeLabel}: ${money(projection.historicalWithdrawals)}
${breakdown}
Historical net ${growthLabel} after first month: ${money(projection.historicalGrowth)}
Trend window: ${projection.window} months | Average monthly ${addLabel}: ${money(projection.monthlyContributions)} | ${removeLabel}: ${money(projection.monthlyWithdrawals)}
Average implied monthly return: ${rate} (${projection.returnCount} measurable months)
${scenarios}
Actual stated rate and compounding frequency cannot be determined from monthly balances.
Projected through ${accountDate(end.serial)} (${projection.points.length} total months; ${projection.futureMonths} projected)
Projected balance: ${money(projection.balance)} | Future ${addLabel}: ${money(projection.projectedContributions)} | Future ${removeLabel}: ${money(projection.projectedWithdrawals)} | Future net ${growthLabel}: ${money(projection.projectedGrowth)}
${projection.cappedMonths ? `${debt ? "Payments" : "Withdrawals"} capped to available balance in ${projection.cappedMonths} projected months.\n` : ""}Net change is the unexplained balance change after cash flows, including any fees or other adjustments. The first month's change is unknown.
Assumes constant arithmetic-average monthly returns and month-end cash flows. History cannot predict future returns. Projections exclude future taxes, fees, inflation, and contribution limits; not financial advice.`;
}

class AccountProfile extends HTMLElement {
  constructor() {
    super();
    this.generation = 0;
  }

  connectedCallback() {
    this.accepted = JSON.parse(this.getAttribute("accept"));
    this.values = JSON.parse(this.getAttribute("values"));
    this.status = document.createElement("p");
    this.status.setAttribute("aria-live", "polite");
    this.result = document.createElement("div");
    this.append(this.status, this.result);
    if (this.values.file !== "ask") {
      this.loadSample();
      return;
    }
    this.status.textContent = "Opening the account file picker...";
    this.input = document.createElement("input");
    this.input.type = "file";
    this.input.hidden = true;
    this.input.accept = this.accepted.join(",");
    this.input.addEventListener("change", () => this.loadFile());
    this.input.addEventListener("cancel", () => {
      this.status.textContent = "No file selected. Run the simulation again to choose a file.";
    });
    this.append(this.input);
    try {
      if (navigator.userActivation?.isActive === false) {
        throw new Error("The browser requires a user gesture to open the file picker.");
      }
      if (typeof this.input.showPicker === "function") this.input.showPicker();
      else this.input.click();
    } catch (error) {
      console.error("Unable to open account file picker:", error);
      this.status.setAttribute("role", "alert");
      this.status.textContent = `Unable to open the file picker: ${error.message} Run the simulation again to retry.`;
    }
  }

  disconnectedCallback() {
    this.generation++;
  }

  async loadFile() {
    const file = this.input.files[0];
    if (!file) return;
    await this.loadAccount(async () => {
      if (!this.accepted.some((extension) => file.name.toLowerCase().endsWith(extension))) {
        throw new Error(`Choose a ${this.accepted.join(" or ")} file.`);
      }
      if (file.size > 5 * 1024 * 1024) throw new Error("The file must be 5 MB or smaller.");
      return file.text();
    }, "Reading account history locally...", "Account history analyzed locally.");
  }

  async loadSample() {
    await this.loadAccount(async () => {
      if (!ACCOUNT_SAMPLES.includes(this.values.file)) throw new Error("Unknown bundled account sample.");
      const response = await fetch(new URL(this.values.file, document.baseURI));
      if (!response.ok) throw new Error(`Unable to load bundled sample (HTTP ${response.status}).`);
      return response.text();
    }, `Loading bundled sample ${this.values.file}...`, `Analyzed bundled sample ${this.values.file}.`);
  }

  async loadAccount(readText, loadingMessage, successMessage) {
    const generation = ++this.generation;
    this.result.replaceChildren();
    this.status.removeAttribute("role");
    this.status.textContent = loadingMessage;
    try {
      const text = await readText();
      if (!this.isConnected || generation !== this.generation) return;
      if (text.length > 5 * 1024 * 1024) throw new Error("The file must be 5 MB or smaller.");
      const history = parseAccount(text);
      const projection = projectAccount(history, this.values);
      const context = accountContext(this.values.file, this.values["account-type"]);
      const summaryText = accountSummary(history, projection, context);
      this.status.textContent = successMessage;
      if (this.getAttribute("output") !== "animation") {
        const summary = document.createElement("p");
        summary.textContent = summaryText;
        this.result.append(summary);
      }
      if (this.getAttribute("output") !== "summary") {
        appendFinanceChart(this.result, {
          label: "Account balance",
          calculate: () => projection,
          summary: () => summaryText,
          chart: {
            series: [
              ["balance", context.type === "debt" ? "Outstanding balance" : "Balance"],
              ...projection.contributionNames.map((name) => [`flow:${name}`, `${context.type === "debt" ? "Borrowing" : "Total"} ${name}`]),
              ...projection.withdrawalNames.map((name) => [`flow:${name}`, `${context.type === "debt" ? "Payments" : "Total"} ${name}`]),
              ["growth", context.type === "debt" ? "Interest / adjustments" : context.type === "investment" ? "Gains / adjustments" : "Net growth / interest"]
            ],
            historyLength: history.length,
            start: accountDate(projection.points[0].serial),
            end: accountDate(projection.points.at(-1).serial),
            time: "month"
          }
        }, this.values, { size: this.getAttribute("size") });
      }
    } catch (error) {
      if (!this.isConnected || generation !== this.generation) return;
      console.error("Account analysis failed:", error);
      this.result.replaceChildren();
      this.status.setAttribute("role", "alert");
      this.status.textContent = `Unable to analyze account: ${error.message}`;
      if (this.input) this.input.value = "";
    }
  }
}

customElements.define("account-profile", AccountProfile);
