/* FIRE on Rent: multi-property FIRE plan math. Turns rental budget files into
   properties for the FIRE on Rent calculator's engine (calc.js), then runs the
   plan. Pure functions, no page code. */
(function (global) {
  "use strict";
  var C = global.BudgetCalc || (typeof require !== "undefined" ? require("./budgetcalc.js") : null);
  var FC = global.FireCalc || (typeof require !== "undefined" ? require("./calc.js") : null);
  var TOOL = "multi-property-plan", SCHEMA_VERSION = 1, MIGRATIONS = {};
  var MAX_PROPS = 20;
  function n(v) { var x = Number(v); return isFinite(x) && v !== "" && v != null ? x : 0; }
  function nn(v) { return Math.max(0, n(v)); }

  function blankProperty(name) {
    return { name: name || "Property", fromFile: false, budgetYear: "", rentMonthly: "", vacancyPct: 5, mgmtPct: 0,
      propertyTax: "", insurance: "", otherCosts: "", reserve: "", mortgageMonthly: "", yearsLeft: "", ratePct: "", price: "", yearBought: "" };
  }

  // One property from a rental budget file's data (its working budget year).
  function fromBudget(d) {
    d = C.normalize(JSON.parse(JSON.stringify(d)));
    var b = d.budget, num = C.num;
    var rent = (b.units || []).reduce(function (s, u) { return s + (num(u.rent) || 0); }, 0);
    var other = ["admin", "grounds", "repairs", "utilities", "otherRecurring"].reduce(function (s, k) { return s + (num(b[k]) || 0); }, 0);
    var p = blankProperty((d.property && d.property.name) || "Property");
    Object.assign(p, { fromFile: true, budgetYear: b.year, rentMonthly: rent, vacancyPct: num(b.vacancyPct) || 0, mgmtPct: num(b.mgmtPct) || 0,
      propertyTax: num(b.propertyTax) || 0, insurance: num(b.insurance) || 0, otherCosts: other, reserve: num(b.capitalReserve) || 0,
      mortgageMonthly: num(b.mortgageMonthly) || 0 });
    return p;
  }

  // The property's own year, before any growth: what it leaves after costs and the loan.
  function propertyYear(p) {
    var gross = nn(p.rentMonthly) * 12;
    var collected = gross * (1 - Math.min(100, nn(p.vacancyPct)) / 100);
    var costs = collected * nn(p.mgmtPct) / 100 + nn(p.propertyTax) + nn(p.insurance) + nn(p.otherCosts) + nn(p.reserve);
    var noi = collected - costs, debt = nn(p.mortgageMonthly) * 12;
    return { gross: gross, collected: collected, costs: costs, noi: noi, debt: debt, cash: noi - debt };
  }

  // Loan balance that gives this payment at this rate over this many years.
  function balanceFor(payment, ratePct, years) {
    var P = nn(payment), r = nn(ratePct) / 1200, k = Math.round(nn(years) * 12);
    if (P <= 0 || k <= 0) return 0;
    return r > 0 ? P * (1 - Math.pow(1 + r, -k)) / r : P * k;
  }

  // In the calculator's shape (see calc.js propertyYear).
  function toCalcProperty(p, startYear) {
    var gross = nn(p.rentMonthly) * 12;
    var hasLoan = nn(p.mortgageMonthly) > 0;
    var years = hasLoan ? (nn(p.yearsLeft) || 30) : 0;
    var rate = hasLoan ? (p.ratePct === "" || p.ratePct == null ? 6.5 : nn(p.ratePct)) : 0;
    return { name: p.name || "Property", units: 1, rent: nn(p.rentMonthly), vacancy: nn(p.vacancyPct), mgmt: nn(p.mgmtPct),
      maint: 0, capex: gross > 0 ? nn(p.reserve) / gross * 100 : 0,
      propTax: nn(p.propertyTax), insurance: nn(p.insurance), otherExp: nn(p.otherCosts),
      loanBalance: hasLoan ? balanceFor(p.mortgageMonthly, rate, years) : 0, loanRate: rate, loanYears: years,
      price: nn(p.price), yearBought: nn(p.yearBought) || startYear };
  }

  function blankPlan(year) {
    return { age: 45, planAge: 95, startYear: year || new Date().getFullYear(), spending: 60000, portfolio: 0, savings: 0,
      returnRate: 6, inflation: 2.5, swr: 4, rentGrowth: 2.5, expenseGrowth: 3,
      tax: { status: "married", state: "TX", stateRate: "", withdrawalTaxable: 60 } };
  }

  // Properties with a mortgage payment but no years left: the plan can't tell when the loan ends.
  function missingYears(props) {
    return (props || []).filter(function (p) { return nn(p.mortgageMonthly) > 0 && !(nn(p.yearsLeft) > 0); })
      .map(function (p) { return p.name || "Property"; });
  }

  function analyze(file) {
    var plan = file.plan, props = (file.properties || []).slice(0, MAX_PROPS);
    if (!FC.agesOk(plan)) return { invalid: "ages" };
    var missing = missingYears(props);
    if (missing.length) return { invalid: "yearsLeft", missing: missing };
    var S = Object.assign({}, plan, { spendingInflation: "yes", homeMortgage: 0, homeYears: 0, spendingChanges: [], incomes: [],
      tax: Object.assign({}, plan.tax), properties: props.map(function (p) { return toCalcProperty(p, n(plan.startYear)); }) });
    var R = FC.analyze(S);
    var rows = props.map(function (p, i) {
      var y = propertyYear(p);
      return { name: p.name, year: y, payoffAge: R.payoffs[i] ? R.payoffs[i].payoffAge : null, hasLoan: nn(p.mortgageMonthly) > 0 };
    });
    var tot = rows.reduce(function (t, r) { t.gross += r.year.gross; t.noi += r.year.noi; t.debt += r.year.debt; t.cash += r.year.cash; return t; },
      { gross: 0, noi: 0, debt: 0, cash: 0 });
    return { result: R, rows: rows, totals: tot, spending: nn(plan.spending),
      coverToday: nn(plan.spending) > 0 ? Math.max(0, tot.cash) / nn(plan.spending) : null,
      coverAfterPayoff: nn(plan.spending) > 0 ? Math.max(0, tot.noi) / nn(plan.spending) : null };
  }

  function sample() {
    var a = fromBudget(C.sampleData());
    a.yearsLeft = 22; a.ratePct = 6.25;
    var b = blankProperty("Oak Lane house (sample)");
    Object.assign(b, { rentMonthly: 1950, vacancyPct: 5, mgmtPct: 0, propertyTax: 3400, insurance: 1600, otherCosts: 2100, reserve: 2000,
      mortgageMonthly: 980, yearsLeft: 9, ratePct: 4.5 });
    var plan = blankPlan(2026);
    Object.assign(plan, { age: 44, spending: 72000, portfolio: 420000, savings: 30000 });
    return { plan: plan, properties: [a, b] };
  }
  function blank() { return { plan: blankPlan(), properties: [] }; }

  function normalize(d) {
    d = d && typeof d === "object" ? d : {};
    var base = blank();
    var plan = Object.assign({}, base.plan, d.plan && typeof d.plan === "object" ? d.plan : {});
    plan.tax = Object.assign({}, base.plan.tax, plan.tax && typeof plan.tax === "object" ? plan.tax : {});
    var props = (Array.isArray(d.properties) ? d.properties : []).filter(function (p) { return p && typeof p === "object"; })
      .slice(0, MAX_PROPS).map(function (p) { var q = Object.assign(blankProperty(), p); q.name = String(q.name || "Property").slice(0, 80); return q; });
    return Object.assign({}, d, { plan: plan, properties: props });
  }

  var api = { TOOL: TOOL, SCHEMA_VERSION: SCHEMA_VERSION, MIGRATIONS: MIGRATIONS, MAX_PROPS: MAX_PROPS, blankProperty: blankProperty,
    fromBudget: fromBudget, propertyYear: propertyYear, balanceFor: balanceFor, toCalcProperty: toCalcProperty, blankPlan: blankPlan,
    analyze: analyze, missingYears: missingYears, sample: sample, blank: blank, normalize: normalize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.MultiPlan = api;
})(typeof window !== "undefined" ? window : globalThis);
