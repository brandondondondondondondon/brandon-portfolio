import { accountDate } from "./account.js";
import { PROFILE_SAMPLE, PROFILE_HISTORICAL, parseProfileFiles, simulateProfiles } from "./profile.js";
import { appendFinanceBreakdown, appendFinanceChart } from "./ui.js";

const money = (value) => `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const percentageFormatter = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percentage = (value) => percentageFormatter.format(value);

class FinanceProfile extends HTMLElement {
  constructor() {
    super();
    this.generation = 0;
  }

  connectedCallback() {
    this.values = JSON.parse(this.getAttribute("values"));
    this.accepted = JSON.parse(this.getAttribute("accept"));
    this.status = document.createElement("p");
    this.status.setAttribute("aria-live", "polite");
    this.result = document.createElement("div");
    this.append(this.status, this.result);
    if (this.values.file !== "ask" && (!Array.isArray(this.values.file) || this.values.file.length)) {
      this.loadSample();
      return;
    }
    this.status.textContent = "Opening the profile file picker...";
    this.input = document.createElement("input");
    this.input.type = "file";
    this.input.hidden = true;
    this.input.multiple = true;
    this.input.accept = this.accepted.join(",");
    this.input.addEventListener("change", () => this.loadFiles());
    this.input.addEventListener("cancel", () => { this.status.textContent = "No profiles selected. Run the simulation again to choose files."; });
    this.append(this.input);
    try {
      if (navigator.userActivation?.isActive === false) throw new Error("The browser requires a user gesture to open the file picker.");
      if (typeof this.input.showPicker === "function") this.input.showPicker();
      else this.input.click();
    } catch (error) {
      console.error("Unable to open profile file picker:", error);
      this.status.setAttribute("role", "alert");
      this.status.textContent = `Unable to open the file picker: ${error.message} Run the simulation again to retry.`;
    }
  }

  disconnectedCallback() { this.generation++; }

  async loadFiles() {
    const files = Array.from(this.input.files);
    if (!files.length) return;
    await this.load(async () => {
      if (files.length > 20) throw new Error("Choose at most 20 profiles.");
      return Promise.all(files.map(async (file) => {
        if (!this.accepted.some((extension) => file.name.toLowerCase().endsWith(extension))) throw new Error(`Unsupported file: ${file.name}.`);
        if (file.size > 5 * 1024 * 1024) throw new Error(`${file.name}: file must be 5 MB or smaller.`);
        return { name: file.name, text: await file.text() };
      }));
    }, "Reading profiles locally...", "Profiles analyzed locally.");
  }

  async loadSample() {
    await this.load(async () => {
      const files = Array.isArray(this.values.file) ? this.values.file : [this.values.file];
      const results = [];
      for (const file of files) {
        if (file === "ask") continue;
        const response = await fetch(new URL(file, document.baseURI));
        if (!response.ok) throw new Error(`Unable to load bundled profile ${file} (HTTP ${response.status}).`);
        results.push({ name: file, text: await response.text() });
      }
      if (!results.length) throw new Error("No bundled profiles available.");
      return results;
    }, "Loading bundled profile...", Array.isArray(this.values.file) && this.values.file.length > 1 ? "Bundled profiles analyzed." : "Bundled profile analyzed.");
  }

  async load(read, loading, success) {
    const generation = ++this.generation;
    this.status.textContent = loading;
    this.status.removeAttribute("role");
    this.result.replaceChildren();
    try {
      const files = await read();
      if (!this.isConnected || generation !== this.generation) return;
      if (files.some((file) => file.text.length > 5 * 1024 * 1024)) throw new Error("Each profile must be 5 MB or smaller.");
      const simulation = simulateProfiles(parseProfileFiles(files), this.values);
      const start = accountDate(simulation.points[0].serial), end = accountDate(simulation.points.at(-1).serial);
      const firstYear = simulation.points[Math.min(11, simulation.points.length - 1)];
      const summaryText = `Profile simulation: ${start} to ${end} (${simulation.points.length} months), seed ${this.values.seed}. Illustrative estimates, not financial advice.`;
      this.status.textContent = success;
      if (this.getAttribute("output") !== "animation") {
        const summary = document.createElement("p");
        summary.textContent = summaryText;
        const table = document.createElement("table");
        const caption = document.createElement("caption");
        caption.textContent = "Property values and cumulative changes";
        table.append(caption);
        const header = document.createElement("tr");
        for (const label of ["Property", "Initial value", `First year (${accountDate(firstYear.serial)})`, "Final value", "Total contributions", "Total increases", "Total decreases"]) {
          const cell = document.createElement("th");
          cell.textContent = label;
          cell.setAttribute("scope", "col");
          header.append(cell);
        }
        table.append(header);
        for (const [name, value] of Object.entries(simulation.state)) {
          const row = document.createElement("tr");
          const format = simulation.types[name] === "percentage" ? percentage : money;
          for (const text of [name, format(simulation.initial[name]), format(simulation.firstYear[name]), format(value), format(simulation.totalContributions[name]), format(simulation.totals[name].added), format(simulation.totals[name].removed)]) {
            const cell = document.createElement("td");
            cell.textContent = text;
            row.append(cell);
          }
          table.append(row);
        }
        this.result.append(summary, table);
      }
      if (this.getAttribute("output") !== "summary") {
        if (simulation.monthly.length) {
          const format = simulation.types[simulation.monthly[0].name] === "percentage" ? percentage : money;
          appendFinanceBreakdown(this.result, simulation.monthly, start, { size: this.getAttribute("size") }, format);
        }
        for (const type of ["monetary", "percentage"]) {
          const items = simulation.breakdown.filter(({ name }) => simulation.types[name] === type);
          if (!items.length) continue;
          appendFinanceBreakdown(this.result, items, start, {
            size: this.getAttribute("size"),
            title: `Pay-period dependencies (${type})`,
            note: "Pay-period-end snapshots; amounts may overlap or cover different periods."
          }, type === "percentage" ? percentage : money);
        }
        if (simulation.breakdown.length) {
          const monetaryNames = Object.keys(simulation.types).filter((name) => simulation.types[name] === "monetary");
          const incomeIndex = monetaryNames.indexOf("income");
          const takeHomeIndex = monetaryNames.indexOf("take_home_pay");
          if (incomeIndex >= 0 && takeHomeIndex >= 0) {
            const excluded = new Set(["taxable_pay", "payroll_fica_wages"]);
            const annualItems = [];
            
            // Add gross income at the top (firstYear values are already annual totals)
            if (simulation.firstYear["income"] !== undefined) {
              annualItems.push({ name: "Gross Income (annual)", value: simulation.firstYear["income"] ?? 0 });
            }
            
            // Add deductions and contributions between income and take_home_pay
            annualItems.push(...monetaryNames.slice(incomeIndex + 1, takeHomeIndex)
              .filter((name) => !excluded.has(name))
              .map((name) => ({
                name,
                value: simulation.firstYear[name] ?? 0
              })));
            
            // Add gross take-home pay (already annual from firstYear)
            if (simulation.firstYear["take_home_pay"] !== undefined) {
              annualItems.push({ name: "Gross Take-Home Pay (annual)", value: simulation.firstYear["take_home_pay"] ?? 0 });
            }
            
            if (annualItems.length) {
              appendFinanceBreakdown(this.result, annualItems, start, {
                size: this.getAttribute("size"),
                title: "Annual breakdown (sum over 12 months)",
                note: "Yearly totals of income, deductions and contributions."
              }, money);
            }
          }
        }
        if (simulation.checkins.length) {
          const checkinTable = document.createElement("table");
          const caption = document.createElement("caption");
          caption.textContent = `Checkpoints every ${this.values["checkin-interval"]} years`;
          checkinTable.append(caption);
          const header = document.createElement("tr");
          const yearHeader = document.createElement("th");
          yearHeader.textContent = "Year";
          yearHeader.setAttribute("scope", "col");
          header.append(yearHeader);
          for (const name of simulation.chart) {
            const th = document.createElement("th");
            th.textContent = name;
            th.setAttribute("scope", "col");
            header.append(th);
          }
          const headerLabels = [
            { text: "Annual salary", key: "annualSalary" },
            { text: "Est. annual tax", key: "estimatedAnnualTax" },
            { text: "Est. annual take home", key: "estimatedAnnualTakeHome" },
            { text: "Individual/paycheck", key: "individualContribution" },
            { text: "Employer/paycheck", key: "employerContribution" }
          ];
          for (const { text } of headerLabels) {
            const th = document.createElement("th");
            th.textContent = text;
            th.setAttribute("scope", "col");
            header.append(th);
          }
          checkinTable.append(header);
          for (const checkin of simulation.checkins) {
            const row = document.createElement("tr");
            const yearCell = document.createElement("td");
            yearCell.textContent = checkin.isFinal ? "Final" : `Year ${checkin.year}`;
            row.append(yearCell);
            for (const name of simulation.chart) {
              const cell = document.createElement("td");
              const format = simulation.types[name] === "percentage" ? percentage : money;
              const value = checkin.point[name] ?? 0;
              cell.textContent = format(value);
              row.append(cell);
            }
            for (const { key } of headerLabels) {
              const cell = document.createElement("td");
              cell.textContent = money(checkin[key]);
              row.append(cell);
            }
            checkinTable.append(row);
          }
          this.result.append(checkinTable);
        }
        for (const type of ["monetary", "percentage"]) {
          const names = simulation.chart.filter((name) => simulation.types[name] === type);
          if (!names.length) continue;
          appendFinanceChart(this.result, {
            label: type === "percentage" ? "Profile projection percentages" : "Profile projection",
            calculate: () => simulation,
            summary: () => summaryText,
            chart: {
              series: names.map((name) => [name, name]), start, end, time: "month",
              ...(type === "percentage" ? { formatTick: percentage } : {})
            }
          }, this.values, { size: this.getAttribute("size") });
        }
      }
    } catch (error) {
      if (!this.isConnected || generation !== this.generation) return;
      console.error("Profile simulation failed:", error);
      this.result.replaceChildren();
      this.status.setAttribute("role", "alert");
      this.status.textContent = `Unable to simulate profiles: ${error.message}`;
      if (this.input) this.input.value = "";
    }
  }
}

customElements.define("finance-profile", FinanceProfile);
