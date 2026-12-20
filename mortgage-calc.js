/* FIRE on Rent: pay off the rental mortgage or invest? Pure math, no page code.
   Both paths spend exactly the same cash each month, so the only difference is
   where the money goes: the loan or investments. */
(function (global) {
  "use strict";
  var TOOL = "mortgage-vs-invest", SCHEMA_VERSION = 1, MIGRATIONS = {};
  function n(v) { var x = Number(v); return isFinite(x) && v !== "" && v != null ? Math.max(0, x) : 0; }

  // Made-up example from the "pay off or invest" article.
  function sample() {
    return { name: "Example rental (sample)", balance: 100000, ratePct: 6, yearsLeft: 10, mode: "lump", amount: 100000,
      returnPct: 6, horizonYears: 10, taxPct: 0, growthTaxPct: 0 };
  }
  function blank() {
    return { name: "", balance: "", ratePct: "", yearsLeft: "", mode: "monthly", amount: "", returnPct: 6, horizonYears: "", taxPct: 0, growthTaxPct: 0 };
  }

  function payment(balance, ratePct, years) {
    var b = n(balance), r = n(ratePct) / 1200, k = Math.round(n(years) * 12);
    if (b <= 0 || k <= 0) return 0;
    return r > 0 ? b * r / (1 - Math.pow(1 + r, -k)) : b / k;
  }

  // One path. prepay: true sends the extra money to the loan; false invests it.
  function path(x, prepay, returnOverride) {
    var r = n(x.ratePct) / 1200;
    var P = payment(x.balance, x.ratePct, x.yearsLeft);
    var ret = returnOverride == null ? n(x.returnPct) : returnOverride;
    var g = Math.min(100, n(x.growthTaxPct)) / 100, t = Math.min(100, n(x.taxPct)) / 100;
    var mi = ret * (1 - g) / 1200;            // yearly rate, compounded monthly, like the loan
    var horizon = Math.max(1, Math.round((n(x.horizonYears) || n(x.yearsLeft) || 10) * 12));
    var bal = n(x.balance), inv = 0, interestPaid = 0, payoffMonth = bal > 0 ? null : 0;
    var lump = x.mode === "lump" ? n(x.amount) : 0, extra = x.mode === "lump" ? 0 : n(x.amount);
    if (lump) {
      if (prepay) { var used = Math.min(lump, bal); bal -= used; inv += lump - used; if (bal <= 0.005) { bal = 0; payoffMonth = 0; } }
      else inv += lump;
    }
    var outlay = P + extra;   // cash put in each month, the same on both paths
    var years = [];
    for (var m = 1; m <= horizon; m++) {
      inv *= 1 + mi;
      var toLoan = 0;
      if (bal > 0) {
        var interest = bal * r;
        interestPaid += interest;
        inv += interest * t;                      // tax saved by deducting the interest, invested
        var due = bal + interest;
        toLoan = Math.min(due, prepay ? outlay : P);
        bal = due - toLoan;
        if (bal <= 0.005) { bal = 0; if (payoffMonth == null) payoffMonth = m; }
      }
      inv += outlay - toLoan;
      if (m % 12 === 0 || m === horizon) years.push({ month: m, year: Math.ceil(m / 12), balance: bal, invested: inv, netWorth: inv - bal });
    }
    return { payment: P, payoffMonth: payoffMonth, interestPaid: interestPaid, balance: bal, invested: inv, netWorth: inv - bal, years: years, months: horizon };
  }

  function compare(x) {
    var a = path(x, true), b = path(x, false);
    // The return at which both paths end even (bisection on 0..30%).
    var lo = 0, hi = 30, be = null;
    var f = function (ret) { return path(x, false, ret).netWorth - path(x, true, ret).netWorth; };
    var flo = f(lo), fhi = f(hi);
    // Only when there's a loan and money to compare; with nothing entered the paths are the same at any return.
    if (a.payment > 0 && n(x.amount) > 0 && flo <= 0 && fhi >= 0) {
      for (var i = 0; i < 40; i++) { var mid = (lo + hi) / 2, fm = f(mid); if (fm < 0) lo = mid; else hi = mid; }
      be = (lo + hi) / 2;
    }
    var t = Math.min(100, n(x.taxPct)) / 100, g = Math.min(100, n(x.growthTaxPct)) / 100;
    return { prepay: a, invest: b, difference: b.netWorth - a.netWorth, breakEvenReturn: be,
      afterTaxLoanRate: n(x.ratePct) * (1 - t), afterTaxReturn: n(x.returnPct) * (1 - g),
      monthsSooner: a.payoffMonth != null && b.payoffMonth != null ? b.payoffMonth - a.payoffMonth : null };
  }

  function normalize(d) {
    var base = blank();
    d = d && typeof d === "object" ? d : {};
    var out = Object.assign({}, base, d);
    out.mode = out.mode === "lump" ? "lump" : "monthly";
    out.name = String(out.name || "").slice(0, 80);
    return out;
  }

  var api = { TOOL: TOOL, SCHEMA_VERSION: SCHEMA_VERSION, MIGRATIONS: MIGRATIONS, sample: sample, blank: blank, payment: payment,
    path: path, compare: compare, normalize: normalize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.MortgageCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
