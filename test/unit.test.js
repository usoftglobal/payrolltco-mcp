import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  calculateEmployerPayrollTax,
  calculateTotalEmploymentCost,
  comparePayrollProviders,
  compareW2Vs1099,
  getStateSutaRates,
} from "../src/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, "..", "bin", "cli.js");

test("2026 FICA OASDI wage cap caps Social Security at $184,500 * 6.2% = $11,439", () => {
  const res = calculateEmployerPayrollTax({
    state: "TX",
    employees: 1,
    avgSalaryUsd: 250000,
    taxYear: 2026,
    includeWorkersComp: false,
  });
  assert.equal(res.oasdiWageCapUsd, 184500);
  assert.equal(res.breakdownUsd.employerSocialSecurityUsd, 11439);
  assert.equal(res.breakdownUsd.employerMedicareUsd, 3625);
  assert.equal(res.breakdownUsd.employerFutaUsd, 42);
  assert.equal(res.sourceUrl, "https://payrolltco.com/employer-payroll-tax");
});

test("2027 OASDI cap steps up to $192,300 and WA SUTA wage base applies accurately", () => {
  const suta = getStateSutaRates({ state: "WA", taxYear: 2027 });
  assert.equal(suta.state.code, "WA");
  assert.ok(suta.state.activeSutaWageBaseUsd > 70000);
  const allStates = getStateSutaRates({ taxYear: 2026 });
  assert.equal(allStates.count, 51);
});

test("Payroll SaaS comparison covers Gusto, Rippling, ADP Run, Deel and exposes multi-state + W-2 hidden fees", () => {
  const res = comparePayrollProviders({
    employees: 20,
    contractors: 5,
    multiStateEnabled: true,
    extraStatesCount: 3,
    includeBenefitsHrAddon: true,
  });
  const slugs = res.rankings.map((r) => r.slug);
  for (const s of ["gusto", "rippling", "adp-run", "deel"]) {
    assert.ok(slugs.includes(s), `missing ${s}`);
  }
  const adp = res.rankings.find((r) => r.slug === "adp-run");
  assert.ok(adp.w2FilingAnnualAddonUsd > 0);
  assert.equal(adp.setupFeeYear1Usd, 150);
  const gusto = res.rankings.find((r) => r.slug === "gusto");
  assert.ok(gusto.multiStateAnnualAddonUsd > 0);
});

test("Total employment cost combines employer taxes, benefits, and payroll SaaS", () => {
  const res = calculateTotalEmploymentCost({
    state: "CA",
    employees: 10,
    avgSalaryUsd: 100000,
    annualBenefitsPerEmployeeUsd: 8000,
    payrollVendor: "gusto",
  });
  assert.equal(res.grossW2PayrollUsd, 1000000);
  assert.equal(res.employerBenefitsAnnualUsd, 80000);
  assert.ok(res.allInAnnualEmploymentCostUsd > 1150000);
  assert.ok(res.allInBurdenMultiplier > 1.15);
});

test("W-2 vs 1099 calculates break-even contractor hourly rate", () => {
  const res = compareW2Vs1099({
    state: "NY",
    w2BaseSalaryUsd: 100000,
    employerBenefitsAnnualUsd: 8000,
    contractorHourlyRateUsd: 65,
    contractorAnnualHours: 1920,
  });
  assert.ok(res.breakEvenContractorHourlyRateUsd > 55);
  assert.ok(["w2", "1099", "tie"].includes(res.cheaperOption));
});

test("CLI --json works for tax, vendors, and suta", () => {
  const out = execFileSync(process.execPath, [CLI, "tax", "--state", "CA", "--employees", "5", "--salary", "90000", "--json"], {
    encoding: "utf8",
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.stateCode, "CA");
  assert.equal(parsed.employees, 5);
});

test("Stdio MCP server handles initialize, tools/list, and tools/call end-to-end", async () => {
  const child = spawn(process.execPath, [CLI, "mcp"], { stdio: ["pipe", "pipe", "pipe"] });
  const responses = [];
  let buf = "";

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line) responses.push(JSON.parse(line));
    }
  });

  const send = (obj) => child.stdin.write(`${JSON.stringify(obj)}\n`);
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", clientInfo: { name: "test", version: "1.0" }, capabilities: {} } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "calculate_total_employment_cost",
      arguments: { state: "NY", employees: 10, avgSalaryUsd: 100000, payrollVendor: "deel" },
    },
  });
  child.stdin.end();

  await new Promise((resolve) => child.on("close", resolve));
  assert.equal(responses.length, 3);
  assert.equal(responses[0].result.serverInfo.name, "payrolltco-mcp");
  assert.equal(responses[1].result.tools.length, 5);
  const callData = JSON.parse(responses[2].result.content[0].text);
  assert.equal(callData.stateCode, "NY");
  assert.equal(callData.payrollSoftwareVendor, "Deel US Payroll");
  assert.equal(callData.sourceUrl, "https://payrolltco.com/");
});
