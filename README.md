# `payrolltco-mcp`

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-usoftglobal-payrolltco-mcp-8d94595a/badge.svg)](https://www.tensorblock.co/mcp/servers/github-usoftglobal-payrolltco-mcp-8d94595a)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node >= 20](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org)

Open-source, zero-dependency **CLI & Model Context Protocol (MCP) Server** for **[PayrollTCO.com](https://payrolltco.com/)** — calculate exact 2026 & 2027 US employer statutory payroll taxes (**FICA OASDI, Medicare, FUTA, 50-state + DC SUTA, PFML/SDI, Workers' Comp**), compare payroll SaaS TCO (**Gusto, Rippling, ADP Run, Deel US Payroll, QuickBooks Payroll, Paychex Flex, OnPay, Square Payroll, Justworks**), and compute **W-2 vs. 1099 break-even rates**.

> **Interactive Web Calculators & Verified 50-State Rate Tables:**
> - Main Payroll TCO Workbench: [https://payrolltco.com/](https://payrolltco.com/)
> - US Employer Payroll Tax Calculator: [https://payrolltco.com/employer-payroll-tax](https://payrolltco.com/employer-payroll-tax)
> - 50-State + DC SUTA Wage Base & Rate Table: [https://payrolltco.com/suta-rates](https://payrolltco.com/suta-rates)
> - Payroll SaaS Provider Directory: [https://payrolltco.com/providers](https://payrolltco.com/providers)
> - W-2 Employee vs. 1099 Contractor Calculator: [https://payrolltco.com/contractor-vs-employee](https://payrolltco.com/contractor-vs-employee)

## Features

- **Zero runtime dependencies** — instant `npx` startup on Node.js 20+.
- **Dual-mode CLI + stdio MCP Server** — works directly in Claude Desktop, Cursor, VS Code, Windsurf, or CFO/HR terminal workflows with `--json`.
- **All 50 US States + DC** — 2026 & 2027 SUTA wage bases, new-employer SUTA rates, employer PFML/SDI taxes, and indicative workers' compensation rates, plus 2026 (`$184,500`) and 2027 (`$192,300`) FICA OASDI wage caps.
- **9 Payroll SaaS Vendors** — exposes hidden multi-state surcharges (e.g., Gusto Simple -> Plus forced upgrade, QuickBooks `$12/extra state`), year-end W-2/1099 per-form fees (ADP Run / Paychex Flex), onboarding setup fees, and benefits/time-tracking modules.

## MCP Server Setup

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "payrolltco": {
      "command": "npx",
      "args": ["-y", "payrolltco-mcp"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`) / VS Code (`.vscode/mcp.json`)

```json
{
  "mcpServers": {
    "payrolltco": {
      "command": "npx",
      "args": ["-y", "payrolltco-mcp"]
    }
  }
}
```

## MCP Tools

| Tool | Description | Web Reference |
| :--- | :--- | :--- |
| `calculate_employer_payroll_tax` | Calculate 2026/2027 US employer FICA, FUTA, State SUTA, PFML/SDI, and Workers' Comp for any US state + DC. | [payrolltco.com/employer-payroll-tax](https://payrolltco.com/employer-payroll-tax) |
| `compare_payroll_providers` | Rank 9 payroll SaaS platforms (Gusto, Rippling, ADP Run, Deel US Payroll, QuickBooks, OnPay, Square, Paychex, Justworks) by true Year-1 TCO including hidden fees. | [payrolltco.com/providers](https://payrolltco.com/providers) |
| `calculate_total_employment_cost` | Combined all-in employment cost: W-2 gross wages + statutory employer taxes + Workers' Comp + benefits + payroll software TCO. | [payrolltco.com/](https://payrolltco.com/) |
| `compare_w2_vs_1099` | Compare total annual employer cost of a W-2 employee vs. a 1099 contractor and calculate exact break-even hourly rate. | [payrolltco.com/contractor-vs-employee](https://payrolltco.com/contractor-vs-employee) |
| `get_state_suta_rates` | Look up 2026/2027 SUTA wage base, new-employer rate, and employer PFML/SDI for one state or rank all 50 states + DC. | [payrolltco.com/suta-rates](https://payrolltco.com/suta-rates) |

## CLI Usage & Real Output

### 1. Employer Payroll Tax Breakdown (10 California W-2 Employees @ $100,000, 2026)

```bash
npx -y payrolltco-mcp tax --state CA --employees 10 --salary 100000
```

```text
US Employer Payroll Tax [California (CA), 2026] — 10 W-2 @ $100,000
  Gross W-2 Payroll:      $1,000,000
  Social Security (6.2%): $62,000 (cap $184,500)
  Medicare (1.45%):       $14,500
  FUTA (0.6% on $7k):     $420
  State SUTA (3.4% on $7,000): $2,380
  Employer PFML/SDI:      $70
  Workers' Comp (est):    $13,200
  Total Statutory Taxes:  $79,370 (7.94% of gross)
  Total Employer Cost:    $1,092,570 ($109,257/emp)
  Reference:              https://payrolltco.com/employer-payroll-tax
```

### 2. Multi-State Payroll SaaS TCO Comparison (20 W-2 + 5 1099, 3 States)

```bash
npx -y payrolltco-mcp vendors --employees 20 --contractors 5 --multi-state --extra-states 2
```

```text
Payroll SaaS TCO — 20 W-2 + 5 1099 (+2 extra states)
#  Provider            Tier                            Hidden/yr  Setup  Year 1 TCO  Eff/worker/mo
-  ------------------  ------------------------------  ---------  -----  ----------  -------------
1  Square Payroll      Full-Service Payroll            $0         $0     $2,220      $7.40
2  OnPay               All-In-One Plan                 $0         $0     $2,388      $7.96
3  ADP Run             Essential Payroll               $587.5     $150   $2,885.5    $9.12
4  QuickBooks Payroll  Core (Workforce Payroll)        $288       $0     $2,988      $9.96
5  Justworks           Justworks Payroll (Standalone)  $0         $0     $3,000      $10.00
6  Paychex Flex        Flex Essentials                 $610       $200   $3,018      $9.39
7  Gusto               Simple                          $1,812     $0     $4,200      $14.00
8  Rippling            Core Platform + Payroll         $0         $0     $4,800      $16.00
9  Deel US Payroll     Deel US Payroll                 $0         $0     $7,500      $25.00

Source: https://payrolltco.com/providers
```

### 3. Machine-Readable JSON Output

```bash
npx -y payrolltco-mcp total --state NY --employees 10 --salary 100000 --vendor deel --json
```

## Programmatic JavaScript API

```js
import { calculateEmployerPayrollTax, comparePayrollProviders, calculateTotalEmploymentCost } from "payrolltco-mcp";

const tax = calculateEmployerPayrollTax({ state: "CA", employees: 10, avgSalaryUsd: 100000 });
const total = calculateTotalEmploymentCost({ state: "NY", employees: 10, avgSalaryUsd: 100000, payrollVendor: "gusto" });
```

## Development & Testing

```bash
npm test
```

## License

MIT — see [LICENSE](./LICENSE). Maintained by [PayrollTCO.com](https://payrolltco.com/).
