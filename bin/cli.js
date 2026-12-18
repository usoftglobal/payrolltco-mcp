#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  calculateEmployerPayrollTax,
  calculateTotalEmploymentCost,
  comparePayrollProviders,
  compareW2Vs1099,
  getStateSutaRates,
} from "../src/engine.js";
import { startStdioMcpServer } from "../src/mcp-server.js";
import { MCP_TOOLS, dispatchToolCall } from "../src/tools.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8"));

function parseFlags(argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}

function asBool(v) {
  if (v === true) return true;
  if (typeof v === "string") return ["1", "true", "yes"].includes(v.toLowerCase());
  return false;
}

function formatTable(headers, rows) {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i] ?? "").length))
  );
  const line = (cols) => cols.map((c, i) => String(c ?? "").padEnd(widths[i])).join("  ");
  return [line(headers), widths.map((w) => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n");
}

function printHelp() {
  console.log(`${pkg.name} v${pkg.version} — US Employer Payroll Tax & SaaS TCO CLI & MCP Server
Backed by https://payrolltco.com/

Usage:
  payrolltco-mcp                              Start stdio MCP server (default)
  payrolltco-mcp mcp                          Start stdio MCP server
  payrolltco-mcp tax --state CA --salary 100000    Calculate FICA/FUTA/SUTA/PFML burden
  payrolltco-mcp vendors --employees 15       Compare Gusto/Rippling/ADP/Deel/QuickBooks/OnPay
  payrolltco-mcp total --state NY --employees 10   Combined employer tax + benefits + SaaS TCO
  payrolltco-mcp w2-vs-1099 --salary 95000    Compare W-2 vs 1099 contractor & break-even rate
  payrolltco-mcp suta [--state WA]            Look up 2026/2027 US SUTA wage bases & rates

Options:
  --state <code>        2-letter US state code (default: CA)
  --employees <n>       W-2 employee headcount (default: 10)
  --contractors <n>     1099 contractor count (default: 0)
  --salary <usd>        Average W-2 annual salary in USD (default: 85000)
  --benefits <usd>      Annual employer benefits per employee (default: 7200)
  --vendor <slug>       Payroll SaaS vendor (gusto, rippling, adp-run, deel, quickbooks-payroll, onpay, square-payroll, paychex-flex, justworks)
  --year <2026|2027>    Tax year (default: 2026)
  --multi-state         Enable multi-state payroll surcharges
  --extra-states <n>    Additional states beyond home state (default: 2)
  --benefits-hr         Include benefits admin & time-tracking add-ons
  --no-wc               Exclude indicative workers' compensation
  --contractor-rate <$> Hourly rate for 1099 contractor (default: 60)
  --hours <n>           Annual contractor hours (default: 1920)
  --json                Output machine-readable JSON
  --help, -h            Show help
  --version, -v         Show version
`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === "mcp" || args[0] === "serve" || args[0] === "--mcp") {
    startStdioMcpServer({
      name: pkg.name,
      version: pkg.version,
      tools: MCP_TOOLS,
      callTool: dispatchToolCall,
    });
    return;
  }

  if (args.includes("--help") || args.includes("-h") || args[0] === "help") {
    printHelp();
    return;
  }

  if (args.includes("--version") || args.includes("-v")) {
    console.log(pkg.version);
    return;
  }

  const cmd = args[0];
  const { flags, positionals } = parseFlags(args.slice(1));
  const wantJson = asBool(flags.json);

  try {
    if (cmd === "tax") {
      const result = calculateEmployerPayrollTax({
        state: flags.state || positionals[0] || "CA",
        employees: flags.employees !== undefined ? Number(flags.employees) : 10,
        avgSalaryUsd: flags.salary !== undefined ? Number(flags.salary) : 85000,
        taxYear: flags.year !== undefined ? Number(flags.year) : 2026,
        includeWorkersComp: !asBool(flags["no-wc"]),
        customSutaRatePct: flags["suta-rate"] !== undefined ? Number(flags["suta-rate"]) : null,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          `US Employer Payroll Tax [${result.stateName} (${result.stateCode}), ${result.taxYear}] — ${result.employees} W-2 @ $${result.avgSalaryUsd.toLocaleString("en-US")}`
        );
        console.log(`  Gross W-2 Payroll:      $${result.grossW2PayrollUsd.toLocaleString("en-US")}`);
        console.log(`  Social Security (6.2%): $${result.breakdownUsd.employerSocialSecurityUsd.toLocaleString("en-US")} (cap $${result.oasdiWageCapUsd.toLocaleString("en-US")})`);
        console.log(`  Medicare (1.45%):       $${result.breakdownUsd.employerMedicareUsd.toLocaleString("en-US")}`);
        console.log(`  FUTA (0.6% on $7k):     $${result.breakdownUsd.employerFutaUsd.toLocaleString("en-US")}`);
        console.log(`  State SUTA (${result.sutaRatePct}% on $${result.sutaWageBaseUsd.toLocaleString("en-US")}): $${result.breakdownUsd.employerSutaUsd.toLocaleString("en-US")}`);
        if (result.breakdownUsd.employerPfmlSdiUsd > 0) {
          console.log(`  Employer PFML/SDI:      $${result.breakdownUsd.employerPfmlSdiUsd.toLocaleString("en-US")}`);
        }
        if (result.breakdownUsd.workersCompUsd > 0) {
          console.log(`  Workers' Comp (est):    $${result.breakdownUsd.workersCompUsd.toLocaleString("en-US")}`);
        }
        console.log(`  Total Statutory Taxes:  $${result.totalEmployerTaxesUsd.toLocaleString("en-US")} (${result.taxBurdenPct}% of gross)`);
        console.log(`  Total Employer Cost:    $${result.totalAnnualEmployerCostUsd.toLocaleString("en-US")} ($${result.perEmployeeTotalCostUsd.toLocaleString("en-US")}/emp)`);
        console.log(`  Reference:              ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "vendors" || cmd === "compare") {
      const result = comparePayrollProviders({
        employees: flags.employees !== undefined ? Number(flags.employees) : 15,
        contractors: flags.contractors !== undefined ? Number(flags.contractors) : 3,
        multiStateEnabled: asBool(flags["multi-state"]),
        extraStatesCount: flags["extra-states"] !== undefined ? Number(flags["extra-states"]) : 2,
        includeBenefitsHrAddon: asBool(flags["benefits-hr"]),
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          `Payroll SaaS TCO — ${result.input.employees} W-2 + ${result.input.contractors} 1099${result.input.multiStateEnabled ? ` (+${result.input.extraStatesCount} extra states)` : ""}${result.input.includeBenefitsHrAddon ? " (+Benefits/Time)" : ""}`
        );
        console.log(
          formatTable(
            ["#", "Provider", "Tier", "Hidden/yr", "Setup", "Year 1 TCO", "Eff/worker/mo"],
            result.rankings.map((r) => [
              r.rank,
              r.name,
              r.tierName,
              `$${r.hiddenAddonsTotalUsd.toLocaleString("en-US")}`,
              `$${r.setupFeeYear1Usd}`,
              `$${r.year1TotalTcoUsd.toLocaleString("en-US")}`,
              `$${r.perWorkerMonthlyEffectiveUsd.toFixed(2)}`,
            ])
          )
        );
        console.log(`\nSource: ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "total") {
      const result = calculateTotalEmploymentCost({
        state: flags.state || "CA",
        employees: flags.employees !== undefined ? Number(flags.employees) : 10,
        contractors: flags.contractors !== undefined ? Number(flags.contractors) : 0,
        avgSalaryUsd: flags.salary !== undefined ? Number(flags.salary) : 90000,
        annualBenefitsPerEmployeeUsd: flags.benefits !== undefined ? Number(flags.benefits) : 7200,
        payrollVendor: flags.vendor || "gusto",
        taxYear: flags.year !== undefined ? Number(flags.year) : 2026,
        multiStateEnabled: asBool(flags["multi-state"]),
        extraStatesCount: flags["extra-states"] !== undefined ? Number(flags["extra-states"]) : 1,
        includeWorkersComp: !asBool(flags["no-wc"]),
        includeBenefitsHrAddon: asBool(flags["benefits-hr"]),
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`All-In US Employment Cost [${result.stateCode}, ${result.taxYear}] — ${result.employees} W-2 via ${result.payrollSoftwareVendor}`);
        console.log(`  Gross W-2 Payroll:     $${result.grossW2PayrollUsd.toLocaleString("en-US")}`);
        console.log(`  Employer Taxes:        $${result.employerTaxesUsd.toLocaleString("en-US")}`);
        console.log(`  Workers' Comp:         $${result.workersCompUsd.toLocaleString("en-US")}`);
        console.log(`  Employer Benefits:     $${result.employerBenefitsAnnualUsd.toLocaleString("en-US")}`);
        console.log(`  Payroll SaaS (Yr 1):   $${result.payrollSoftwareYear1Usd.toLocaleString("en-US")} (${result.payrollSoftwareTier})`);
        console.log(`  All-In Annual Total:   $${result.allInAnnualEmploymentCostUsd.toLocaleString("en-US")} (${result.allInBurdenMultiplier}x gross)`);
        console.log(`  All-In / Employee /yr: $${result.allInPerEmployeeAnnualUsd.toLocaleString("en-US")}`);
        console.log(`  Source:                ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "w2-vs-1099") {
      const result = compareW2Vs1099({
        state: flags.state || "CA",
        w2BaseSalaryUsd: flags.salary !== undefined ? Number(flags.salary) : 90000,
        employerBenefitsAnnualUsd: flags.benefits !== undefined ? Number(flags.benefits) : 7200,
        contractorHourlyRateUsd: flags["contractor-rate"] !== undefined ? Number(flags["contractor-rate"]) : 60,
        contractorAnnualHours: flags.hours !== undefined ? Number(flags.hours) : 1920,
        taxYear: flags.year !== undefined ? Number(flags.year) : 2026,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`W-2 vs. 1099 Cost Comparison [${result.stateCode}, ${result.taxYear}]`);
        console.log(`  W-2 Total Annual Cost:  $${result.w2TotalAnnualCostUsd.toLocaleString("en-US")} ($${result.w2EffectiveHourlyUsd}/hr)`);
        console.log(`  1099 Total Annual Cost: $${result.contractorTotalAnnualCostUsd.toLocaleString("en-US")} ($${result.contractorEffectiveHourlyUsd}/hr)`);
        console.log(`  Cheaper Option:         ${result.cheaperOption.toUpperCase()} (Break-even 1099 rate: $${result.breakEvenContractorHourlyRateUsd}/hr)`);
        console.log(`  Source:                 ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "suta") {
      const result = getStateSutaRates({
        state: flags.state || positionals[0],
        taxYear: flags.year !== undefined ? Number(flags.year) : 2026,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else if (result.state) {
        const s = result.state;
        console.log(`${s.name} (${s.code}) SUTA & Payroll Rules (${result.taxYear})`);
        console.log(`  SUTA Wage Base:        $${s.activeSutaWageBaseUsd.toLocaleString("en-US")}`);
        console.log(`  New-Employer Rate:     ${s.sutaNewEmployerRatePct}% (max $${s.newEmployerMaxSutaPerEmployeeUsd}/emp/yr)`);
        console.log(`  Employer PFML/SDI:     ${s.employerPfmlSdiRatePct}%`);
        console.log(`  State Income Tax:      ${s.hasStateIncomeTax ? "Yes" : "No"}`);
        console.log(`  Source:                ${result.sourceUrl}`);
      } else {
        console.log(`Top 10 Highest New-Employer SUTA Cost States (${result.taxYear})`);
        console.log(
          formatTable(
            ["State", "Wage Base", "New-Emp Rate", "Max SUTA/Emp/yr", "Employer PFML"],
            result.states.slice(0, 10).map((s) => [
              `${s.code} (${s.name})`,
              `$${s.sutaWageBaseUsd.toLocaleString("en-US")}`,
              `${s.sutaNewEmployerRatePct}%`,
              `$${s.newEmployerMaxSutaPerEmployeeUsd.toFixed(2)}`,
              `${s.employerPfmlSdiRatePct}%`,
            ])
          )
        );
        console.log(`\nAll 50 states + DC: ${result.sourceUrl}`);
      }
      return;
    }

    console.error(`Unknown command: ${cmd}. Run "payrolltco-mcp --help" for usage.`);
    process.exit(1);
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

main();
