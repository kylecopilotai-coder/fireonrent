/*
 * Calculation engine. No DOM access, so it can be tested on its own.
 * All percentages in the input are plain percents (8 means 8%).
 * Money inputs are in today's dollars unless noted; results are returned in both
 * nominal and today's dollars ("real").
 */
(function (root) {
  var TAX = root.TAX_DATA || (typeof require !== "undefined" ? require("./taxdata.js") : null);
  var LAND_SHARE = 0.2;          // share of purchase price treated as land (not depreciable)
  var DEPRECIATION_YEARS = 27.5; // US residential rental property

  function pct(x) { return (Number(x) || 0) / 100; }
  function num(x) { return Number(x) || 0; }
  function nn(x) { return Math.max(0, num(x)); } // costs and rates can't be negative

  /*
   * Spending for one year, in nominal dollars.
   * - S.spending is today's yearly spending, including any home mortgage payment.
   * - The home mortgage payment (principal + interest) is fixed in dollars and stops
   *   after S.homeYears years, so spending drops when the house is paid off.
   * - S.spendingInflation "no" keeps the rest of spending flat instead of rising with inflation.
   * - S.spendingChanges: [{age, amount}] adds (or with a minus sign, removes) a yearly
   *   amount in today's dollars from that age on.
   */
  function spendingYear(S, t, age, f) {
    var sf = (S.spendingInflation === "no" || S.spendingInflation === false) ? 1 : f;
    var home = nn(S.homeMortgage) * 12, homeYears = nn(S.homeYears);
    var spend = (nn(S.spending) - home) * sf;
    if (home > 0 && t < homeYears) spend += home;
    (S.spendingChanges || []).forEach(function (c) {
      if (c.age !== "" && c.age != null && age >= num(c.age)) spend += num(c.amount) * sf;
    });
    return Math.max(0, spend);
  }
  function homePayoffAge(S) {
    return nn(S.homeMortgage) > 0 && nn(S.homeYears) > 0 ? num(S.age) + Math.ceil(nn(S.homeYears)) - 1 : null;
  }

  function federalTax(taxable, status, f) {
    var table = TAX.federal[status] || TAX.federal.single;
    var tax = 0, prev = 0;
    for (var i = 0; i < table.brackets.length; i++) {
      var cap = table.brackets[i][0] === null ? Infinity : table.brackets[i][0] * f;
      if (taxable <= prev) break;
      tax += (Math.min(taxable, cap) - prev) * table.brackets[i][1];
      prev = cap;
    }
    return tax;
  }

  function stateRate(S) {
    var t = S.tax || {};
    if (t.stateRate !== "" && t.stateRate !== null && t.stateRate !== undefined && !isNaN(Number(t.stateRate))) {
      return pct(t.stateRate);
    }
    var s = TAX.states[t.state];
    return s ? s[1] : 0;
  }

  // Income tax on a year's ordinary taxable income (before the standard deduction).
  function incomeTax(gross, S, f) {
    var status = (S.tax && S.tax.status) || "single";
    var table = TAX.federal[status] || TAX.federal.single;
    var taxable = Math.max(0, gross - table.standardDeduction * f);
    return federalTax(taxable, status, f) + taxable * stateRate(S);
  }

  /*
   * A loan's monthly payment (principal + interest) and how many months it runs.
   * - Payment typed (p.loanPayment): that is the payment. With Years left also typed, the
   *   loan ends after those years (like the home mortgage above), so fewer years left means
   *   an earlier payoff, never a bigger payment. With Years left blank, the payoff date
   *   follows from the balance, rate and payment.
   * - Payment blank: the balance is spread over the years left.
   * The balance and rate always give the interest part, for taxes.
   */
  function newLoanState(p) {
    var bal = nn(p.loanBalance), years = nn(p.loanYears), r = nn(p.loanRate) / 100 / 12;
    var pmt = 0, left = Infinity;
    if (bal > 0 && nn(p.loanPayment) > 0) {
      // A typed payment drives the schedule: the loan runs at that payment until it's paid, so a
      // remainder from a rounded payment is paid the next month, with its interest. Years left only
      // checks that the payment fits; checkLoans flags it when it doesn't.
      pmt = nn(p.loanPayment);
    } else if (bal > 0 && years > 0 && Math.round(years * 12) >= 1) {
      var n = Math.round(years * 12);
      pmt = r > 0 ? bal * r / (1 - Math.pow(1 + r, -n)) : bal / n;
      left = n;
    }
    return { bal: bal, pmt: pmt, r: r, left: left, payoffAge: bal > 0 ? null : undefined };
  }
  // What would still be owed after paying this much for this many years (negative: paid off early).
  function owedAfter(balance, ratePct, payment, years) {
    var r = nn(ratePct) / 1200, n = Math.round(nn(years) * 12), g = Math.pow(1 + r, n);
    return r > 0 ? balance * g - payment * (g - 1) / r : balance - payment * n;
  }
  // The most a payment rounded down by up to a dollar can leave owed after this many months.
  function roundingAllowance(ratePct, years) {
    var r = nn(ratePct) / 1200, n = Math.round(nn(years) * 12);
    return r > 0 ? (Math.pow(1 + r, n) - 1) / r : n;
  }
  // Loans whose numbers don't add up: a payment too small to finish in the years left, or one that
  // doesn't cover the interest. The page holds back results until these are fixed.
  function checkLoans(S) {
    var out = [];
    (S.properties || []).forEach(function (p, i) {
      var bal = nn(p.loanBalance), years = nn(p.loanYears), pay = nn(p.loanPayment), r = nn(p.loanRate) / 1200;
      if (!(bal > 0)) return;
      var name = p.name || ("Property " + (i + 1));
      // Years left that round to less than one month can't hold a payment schedule.
      if (years > 0 && Math.round(years * 12) < 1) { out.push({ index: i, name: name, kind: "term", years: years }); return; }
      if (!(pay > 0)) {
        if (!(years > 0)) out.push({ index: i, name: name, kind: "missing" });
        return;
      }
      if (pay <= bal * r + 0.005) { out.push({ index: i, name: name, kind: "interest", payment: pay, interest: bal * r }); return; }
      var owed = years > 0 ? owedAfter(bal, p.loanRate, pay, years) : 0;
      if (owed > Math.min(pay, roundingAllowance(p.loanRate, years))) {
        out.push({ index: i, name: name, kind: "short", payment: pay, years: years, owed: owed, needed: loanPayment(bal, p.loanRate, years) });
      }
    });
    return out;
  }
  // The payment that pays off this balance at this rate over this many years.
  function loanPayment(balance, ratePct, years) {
    var bal = nn(balance), n = Math.round(nn(years) * 12), r = nn(ratePct) / 100 / 12;
    if (bal <= 0 || n <= 0) return 0;
    return r > 0 ? bal * r / (1 - Math.pow(1 + r, -n)) : bal / n;
  }

  // One property for one year. Mutates the loan state.
  function propertyYear(p, loan, t, S, age) {
    var rg = Math.pow(1 + pct(S.rentGrowth), t);
    var eg = Math.pow(1 + pct(S.expenseGrowth), t);
    var gross = nn(p.units) * nn(p.rent) * 12 * rg;
    var collected = gross * (1 - Math.min(1, nn(p.vacancy) / 100));
    var opex = collected * nn(p.mgmt) / 100 + gross * (nn(p.maint) + nn(p.capex)) / 100 +
               (nn(p.propTax) + nn(p.insurance) + nn(p.otherExp)) * eg;
    var noi = collected - opex;
    var debt = 0, interest = 0;
    for (var m = 0; m < 12 && loan.bal > 0.005 && loan.left > 0; m++) {
      var i = loan.bal * loan.r;
      var principal = Math.min(loan.pmt - i, loan.bal);
      loan.bal -= principal;
      interest += i;
      debt += i + principal;
      loan.left--;
    }
    if (loan.left <= 0 && loan.bal > 0.005) { // years left have run out: what rounding left over goes with the last payment
      debt += loan.bal; loan.bal = 0;
    }
    if (loan.bal <= 0.005 && loan.payoffAge === null) { loan.bal = 0; loan.payoffAge = age; }
    var yearOwned = num(S.startYear) + t - num(p.yearBought);
    var depShare = Math.max(0, Math.min(1, DEPRECIATION_YEARS - yearOwned)); // 27 full years, then half a year
    var dep = (num(p.price) > 0 && num(p.yearBought) > 0 && yearOwned >= 0)
      ? num(p.price) * (1 - LAND_SHARE) / DEPRECIATION_YEARS * depShare : 0;
    return { gross: gross, noi: noi, debt: debt, cash: noi - debt, taxable: noi - interest - dep };
  }

  function otherIncomeYear(inc, t, age) {
    var start = inc.startAge === "" || inc.startAge == null ? -Infinity : num(inc.startAge);
    var end = inc.endAge === "" || inc.endAge == null ? Infinity : num(inc.endAge);
    if (age < start || age > end) return { cash: 0, taxable: 0, se: 0 };
    var amt = num(inc.amount) * Math.pow(1 + pct(inc.cola), t);
    var se = inc.type === "gig" ? amt * TAX.selfEmployment.netEarningsFactor * TAX.selfEmployment.rate : 0;
    // Half of self-employment tax comes off income before income tax.
    return { cash: amt, taxable: Math.max(0, amt * pct(inc.taxable) - se / 2), se: se };
  }

  /*
   * Simulate the plan, retiring at retireAge. Before retirement the portfolio grows
   * with returns and yearly savings. From retirement on, the portfolio covers
   * whatever spending and taxes the rentals and other income don't.
   */
  function runPlan(S, retireAge) {
    var props = S.properties || [], incs = S.incomes || [];
    var loans = props.map(newLoanState);
    var r = pct(S.returnRate), inf = pct(S.inflation), wt = pct(S.tax && S.tax.withdrawalTaxable);
    var portfolio = num(S.portfolio);
    var rows = [], depletedAge = null;
    for (var age = num(S.age), t = 0; age <= num(S.planAge); age++, t++) {
      var f = Math.pow(1 + inf, t);
      var spending = spendingYear(S, t, age, f);
      // The home mortgage payment in this year's spending (fixed dollars, until it is paid off).
      var homePay = (nn(S.homeMortgage) > 0 && t < nn(S.homeYears)) ? Math.min(spending, nn(S.homeMortgage) * 12) : 0;
      // Once the home is paid off, the payment it no longer needs is saved until retirement (fixed dollars).
      var homeFreed = (nn(S.homeMortgage) > 0 && nn(S.homeYears) > 0 && t >= nn(S.homeYears)) ? nn(S.homeMortgage) * 12 : 0;
      var rent = { gross: 0, noi: 0, debt: 0, cash: 0, taxable: 0 };
      var freed = 0; // loan payments no longer due because a loan was paid off (nominal; payments are fixed)
      props.forEach(function (p, i) {
        var y = propertyYear(p, loans[i], t, S, age);
        for (var k in rent) rent[k] += y[k];
        if (loans[i].pmt > 0) freed += Math.max(0, loans[i].pmt * 12 - y.debt);
      });
      var other = { cash: 0, taxable: 0, se: 0 };
      incs.forEach(function (inc) {
        var y = otherIncomeYear(inc, t, age);
        other.cash += y.cash; other.taxable += y.taxable; other.se += y.se;
      });
      var base = rent.cash + other.cash - other.se;
      var taxableBase = Math.max(0, rent.taxable) + other.taxable;
      // Withdrawal needed so that income + withdrawal - taxes = spending.
      var tax0 = incomeTax(taxableBase, S, f);
      var need = 0;
      for (var it = 0; it < 30; it++) {
        var next = Math.max(0, spending - base + incomeTax(taxableBase + need * wt, S, f));
        if (Math.abs(next - need) < 0.5) { need = next; break; }
        need = next;
      }
      // The same year's gap with no loan payments (rentals or home), so the FI number can count
      // each payment only until its loan is paid off.
      var needNoDebt = 0;
      if (rent.debt > 0 || homePay > 0) {
        for (var it2 = 0; it2 < 30; it2++) {
          var next2 = Math.max(0, spending - homePay - base - rent.debt + incomeTax(taxableBase + needNoDebt * wt, S, f));
          if (Math.abs(next2 - needNoDebt) < 0.5) { needNoDebt = next2; break; }
          needNoDebt = next2;
        }
      } else needNoDebt = need;
      var surplus = need === 0 ? Math.max(0, base - tax0 - spending) : 0;
      var taxes = incomeTax(taxableBase + need * wt, S, f);
      var retired = age >= retireAge;
      var startBal = portfolio, withdrawal = 0;
      if (!retired) {
        // Savings include today's rental cash flow; once a loan is paid off, its payment is saved too.
        // S.savingsChangeFixed (fixed dollars a year, not raised with inflation) is set only by the
        // refinance tool, for a loan payment that changes; plans from the calculator don't have it.
        portfolio = portfolio * (1 + r) + num(S.savings) * f + num(S.savingsChangeFixed) + freed + homeFreed;
      } else {
        withdrawal = need;
        portfolio = (portfolio - need + surplus) * (1 + r);
        if (portfolio < 0 && depletedAge === null) depletedAge = age;
        if (portfolio < 0) portfolio = 0;
      }
      rows.push({
        age: age, year: num(S.startYear) + t, f: f, retired: retired,
        spending: spending, rentGross: rent.gross, rentNoi: rent.noi, rentDebt: rent.debt,
        rentCash: rent.cash, otherCash: other.cash, seTax: other.se, taxes: taxes,
        gap: need, gapNoDebt: needNoDebt, freedPayments: retired ? 0 : freed + homeFreed, withdrawal: withdrawal, surplus: retired ? surplus : 0,
        portfolioStart: startBal, portfolioEnd: portfolio
      });
    }
    var payoffs = props.map(function (p, i) {
      return { name: p.name || ("Property " + (i + 1)), payoffAge: loans[i].payoffAge };
    });
    var hp = homePayoffAge(S);
    if (hp !== null) payoffs.push({ name: "Your home", payoffAge: hp, home: true });
    return { rows: rows, depletedAge: depletedAge, payoffs: payoffs };
  }

  // Your age and the age to plan to must both be filled in, with the plan age later.
  function agesOk(S) {
    return S.age !== "" && S.age != null && S.planAge !== "" && S.planAge != null && num(S.age) > 0 && num(S.planAge) > num(S.age);
  }
  function analyze(S) {
    if (!agesOk(S)) return { invalid: "ages", loanProblems: checkLoans(S) };
    var now = runPlan(S, num(S.age)); // retire-today run gives the yearly income gap
    var y0 = now.rows[0];
    var swr = pct(S.swr) || 0.04;
    var fiAge = null, plan = null;
    for (var a = num(S.age); a <= num(S.planAge); a++) {
      var run = runPlan(S, a);
      if (run.depletedAge === null) { fiAge = a; plan = run; break; }
    }
    if (!plan) plan = runPlan(S, num(S.planAge) + 1);
    // Smallest yearly gap after every mortgage is paid off, in today's dollars.
    var lastPayoff = now.payoffs.reduce(function (m, p) {
      return p.payoffAge == null ? m : Math.max(m, p.payoffAge);
    }, -Infinity);
    var afterPayoff = null;
    if (lastPayoff > -Infinity) {
      var row = now.rows.filter(function (r) { return r.age === lastPayoff + 1; })[0];
      if (row) afterPayoff = { age: row.age, gapReal: row.gap / row.f, fiNumberReal: row.gap / row.f / swr };
    }
    // FI number: savings for the gap without loan or home mortgage payments at the withdrawal rate, plus
    // today's value of the extra the loans need until each is paid off (at the return rate).
    var loanPart = now.rows.reduce(function (s, row, t) {
      return s + Math.max(0, row.gap - row.gapNoDebt) / Math.pow(1 + pct(S.returnRate), t);
    }, 0);
    return {
      fiAge: fiAge,
      plan: plan,
      today: {
        spending: y0.spending, rentCash: y0.rentCash, otherCash: y0.otherCash,
        taxes: y0.taxes + y0.seTax, gap: y0.gap,
        fiNumber: y0.gapNoDebt / swr + loanPart, loanPart: loanPart, classicNumber: y0.spending / swr
      },
      afterPayoff: afterPayoff,
      payoffs: now.payoffs,
      loanProblems: checkLoans(S),
      gapByAge: now.rows.map(function (r) { return { age: r.age, gapReal: r.gap / r.f }; })
    };
  }

  var API = { analyze: analyze, runPlan: runPlan, incomeTax: incomeTax, federalTax: federalTax, loanPayment: loanPayment,
    checkLoans: checkLoans, agesOk: agesOk };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.FireCalc = API;
})(this);
