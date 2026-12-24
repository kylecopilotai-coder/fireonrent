/* FIRE on Rent: year-end tax summary math. Reads a rental budget file's owner
   ledger and groups it by IRS Schedule E line. Pure functions, no page code.
   An estimate to help someone prepare, not a tax return or tax advice. */
(function (global) {
  "use strict";
  var C = global.BudgetCalc || (typeof require !== "undefined" ? require("./budgetcalc.js") : null);

  function n(v) { return C.num(v) || 0; }
  function round2(v) { return Math.round(v * 100) / 100; }

  // Years that have ledger entries, newest first.
  function years(d) { return C.ledgerYears(d.ledger || []); }

  function summary(d, year) {
    var y = String(year);
    var lines = {}, leftOut = {}, months = {}, count = 0;
    C.SCHEDULE_E_ORDER.forEach(function (l) { if (l) lines[l] = { line: l, label: C.SCHEDULE_E[l], amount: 0, entries: [] }; });
    (d.ledger || []).forEach(function (e) {
      if (String(e.date || "").slice(0, 4) !== y) return;
      count++;
      var mo = String(e.date).slice(5, 7); if (/^\d\d$/.test(mo)) months[mo] = 1;
      var i = n(e.cashIn), o = n(e.cashOut);
      var cat = C.LEDGER_CATEGORIES.indexOf(e.category) >= 0 ? e.category : C.FALLBACK_CATEGORY;
      var line = C.entryLine(e);
      var isTransfer = C.TRANSFER_CATEGORIES.indexOf(cat) >= 0;
      if (isTransfer || !line) {
        var k = cat;
        var lo = leftOut[k] || (leftOut[k] = { category: k, cashIn: 0, cashOut: 0, entries: 0, note: C.CATEGORY_NOTES[k] || "" });
        lo.cashIn += i; lo.cashOut += o; lo.entries++;
        return;
      }
      var amt = (line === "3" || line === "4") ? i - o : o - i;
      lines[line].amount += amt;
      lines[line].entries.push({ date: e.date, category: cat, description: e.description || "", unit: e.unit || "", amount: amt });
    });
    var income = 0, expenses = 0;
    Object.keys(lines).forEach(function (l) {
      lines[l].amount = round2(lines[l].amount);
      if (l === "3" || l === "4") income += lines[l].amount; else expenses += lines[l].amount;
    });
    income = round2(income); expenses = round2(expenses);

    // Checks a preparer would ask about. Each is a gentle "look at this", not an error.
    var checks = [];
    var monthCount = Object.keys(months).length;
    if (count === 0) checks.push("There are no ledger entries for " + y + ". Add them on the Owner ledger tab of the rental budget page, then load the file again.");
    else if (monthCount < 12) checks.push("Ledger entries cover " + monthCount + " of 12 months of " + y + ". If the property was rented all year, some months may be missing.");
    if (count && !lines["9"].amount) checks.push("No insurance (line 9) is recorded for " + y + ".");
    if (count && !lines["16"].amount) checks.push("No property tax (line 16) is recorded for " + y + ".");
    var hist = (d.history || []).filter(function (r) { return String(r.month || "").slice(0, 4) === y; });
    var histRent = hist.reduce(function (s, r) { return s + n(r.rent) + n(r.otherIncome); }, 0);
    var histMortgage = hist.reduce(function (s, r) { return s + n(r.mortgage); }, 0);
    if (count && histMortgage > 0 && !lines["12"].amount)
      checks.push("Your monthly history shows mortgage payments in " + y + ", but the ledger has no mortgage interest (line 12). Your lender's year-end statement (Form 1098) shows the interest.");
    if (count && hist.length >= 11 && histRent > 0 && Math.abs(histRent - income) > Math.max(100, histRent * 0.02))
      checks.push("Rent in your monthly history for " + y + " (" + Math.round(histRent).toLocaleString("en-US") + ") differs from rent in the ledger (" +
        Math.round(income).toLocaleString("en-US") + "). One of them may be missing entries.");
    if (leftOut["Capital project"]) checks.push("Capital projects are left out. Big improvements are usually depreciated over years rather than deducted at once. Ask your preparer how to handle them.");
    checks.push("Depreciation (line 18) isn't figured here. The depreciation and basis tracker on the Tools page works it out from the purchase price, land value and improvements, using this same file.");

    return {
      year: Number(year), entries: count, months: monthCount,
      lines: C.SCHEDULE_E_ORDER.filter(function (l) { return l; }).map(function (l) { return lines[l]; }),
      income: income, expenses: expenses, net: round2(income - expenses),
      leftOut: Object.keys(leftOut).map(function (k) { leftOut[k].cashIn = round2(leftOut[k].cashIn); leftOut[k].cashOut = round2(leftOut[k].cashOut); return leftOut[k]; }),
      checks: checks
    };
  }

  // Rows for a CSV download.
  function csvRows(s, propertyName) {
    var rows = [["FIRE on Rent year-end summary", propertyName || "", String(s.year)],
      ["This summary is an estimate to help you prepare. Have a tax professional review it before you file."], [],
      ["Schedule E line", "Name", "Amount"]];
    s.lines.forEach(function (l) { if (l.amount || l.line === "3") rows.push([l.line, l.label, l.amount.toFixed(2)]); });
    rows.push(["", "Total expenses (lines 5 to 19, before depreciation)", s.expenses.toFixed(2)]);
    rows.push(["", "Income minus expenses, before depreciation", s.net.toFixed(2)]);
    rows.push([]);
    rows.push(["Left out", "Money in", "Money out"]);
    s.leftOut.forEach(function (o) { rows.push([o.category, o.cashIn.toFixed(2), o.cashOut.toFixed(2)]); });
    rows.push([]);
    rows.push(["Date", "Schedule E line", "Category", "Unit", "Description", "Amount"]);
    s.lines.forEach(function (l) {
      l.entries.forEach(function (e) { rows.push([e.date, l.line, e.category, e.unit, e.description, e.amount.toFixed(2)]); });
    });
    return rows;
  }

  var api = { years: years, summary: summary, csvRows: csvRows };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.TaxSummary = api;
})(typeof window !== "undefined" ? window : globalThis);
