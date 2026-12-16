/* FIRE on Rent: rent haircut math. From gross rent to what a rental really
   leaves you each year. Pure functions, no page code. */
(function (global) {
  "use strict";
  function n(v) { var x = Number(v); return isFinite(x) && v !== "" && v != null ? Math.max(0, x) : 0; }

  // Example numbers from the "How much rent to set aside" article: a made-up single-family home.
  function sample() {
    return { rent: 1800, monthsEmpty: 0.5, mgmtPct: 8, leasingMonths: 0.5, stayYears: 2, repairsPct: 5,
      replacements: [
        { name: "Roof", cost: 12000, life: 25 }, { name: "Heating and cooling", cost: 8000, life: 15 },
        { name: "Water heater", cost: 1500, life: 10 }, { name: "Flooring and paint", cost: 4000, life: 8 },
        { name: "Appliances", cost: 3000, life: 12 }],
      propertyTax: 3000, insurance: 1500, utilities: 600, other: 0, mortgage: 0, swr: 4 };
  }

  function haircut(x) {
    var rent = n(x.rent), gross = rent * 12;
    var vacancy = rent * Math.min(12, n(x.monthsEmpty));
    var collected = gross - vacancy;
    var mgmt = collected * n(x.mgmtPct) / 100;
    var leasing = n(x.stayYears) > 0 ? rent * n(x.leasingMonths) / n(x.stayYears) : 0;
    var repairs = gross * n(x.repairsPct) / 100;
    var repl = (x.replacements || []).reduce(function (s, r) { return s + (n(r.life) > 0 ? n(r.cost) / n(r.life) : 0); }, 0);
    var lines = [
      { key: "vacancy", label: "Vacancy", amount: vacancy },
      { key: "mgmt", label: "Property management", amount: mgmt },
      { key: "leasing", label: "Leasing fees", amount: leasing },
      { key: "repairs", label: "Routine repairs", amount: repairs },
      { key: "replacements", label: "Major replacements", amount: repl },
      { key: "propertyTax", label: "Property tax", amount: n(x.propertyTax) },
      { key: "insurance", label: "Insurance", amount: n(x.insurance) },
      { key: "utilities", label: "Owner-paid utilities", amount: n(x.utilities) },
      { key: "other", label: "Other yearly costs", amount: n(x.other) }
    ];
    lines.forEach(function (l) { l.share = gross > 0 ? l.amount / gross : null; });
    var costs = lines.reduce(function (s, l) { return s + l.amount; }, 0);
    var net = gross - costs;
    var debt = n(x.mortgage) * 12;
    var afterDebt = net - debt;
    var swr = n(x.swr) > 0 ? n(x.swr) / 100 : 0.04;
    return {
      gross: gross, lines: lines, costs: costs, net: net, haircut: gross > 0 ? costs / gross : null,
      keepPer100: gross > 0 ? net / gross * 100 : null,
      debt: debt, afterDebt: afterDebt,
      grossEquivalent: gross / swr, netEquivalent: Math.max(0, net) / swr, afterDebtEquivalent: Math.max(0, afterDebt) / swr,
      per100Costs: 1200 / swr   // $100 a month of costs, in portfolio dollars
    };
  }

  var api = { sample: sample, haircut: haircut };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.HaircutCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
