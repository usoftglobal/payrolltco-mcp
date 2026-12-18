import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = JSON.parse(readFileSync(join(__dirname, "..", "data", "payroll.json"), "utf8"));

export const DATASET_VERSION = DATA.datasetVersion;
export const FEDERAL_RULES = DATA.federalRules;
export const STATES = DATA.states;
export const PROVIDERS = DATA.providers;

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function getState(codeOrName) {
  const q = String(codeOrName || "").trim().toLowerCase();
  return (
    STATES.find((s) => s.code.toLowerCase() === q || s.name.toLowerCase() === q) || null
  );
}

export function getProvider(slug) {
  const q = String(slug || "").trim().toLowerCase();
  const aliases = {
    adp: "adp-run",
    quickbooks: "quickbooks-payroll",
    qb: "quickbooks-payroll",
    paychex: "paychex-flex",
    square: "square-payroll",
  };
  const resolved = aliases[q] || q;
  return PROVIDERS.find((p) => p.slug === resolved) || null;
}

/**
 * Calculate 2026 or 2027 US employer statutory payroll taxes & burden for any of 50 states + DC.
 */
export function calculateEmployerPayrollTax({
  state = "CA",
  employees = 10,
  avgSalaryUsd = 85000,
  taxYear = 2026,
  includeWorkersComp = true,
  customSutaRatePct = null,
}) {
  const st = getState(state);
  if (!st) {
    throw new Error(`Unknown US state "${state}". Use 2-letter postal code (e.g. CA, TX, NY, WA, DC).`);
  }
  const year = Number(taxYear) === 2027 ? 2027 : 2026;
  const fed = FEDERAL_RULES[String(year)];
  const headcount = Math.max(1, Math.round(Number(employees) || 1));
  const salary = Math.max(0, Number(avgSalaryUsd) || 0);

  const sutaWageBase = year === 2027 ? st.sutaWageBase2027 : st.sutaWageBase2026;
  const sutaRatePct =
    customSutaRatePct !== null && customSutaRatePct !== undefined && Number.isFinite(Number(customSutaRatePct)) && Number(customSutaRatePct) >= 0
      ? Number(customSutaRatePct)
      : st.sutaNewEmployerRatePct;

  const perEmpSs = Math.min(salary, fed.oasdiWageCap) * (fed.employerSocialSecurityRatePct / 100);
  const perEmpMed = salary * (fed.employerMedicareRatePct / 100);
  const perEmpFuta = Math.min(salary, fed.futaWageBase) * (fed.futaStandardRatePct / 100);
  const perEmpSuta = Math.min(salary, sutaWageBase) * (sutaRatePct / 100);

  let perEmpPfml = 0;
  if (st.employerPfmlSdiRatePct > 0) {
    const cap = st.employerPfmlSdiWageBase === 184500 ? fed.oasdiWageCap : st.employerPfmlSdiWageBase;
    const taxable = cap ? Math.min(salary, cap) : salary;
    perEmpPfml = taxable * (st.employerPfmlSdiRatePct / 100);
  }

  const perEmpWc = includeWorkersComp ? salary * (st.workersCompIndicativeRatePct / 100) : 0;

  const grossW2PayrollUsd = round2(headcount * salary);
  const employerSocialSecurityUsd = round2(perEmpSs * headcount);
  const employerMedicareUsd = round2(perEmpMed * headcount);
  const employerFutaUsd = round2(perEmpFuta * headcount);
  const employerSutaUsd = round2(perEmpSuta * headcount);
  const employerPfmlSdiUsd = round2(perEmpPfml * headcount);
  const workersCompUsd = round2(perEmpWc * headcount);

  const totalEmployerTaxesUsd = round2(
    employerSocialSecurityUsd +
      employerMedicareUsd +
      employerFutaUsd +
      employerSutaUsd +
      employerPfmlSdiUsd
  );
  const totalEmployerBurdenUsd = round2(totalEmployerTaxesUsd + workersCompUsd);
  const totalAnnualEmployerCostUsd = round2(grossW2PayrollUsd + totalEmployerBurdenUsd);

  return {
    datasetVersion: DATASET_VERSION,
    taxYear: year,
    stateCode: st.code,
    stateName: st.name,
    employees: headcount,
    avgSalaryUsd: round2(salary),
    oasdiWageCapUsd: fed.oasdiWageCap,
    sutaWageBaseUsd: sutaWageBase,
    sutaRatePct,
    grossW2PayrollUsd,
    breakdownUsd: {
      employerSocialSecurityUsd,
      employerMedicareUsd,
      employerFutaUsd,
      employerSutaUsd,
      employerPfmlSdiUsd,
      workersCompUsd,
    },
    totalEmployerTaxesUsd,
    totalEmployerBurdenUsd,
    totalAnnualEmployerCostUsd,
    perEmployeeTaxesUsd: round2(totalEmployerTaxesUsd / headcount),
    perEmployeeTotalCostUsd: round2(totalAnnualEmployerCostUsd / headcount),
    taxBurdenPct: grossW2PayrollUsd > 0 ? round2((totalEmployerTaxesUsd / grossW2PayrollUsd) * 100) : 0,
    totalBurdenPct: grossW2PayrollUsd > 0 ? round2((totalEmployerBurdenUsd / grossW2PayrollUsd) * 100) : 0,
    sourceUrl: "https://payrolltco.com/employer-payroll-tax",
  };
}

export function calculateVendorTco(provider, input) {
  const employees = Math.max(0, Math.round(Number(input.employees) || 0));
  const contractors = Math.max(0, Math.round(Number(input.contractors) || 0));
  const extraStates = input.multiStateEnabled ? Math.max(1, Math.round(Number(input.extraStatesCount) || 1)) : 0;

  const tier =
    provider.tiers[input.tierIndex ?? provider.defaultTierIndex] || provider.tiers[0];

  const baseAnnualFeeUsd = round2(tier.baseMonthlyUsd * 12);
  const employeeAnnualFeeUsd = round2(tier.perEmployeeMonthlyUsd * employees * 12);
  const contractorAnnualFeeUsd = round2(contractors * provider.perContractorMonthlyUsd * 12);

  let multiStateAnnualAddonUsd = 0;
  if (extraStates > 0 && !tier.multiStateIncluded) {
    if (provider.slug === "gusto") {
      multiStateAnnualAddonUsd = round2((31 + 6 * employees) * 12);
    } else {
      multiStateAnnualAddonUsd = round2(extraStates * provider.hiddenFees.multiStateMonthlyPerExtraStateUsd * 12);
    }
  }

  const totalForms = employees + contractors;
  const w2FilingAnnualAddonUsd = !tier.w2FilingIncluded
    ? round2(provider.hiddenFees.w2FilingAnnualBaseUsd + totalForms * provider.hiddenFees.w2FilingPerFormUsd)
    : 0;

  let benefitsHrAnnualAddonUsd = 0;
  if (input.includeBenefitsHrAddon) {
    if (!tier.benefitsAdminIncluded) {
      benefitsHrAnnualAddonUsd += provider.hiddenFees.benefitsAdminPerEmpUsd * employees * 12;
    }
    if (!tier.timeTrackingIncluded) {
      const gustoUpgradedToPlus = provider.slug === "gusto" && extraStates > 0 && !tier.multiStateIncluded;
      if (!gustoUpgradedToPlus) {
        benefitsHrAnnualAddonUsd += provider.hiddenFees.timeTrackingPerEmpUsd * employees * 12;
      }
    }
    benefitsHrAnnualAddonUsd = round2(benefitsHrAnnualAddonUsd);
  }

  const hiddenAddonsTotalUsd = round2(
    multiStateAnnualAddonUsd + w2FilingAnnualAddonUsd + benefitsHrAnnualAddonUsd
  );
  const totalAnnualTcoUsd = round2(
    baseAnnualFeeUsd + employeeAnnualFeeUsd + contractorAnnualFeeUsd + hiddenAddonsTotalUsd
  );
  const setupFeeYear1Usd = round2(provider.hiddenFees.setupFeeUsd);
  const year1TotalTcoUsd = round2(totalAnnualTcoUsd + setupFeeYear1Usd);
  const workers = Math.max(1, employees + contractors);

  return {
    slug: provider.slug,
    name: provider.name,
    category: provider.category,
    tierName: tier.name,
    pricingTransparency: provider.pricingTransparency,
    baseAnnualFeeUsd,
    employeeAnnualFeeUsd,
    contractorAnnualFeeUsd,
    multiStateAnnualAddonUsd,
    w2FilingAnnualAddonUsd,
    benefitsHrAnnualAddonUsd,
    hiddenAddonsTotalUsd,
    setupFeeYear1Usd,
    totalAnnualTcoUsd,
    year1TotalTcoUsd,
    monthlyEffectiveUsd: round2(totalAnnualTcoUsd / 12),
    perWorkerMonthlyEffectiveUsd: round2(totalAnnualTcoUsd / 12 / workers),
  };
}

export function comparePayrollProviders({
  employees = 15,
  contractors = 3,
  multiStateEnabled = false,
  extraStatesCount = 2,
  includeBenefitsHrAddon = false,
  providers,
}) {
  const pool =
    Array.isArray(providers) && providers.length > 0
      ? providers.map((slug) => {
          const p = getProvider(slug);
          if (!p) throw new Error(`Unknown payroll provider "${slug}"`);
          return p;
        })
      : PROVIDERS;

  const input = {
    employees,
    contractors,
    multiStateEnabled: Boolean(multiStateEnabled),
    extraStatesCount,
    includeBenefitsHrAddon: Boolean(includeBenefitsHrAddon),
  };

  const rows = pool
    .map((p) => calculateVendorTco(p, input))
    .sort((a, b) => a.year1TotalTcoUsd - b.year1TotalTcoUsd);

  const lowest = rows[0]?.year1TotalTcoUsd ?? 0;
  return {
    datasetVersion: DATASET_VERSION,
    input,
    rankings: rows.map((r, i) => ({
      rank: i + 1,
      ...r,
      year1DeltaVsLowestUsd: round2(r.year1TotalTcoUsd - lowest),
    })),
    sourceUrl: "https://payrolltco.com/providers",
  };
}

/**
 * Combined Total Employment Cost: W-2 Gross + Statutory Taxes + Workers' Comp + Benefits + Payroll SaaS.
 */
export function calculateTotalEmploymentCost({
  state = "CA",
  employees = 10,
  contractors = 0,
  avgSalaryUsd = 90000,
  annualBenefitsPerEmployeeUsd = 7200,
  payrollVendor = "gusto",
  taxYear = 2026,
  multiStateEnabled = false,
  extraStatesCount = 1,
  includeWorkersComp = true,
  includeBenefitsHrAddon = false,
}) {
  const tax = calculateEmployerPayrollTax({
    state,
    employees,
    avgSalaryUsd,
    taxYear,
    includeWorkersComp,
  });
  const provider = getProvider(payrollVendor);
  if (!provider) {
    throw new Error(
      `Unknown payrollVendor "${payrollVendor}". Supported: ${PROVIDERS.map((p) => p.slug).join(", ")}`
    );
  }
  const software = calculateVendorTco(provider, {
    employees,
    contractors,
    multiStateEnabled,
    extraStatesCount,
    includeBenefitsHrAddon,
  });
  const totalBenefitsAnnualUsd = round2(Math.max(0, Number(annualBenefitsPerEmployeeUsd) || 0) * tax.employees);
  const allInAnnualEmploymentCostUsd = round2(
    tax.totalAnnualEmployerCostUsd + totalBenefitsAnnualUsd + software.year1TotalTcoUsd
  );

  return {
    datasetVersion: DATASET_VERSION,
    taxYear: tax.taxYear,
    stateCode: tax.stateCode,
    stateName: tax.stateName,
    employees: tax.employees,
    avgSalaryUsd: tax.avgSalaryUsd,
    grossW2PayrollUsd: tax.grossW2PayrollUsd,
    employerTaxesUsd: tax.totalEmployerTaxesUsd,
    workersCompUsd: tax.breakdownUsd.workersCompUsd,
    employerBenefitsAnnualUsd: totalBenefitsAnnualUsd,
    payrollSoftwareVendor: software.name,
    payrollSoftwareTier: software.tierName,
    payrollSoftwareYear1Usd: software.year1TotalTcoUsd,
    allInAnnualEmploymentCostUsd,
    allInPerEmployeeAnnualUsd: round2(allInAnnualEmploymentCostUsd / tax.employees),
    allInBurdenMultiplier: tax.grossW2PayrollUsd > 0 ? round2(allInAnnualEmploymentCostUsd / tax.grossW2PayrollUsd) : 1,
    taxBreakdown: tax.breakdownUsd,
    softwareBreakdown: software,
    sourceUrl: "https://payrolltco.com/",
  };
}

export function compareW2Vs1099({
  state = "CA",
  w2BaseSalaryUsd = 90000,
  employerBenefitsAnnualUsd = 7200,
  payrollSoftwarePerEmpMonthlyUsd = 12,
  contractorHourlyRateUsd = 60,
  contractorAnnualHours = 1920,
  taxYear = 2026,
  includeWorkersComp = true,
}) {
  const burden = calculateEmployerPayrollTax({
    state,
    employees: 1,
    avgSalaryUsd: w2BaseSalaryUsd,
    taxYear,
    includeWorkersComp,
  });
  const w2SoftwareUsd = round2(Math.max(0, Number(payrollSoftwarePerEmpMonthlyUsd) || 0) * 12);
  const w2BenefitsUsd = round2(Math.max(0, Number(employerBenefitsAnnualUsd) || 0));
  const w2TotalAnnualCostUsd = round2(
    burden.totalAnnualEmployerCostUsd + w2BenefitsUsd + w2SoftwareUsd
  );

  const hours = Math.max(1, Number(contractorAnnualHours) || 1920);
  const contractorDirectFeesUsd = round2(Math.max(0, Number(contractorHourlyRateUsd) || 0) * hours);
  const contractorSoftwareAnnualUsd = 72; // $6/mo contractor payout + 1099-NEC filing
  const contractorTotalAnnualCostUsd = round2(contractorDirectFeesUsd + contractorSoftwareAnnualUsd);
  const annualDeltaUsd = round2(w2TotalAnnualCostUsd - contractorTotalAnnualCostUsd);
  const cheaperOption = Math.abs(annualDeltaUsd) < 50 ? "tie" : annualDeltaUsd > 0 ? "1099" : "w2";
  const breakEvenContractorHourlyRateUsd = round2((w2TotalAnnualCostUsd - contractorSoftwareAnnualUsd) / hours);

  return {
    datasetVersion: DATASET_VERSION,
    stateCode: burden.stateCode,
    taxYear: burden.taxYear,
    w2TotalAnnualCostUsd,
    w2EffectiveHourlyUsd: round2(w2TotalAnnualCostUsd / 2080),
    contractorTotalAnnualCostUsd,
    contractorEffectiveHourlyUsd: round2(contractorTotalAnnualCostUsd / hours),
    annualDeltaUsd,
    cheaperOption,
    breakEvenContractorHourlyRateUsd,
    sourceUrl: "https://payrolltco.com/contractor-vs-employee",
  };
}

export function getStateSutaRates({ state, taxYear = 2026 } = {}) {
  const year = Number(taxYear) === 2027 ? 2027 : 2026;
  if (state) {
    const st = getState(state);
    if (!st) throw new Error(`Unknown US state "${state}"`);
    const base = year === 2027 ? st.sutaWageBase2027 : st.sutaWageBase2026;
    return {
      datasetVersion: DATASET_VERSION,
      taxYear: year,
      state: {
        ...st,
        activeSutaWageBaseUsd: base,
        newEmployerMaxSutaPerEmployeeUsd: round2(base * (st.sutaNewEmployerRatePct / 100)),
      },
      sourceUrl: "https://payrolltco.com/suta-rates",
    };
  }
  const ranked = STATES.map((st) => {
    const base = year === 2027 ? st.sutaWageBase2027 : st.sutaWageBase2026;
    return {
      code: st.code,
      name: st.name,
      sutaWageBaseUsd: base,
      sutaNewEmployerRatePct: st.sutaNewEmployerRatePct,
      newEmployerMaxSutaPerEmployeeUsd: round2(base * (st.sutaNewEmployerRatePct / 100)),
      employerPfmlSdiRatePct: st.employerPfmlSdiRatePct,
      hasStateIncomeTax: st.hasStateIncomeTax,
    };
  }).sort((a, b) => b.newEmployerMaxSutaPerEmployeeUsd - a.newEmployerMaxSutaPerEmployeeUsd);

  return {
    datasetVersion: DATASET_VERSION,
    taxYear: year,
    count: ranked.length,
    states: ranked,
    sourceUrl: "https://payrolltco.com/suta-rates",
  };
}
