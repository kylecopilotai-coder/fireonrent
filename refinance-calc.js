/* FIRE on Rent: refinance break-even. Pure math, no page code.
   Compares keeping a rental's current mortgage with refinancing it. Both paths
   spend the same cash each month: whichever loan costs less that month, the
   difference is invested. So the comparison counts what you'd owe and what
   you'd have, not only the payment. */
(function (global) {
  "use strict";
  var TOOL = "refinance-break-even", SCHEMA_VERSION = 1, MIGRATIONS = {};
  var MAX_MONTHS = 50 * 12;

  function n(v) { var x = Number(v); return isFinite(x) && v !== "" && v != null ? Math.max(0, x) : 0; }
  function given(v) { return v !== "" && v != null && isFinite(Number(v)); }

  // Made-up example: a 7.25% loan from 2023 against a 6% 30-year refinance.
  function sample() {
    return { name: "Example duplex (sample)", balance: 240000, ratePct: 7.25, yearsLeft: 27, payment: "",
      newRatePct: 6, newTermYears: 30, costs: 6000, costsMode: "cash", cashOut: 0,
      returnPct: 6, taxPct: 0, keepYears: "", retireYears: 15, yearlySavings: 30000 };
  }
  function blank() {
    return { name: "", balance: "", ratePct: "", yearsLeft: "", payment: "",
      newRatePct: "", newTermYears: 30, costs: "", costsMode: "cash", cashOut: 0,
      returnPct: 6, taxPct: 0, keepYears: "", retireYears: "", yearlySavings: "" };
  }

  // The payment that pays off this balance at this rate over this many years.
  function payment(balance, ratePct, years) {
    var b = n(balance), r = n(ratePct) / 1200, k = Math.round(n(years) * 12);
    if (b <= 0 || k <= 0) return 0;
    return r > 0 ? b * r / (1 - Math.pow(1 + r, -k)) : b / k;
  }
  // What's still owed after paying this much for this many months (negative: paid off sooner).
  function owedAfter(balance, ratePct, pay, months) {
    var r = n(ratePct) / 1200, g = Math.pow(1 + r, months);
    return r > 0 ? balance * g - pay * (g - 1) / r : balance - pay * months;
  }
  // The most a payment rounded down by up to a dollar can leave owed after this many months.
  function roundingAllowance(ratePct, months) {
    var r = n(ratePct) / 1200;
    return r > 0 ? (Math.pow(1 + r, months) - 1) / r : months;
  }

  // The current loan, the way the FIRE on Rent calculator reads one: a typed payment drives the
  // schedule until the loan is paid; with no payment, the balance is spread over the years left.
  function currentLoan(x) {
    var bal = n(x.balance), r = n(x.ratePct), months = Math.round(n(x.yearsLeft) * 12);
    if (!(bal > 0)) return { problem: "noLoan" };
    if (n(x.payment) > 0) {
      var pay = n(x.payment);
      if (pay <= bal * r / 1200 + 0.005) return { problem: "interest", payment: pay, interest: bal * r / 1200 };
      if (months > 0) {
        var owed = owedAfter(bal, r, pay, months);
        if (owed > Math.min(pay, roundingAllowance(r, months))) {
          return { problem: "short", payment: pay, needed: payment(bal, r, n(x.yearsLeft)) };
        }
      }
      return { balance: bal, ratePct: r, payment: pay, months: Infinity, typed: true };
    }
    if (months < 1) return { problem: "missing" };
    return { balance: bal, ratePct: r, payment: payment(bal, r, n(x.yearsLeft)), months: months, typed: false };
  }

  function newLoan(x) {
    var costs = n(x.costs), cashOut = n(x.cashOut), roll = x.costsMode === "roll";
    var bal = n(x.balance) + cashOut + (roll ? costs : 0);
    var months = Math.round(n(x.newTermYears) * 12);
    if (!(bal > 0) || months < 1 || !given(x.newRatePct)) return { problem: "newMissing" };
    return { balance: bal, ratePct: n(x.newRatePct), payment: payment(bal, x.newRatePct, x.newTermYears), months: months,
      cashCosts: roll ? 0 : costs, rolledCosts: roll ? costs : 0, cashOut: cashOut };
  }

  // Month by month schedule of one loan. Each entry: what was due, interest, balance after.
  function schedule(loan) {
    var r = loan.ratePct / 1200, bal = loan.balance, out = [], m = 0;
    while (bal > 0.005 && m < MAX_MONTHS) {
      m++;
      var interest = bal * r, due;
      if (m >= loan.months) due = bal + interest;           // last month of the term: pay what's left
      else due = Math.min(loan.payment, bal + interest);
      bal = bal + interest - due;
      if (bal < 0.005) bal = 0;
      out.push({ due: due, interest: interest, balance: bal });
    }
    return out;
  }
  function totalInterest(s) { return s.reduce(function (a, e) { return a + e.interest; }, 0); }

  // Today's value, at the investment return, of the payments still due after month `from`
  // (less the tax the interest saves). This is how the FIRE on Rent calculator counts a loan
  // in the savings you need: each payment only until the loan is paid off.
  function remainingValue(s, from, mi, t) {
    var v = 0;
    for (var k = from; k < s.length; k++) v += (s[k].due - s[k].interest * t) / Math.pow(1 + mi, k - from + 1);
    return v;
  }

  function compare(x) {
    var a = currentLoan(x), b = newLoan(x);
    if (a.problem) return { problem: a.problem, current: a };
    if (b.problem) return { problem: b.problem, current: a, next: b };
    var sa = schedule(a), sb = schedule(b);
    var ret = n(x.returnPct), t = Math.min(100, n(x.taxPct)) / 100;
    var mi = ret / 1200;   // yearly rate, compounded monthly, like the loans
    var keepMonths = given(x.keepYears) && n(x.keepYears) > 0 ? Math.round(n(x.keepYears) * 12) : null;
    var full = Math.max(sa.length, sb.length);
    var H = keepMonths == null ? full : Math.min(keepMonths, MAX_MONTHS);
    var retireMonth = given(x.retireYears) ? Math.min(MAX_MONTHS, Math.round(n(x.retireYears) * 12)) : null;
    var last = Math.max(H, retireMonth || 0);

    var invA = 0, invB = b.cashOut - b.cashCosts;   // cash out is invested; cash closing costs come out of savings
    var months = [], diff0 = (invB - b.balance) - (invA - a.balance);
    var breakEven = diff0 >= 0 ? 0 : null, behindAgain = null, retire = null;
    var paidA = 0, paidB = 0, intA = 0, intB = 0;
    for (var m = 1; m <= last; m++) {
      invA *= 1 + mi; invB *= 1 + mi;
      var ea = sa[m - 1], eb = sb[m - 1];
      var da = ea ? ea.due : 0, db = eb ? eb.due : 0;
      var outlay = Math.max(da, db);                     // the same cash goes out on both paths
      invA += outlay - da + (ea ? ea.interest * t : 0);  // interest is deductible on a rental
      invB += outlay - db + (eb ? eb.interest * t : 0);
      var balA = ea ? ea.balance : 0, balB = eb ? eb.balance : 0;
      if (m <= H) { paidA += da; paidB += db; intA += ea ? ea.interest : 0; intB += eb ? eb.interest : 0; }
      var nwA = invA - balA, nwB = invB - balB, d = nwB - nwA;
      if (m <= H) {
        if (breakEven == null && d >= 0) breakEven = m;
        else if (breakEven != null && behindAgain == null && d < 0) behindAgain = m;
        months.push({ month: m, dueA: da, dueB: db, balA: balA, balB: balB, invA: invA, invB: invB, nwA: nwA, nwB: nwB, diff: d });
      }
      if (m === retireMonth) {
        var pvA = remainingValue(sa, m, mi, t), pvB = remainingValue(sb, m, mi, t);
        retire = { month: m, invA: invA, invB: invB, balA: balA, balB: balB, pvA: pvA, pvB: pvB,
          netA: invA - pvA, netB: invB - pvB, diff: (invB - pvB) - (invA - pvA),
          paymentA: ea ? ea.due : 0, paymentB: eb ? eb.due : 0 };
      }
    }
    if (retireMonth === 0) {
      var pv0A = remainingValue(sa, 0, mi, t), pv0B = remainingValue(sb, 0, mi, t);
      retire = { month: 0, invA: 0, invB: b.cashOut - b.cashCosts, balA: a.balance, balB: b.balance, pvA: pv0A, pvB: pv0B,
        netA: -pv0A, netB: b.cashOut - b.cashCosts - pv0B, diff: (b.cashOut - b.cashCosts - pv0B) + pv0A, paymentA: a.payment, paymentB: b.payment };
    }
    if (retire && n(x.yearlySavings) > 0) retire.savingsMonths = retire.diff / (n(x.yearlySavings) / 12);

    var saving = a.payment - b.payment;
    var totalCosts = b.cashCosts + b.rolledCosts;
    var years = months.filter(function (e, i) { return e.month % 12 === 0 || i === months.length - 1; });
    var end = months[months.length - 1] || { diff: diff0, nwA: -a.balance, nwB: invB - b.balance, balA: a.balance, balB: b.balance, invA: 0, invB: invB };
    return {
      current: a, next: b, scheduleA: sa, scheduleB: sb,
      monthlyChange: saving,                                 // positive: the refinance leaves more cash each month
      simplePayback: saving > 0 && totalCosts > 0 ? Math.ceil(totalCosts / saving) : (totalCosts === 0 && saving >= 0 ? 0 : null),
      breakEvenMonth: breakEven, behindAgainMonth: behindAgain, startDiff: diff0,
      horizonMonths: H, horizonIsFull: keepMonths == null,
      endDiff: end.diff, end: end,
      interestFullA: totalInterest(sa), interestFullB: totalInterest(sb),
      interestHorizonA: intA, interestHorizonB: intB, paidHorizonA: paidA, paidHorizonB: paidB,
      payoffMonthsA: sa.length, payoffMonthsB: sb.length, extraMonths: sb.length - sa.length,
      months: months, years: years, retire: retire
    };
  }

  // The FIRE on Rent calculator's plan with this property's loan swapped for the refinance.
  // keep: the plan with the current loan as entered here. refi: the new loan, the cash out
  // (invested) and cash closing costs (paid from savings) in the portfolio, and the change
  // in the monthly payment added to (or taken from) what is saved each year until retiring.
  // The payment change is fixed dollars, like the loan payments themselves.
  function planScenarios(plan, index, x) {
    var a = currentLoan(x), b = newLoan(x);
    if (a.problem || b.problem || !plan || !plan.properties || !plan.properties[index]) return null;
    function copy(o) { return JSON.parse(JSON.stringify(o)); }
    var keep = copy(plan), refi = copy(plan);
    var cur = { loanBalance: a.balance, loanRate: a.ratePct, loanYears: n(x.yearsLeft), loanPayment: Math.round(a.payment * 100) / 100 };
    if (a.typed) cur.loanPayment = a.payment;
    Object.assign(keep.properties[index], cur);
    Object.assign(refi.properties[index], { loanBalance: b.balance, loanRate: b.ratePct, loanYears: n(x.newTermYears),
      loanPayment: Math.round(b.payment * 100) / 100 });
    refi.portfolio = (Number(refi.portfolio) || 0) + b.cashOut - b.cashCosts;
    refi.savingsChangeFixed = (Number(refi.savingsChangeFixed) || 0) + (cur.loanPayment - refi.properties[index].loanPayment) * 12;
    return { keep: keep, refi: refi };
  }

  function normalize(d) {
    d = d && typeof d === "object" ? d : {};
    var out = Object.assign(blank(), d);
    out.costsMode = out.costsMode === "roll" ? "roll" : "cash";
    out.name = String(out.name || "").slice(0, 80);
    return out;
  }

  var api = { TOOL: TOOL, SCHEMA_VERSION: SCHEMA_VERSION, MIGRATIONS: MIGRATIONS, sample: sample, blank: blank,
    payment: payment, currentLoan: currentLoan, newLoan: newLoan, schedule: schedule, compare: compare,
    planScenarios: planScenarios, normalize: normalize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RefiCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
