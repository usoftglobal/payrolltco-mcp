import {
  calculateEmployerPayrollTax,
  calculateTotalEmploymentCost,
  comparePayrollProviders,
  compareW2Vs1099,
  getStateSutaRates,
} from "./engine.js";

export const MCP_TOOLS = [
  {
    name: "calculate_employer_payroll_tax",
    description:
      "Calculate 2026 or 2027 US employer statutory payroll taxes (FICA Social Security with OASDI cap, Medicare, FUTA, State SUTA, employer PFML/SDI, and indicative Workers' Comp) for any of the 50 states + DC.",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", default: "CA", description: "2-letter US state code or full name (e.g. CA, TX, NY, WA, FL, DC)." },
        employees: { type: "number", default: 10 },
        avgSalaryUsd: { type: "number", default: 85000 },
        taxYear: { type: "number", enum: [2026, 2027], default: 2026 },
        includeWorkersComp: { type: "boolean", default: true },
        customSutaRatePct: { type: "number", description: "Optional custom experience-rated SUTA % (overrides state new-employer rate)." },
      },
      required: ["state", "avgSalaryUsd"],
    },
  },
  {
    name: "compare_payroll_providers",
    description:
      "Compare annual and Year-1 payroll SaaS TCO across Gusto, Rippling, ADP Run, Deel US Payroll, QuickBooks Payroll, Paychex Flex, OnPay, Square Payroll, and Justworks — exposing multi-state surcharges, W-2 per-form fees, setup fees, and HR/time add-ons.",
    inputSchema: {
      type: "object",
      properties: {
        employees: { type: "number", default: 15 },
        contractors: { type: "number", default: 3 },
        multiStateEnabled: { type: "boolean", default: false },
        extraStatesCount: { type: "number", default: 2 },
        includeBenefitsHrAddon: { type: "boolean", default: false },
        providers: {
          type: "array",
          items: { type: "string" },
          description: "Optional filter of vendor slugs (gusto, rippling, adp-run, deel, quickbooks-payroll, paychex-flex, onpay, square-payroll, justworks).",
        },
      },
      required: ["employees"],
    },
  },
  {
    name: "calculate_total_employment_cost",
    description:
      "Compute combined all-in US employer cost: W-2 gross wages + FICA/FUTA/SUTA/PFML taxes + Workers' Comp + employer benefits + Payroll SaaS software TCO (Gusto, Rippling, ADP, Deel, etc.).",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", default: "CA" },
        employees: { type: "number", default: 10 },
        contractors: { type: "number", default: 0 },
        avgSalaryUsd: { type: "number", default: 90000 },
        annualBenefitsPerEmployeeUsd: { type: "number", default: 7200 },
        payrollVendor: { type: "string", default: "gusto" },
        taxYear: { type: "number", enum: [2026, 2027], default: 2026 },
        multiStateEnabled: { type: "boolean", default: false },
        extraStatesCount: { type: "number", default: 1 },
        includeWorkersComp: { type: "boolean", default: true },
        includeBenefitsHrAddon: { type: "boolean", default: false },
      },
      required: ["state", "avgSalaryUsd"],
    },
  },
  {
    name: "compare_w2_vs_1099",
    description:
      "Compare the true all-in annual cost of a W-2 employee vs. a 1099 contractor in any US state and compute the exact break-even contractor hourly rate.",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", default: "CA" },
        w2BaseSalaryUsd: { type: "number", default: 90000 },
        employerBenefitsAnnualUsd: { type: "number", default: 7200 },
        payrollSoftwarePerEmpMonthlyUsd: { type: "number", default: 12 },
        contractorHourlyRateUsd: { type: "number", default: 60 },
        contractorAnnualHours: { type: "number", default: 1920 },
        taxYear: { type: "number", enum: [2026, 2027], default: 2026 },
        includeWorkersComp: { type: "boolean", default: true },
      },
      required: ["w2BaseSalaryUsd"],
    },
  },
  {
    name: "get_state_suta_rates",
    description:
      "Look up 2026/2027 SUTA wage base, new-employer SUTA rate, employer PFML/SDI rate, and state income tax flag for one US state or rank all 50 states + DC.",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", description: "Optional 2-letter US state code; omit to rank all 50 states + DC." },
        taxYear: { type: "number", enum: [2026, 2027], default: 2026 },
      },
    },
  },
];

export function dispatchToolCall(name, args = {}) {
  switch (name) {
    case "calculate_employer_payroll_tax":
      return calculateEmployerPayrollTax(args);
    case "compare_payroll_providers":
      return comparePayrollProviders(args);
    case "calculate_total_employment_cost":
      return calculateTotalEmploymentCost(args);
    case "compare_w2_vs_1099":
      return compareW2Vs1099(args);
    case "get_state_suta_rates":
      return getStateSutaRates(args);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
