/*
 * Tax data used by the calculator. ESTIMATES ONLY.
 *
 * This file is kept separate on purpose: a future version can replace it with a
 * fuller dataset (state brackets, Social Security exemptions, local taxes) without
 * touching the calculation engine. Keep the same shape when you do.
 *
 * Federal: 2026 ordinary-income brackets and standard deductions. The engine grows
 * them with inflation in later years.
 * States: one rough effective rate per state, for retirement-sized incomes.
 * Local/city income taxes are not included. Users can override the rate in the page.
 */
(function (root) {
  var TAX_DATA = {
    year: 2026,
    federal: {
      single: {
        standardDeduction: 16100,
        // [upper limit of bracket, rate]; null = no upper limit
        brackets: [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24],
                   [256225, 0.32], [640600, 0.35], [null, 0.37]]
      },
      married: {
        standardDeduction: 32200,
        brackets: [[24800, 0.10], [100800, 0.12], [211400, 0.22], [403550, 0.24],
                   [512450, 0.32], [768700, 0.35], [null, 0.37]]
      }
    },
    selfEmployment: { rate: 0.153, netEarningsFactor: 0.9235 },
    // Rough effective state income tax rates (decimal). Edit freely.
    states: {
      AL: ["Alabama", 0.040], AK: ["Alaska", 0], AZ: ["Arizona", 0.025], AR: ["Arkansas", 0.039],
      CA: ["California", 0.050], CO: ["Colorado", 0.044], CT: ["Connecticut", 0.045],
      DE: ["Delaware", 0.045], DC: ["District of Columbia", 0.055], FL: ["Florida", 0],
      GA: ["Georgia", 0.052], HI: ["Hawaii", 0.060], ID: ["Idaho", 0.053], IL: ["Illinois", 0.0495],
      IN: ["Indiana", 0.030], IA: ["Iowa", 0.038], KS: ["Kansas", 0.050], KY: ["Kentucky", 0.035],
      LA: ["Louisiana", 0.030], ME: ["Maine", 0.050], MD: ["Maryland", 0.0475],
      MA: ["Massachusetts", 0.050], MI: ["Michigan", 0.0425], MN: ["Minnesota", 0.055],
      MS: ["Mississippi", 0.044], MO: ["Missouri", 0.047], MT: ["Montana", 0.050],
      NE: ["Nebraska", 0.045], NV: ["Nevada", 0], NH: ["New Hampshire", 0],
      NJ: ["New Jersey", 0.035], NM: ["New Mexico", 0.040], NY: ["New York", 0.050],
      NC: ["North Carolina", 0.040], ND: ["North Dakota", 0.015], OH: ["Ohio", 0.0275],
      OK: ["Oklahoma", 0.040], OR: ["Oregon", 0.075], PA: ["Pennsylvania", 0.0307],
      RI: ["Rhode Island", 0.040], SC: ["South Carolina", 0.040], SD: ["South Dakota", 0],
      TN: ["Tennessee", 0], TX: ["Texas", 0], UT: ["Utah", 0.045], VT: ["Vermont", 0.050],
      VA: ["Virginia", 0.050], WA: ["Washington", 0], WV: ["West Virginia", 0.045],
      WI: ["Wisconsin", 0.045], WY: ["Wyoming", 0]
    }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = TAX_DATA;
  else root.TAX_DATA = TAX_DATA;
})(this);
