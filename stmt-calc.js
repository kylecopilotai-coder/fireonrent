/* FIRE on Rent: statement check math. Reads a manager's or bank's statement
   (CSV), and matches its lines to the owner ledger in a rental budget file.
   Pure functions, no page code. Nothing leaves the visitor's device. */
(function (global) {
  "use strict";
  var C = global.BudgetCalc || (typeof require !== "undefined" ? require("./budgetcalc.js") : null);

  // ---- CSV -------------------------------------------------------------------
  function parseCSV(text) {
    text = String(text || "").replace(/^﻿/, "");
    var delim = ",";
    var first = text.split(/\r?\n/)[0] || "";
    if ((first.match(/;/g) || []).length > (first.match(/,/g) || []).length) delim = ";";
    else if ((first.match(/\t/g) || []).length > (first.match(/,/g) || []).length) delim = "\t";
    var rows = [], row = [], cell = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.some(function (c) { return c.trim() !== ""; })) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell);
    if (row.some(function (c) { return c.trim() !== ""; })) rows.push(row);
    return rows.slice(0, 20000).map(function (r) { return r.map(function (c) { return c.trim(); }); });
  }

  // ---- Dates and amounts -----------------------------------------------------
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  function pad(x) { return String(x).padStart(2, "0"); }
  function iso(y, m, d) {
    y = Number(y); m = Number(m); d = Number(d);
    if (y < 100) y += 2000;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100)) return null;
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return null;
    return y + "-" + pad(m) + "-" + pad(d);
  }
  // order: "mdy" (US, default) or "dmy" for 01/02/2026 style dates.
  function parseDate(s, order) {
    s = String(s || "").trim();
    var m;
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) return iso(m[1], m[2], m[3]);
    if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/.exec(s)))
      return order === "dmy" ? iso(m[3], m[2], m[1]) : iso(m[3], m[1], m[2]);
    if ((m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s))) {
      var mo = MONTHS[m[1].slice(0, 4).toLowerCase()] || MONTHS[m[1].slice(0, 3).toLowerCase()];
      if (mo) return iso(m[3], mo, m[2]);
    }
    if ((m = /^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]+(\d{2,4})/.exec(s)) && MONTHS[m[2].slice(0, 3).toLowerCase()])
      return iso(m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], m[1]);
    return null;
  }
  function cents(v) { var n = C.num(v); return n == null ? null : Math.round(n * 100); }
  function amountOf(s) {
    s = String(s == null ? "" : s).trim().replace(/\u2212/g, "-");
    if (!s) return null;
    var neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s) || /\bDR\b/i.test(s);
    s = s.replace(/\bCR\b|\bDR\b/ig, "").replace(/[()$\s,-]/g, "").replace(/[^\d.]/g, "");
    if (!s || isNaN(Number(s))) return null;
    return (neg ? -1 : 1) * Number(s);
  }

  // ---- Column guessing -------------------------------------------------------
  function guessColumns(header) {
    var g = { date: -1, description: -1, amount: -1, moneyIn: -1, moneyOut: -1, hasHeader: false };
    var hs = (header || []).map(function (x) { return String(x).toLowerCase(); });
    hs.forEach(function (x, i) {
      if (g.date < 0 && /date|posted/.test(x)) g.date = i;
      else if (g.description < 0 && /desc|memo|detail|payee|narrative|transaction|name|reference/.test(x)) g.description = i;
      else if (g.moneyIn < 0 && /credit|deposit|money in|paid in|receipt|income|\bin\b/.test(x)) g.moneyIn = i;
      else if (g.moneyOut < 0 && /debit|withdraw|money out|paid out|payment|expense|charge|\bout\b/.test(x)) g.moneyOut = i;
      else if (g.amount < 0 && /amount|amt|net|value/.test(x)) g.amount = i;
    });
    g.hasHeader = g.date >= 0 || g.amount >= 0 || g.moneyIn >= 0;
    if (!g.hasHeader && header) {
      // No header row: guess from the cells themselves.
      header.forEach(function (c, i) {
        if (g.date < 0 && parseDate(c)) g.date = i;
        else if (g.amount < 0 && amountOf(c) != null && /\d/.test(c)) g.amount = i;
        else if (g.description < 0 && /[a-z]/i.test(c)) g.description = i;
      });
    }
    if (g.amount >= 0 && (g.moneyIn >= 0 || g.moneyOut >= 0)) g.amount = -1;   // prefer the two-column layout
    return g;
  }

  // map: { date, description, amount, moneyIn, moneyOut, hasHeader, dateOrder, flip }
  // Returns lines with amount in dollars: + money in to the account, - money out.
  function toLines(rows, map) {
    var out = [], skipped = 0;
    rows.forEach(function (r, idx) {
      if (idx === 0 && map.hasHeader) return;
      var date = parseDate(r[map.date], map.dateOrder);
      var amt = null;
      if (map.amount >= 0) amt = amountOf(r[map.amount]);
      else {
        var i = map.moneyIn >= 0 ? amountOf(r[map.moneyIn]) : null, o = map.moneyOut >= 0 ? amountOf(r[map.moneyOut]) : null;
        if (i != null || o != null) amt = Math.abs(i || 0) - Math.abs(o || 0);
      }
      if (!date || amt == null || amt === 0) { skipped++; return; }
      if (map.flip) amt = -amt;
      out.push({ id: "s" + out.length, date: date, description: map.description >= 0 ? String(r[map.description] || "").slice(0, 200) : "", amount: Math.round(amt * 100) / 100 });
    });
    return { lines: out, skipped: skipped };
  }

  // ---- Matching ---------------------------------------------------------------
  function dayNum(isoDate) { var p = isoDate.split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000; }
  function ledgerAmount(e) { return Math.round(((C.num(e.cashIn) || 0) - (C.num(e.cashOut) || 0)) * 100); }

  // opts: { days: 5, source: "" (any) or a source name }
  function match(lines, ledger, opts) {
    opts = opts || {};
    var days = opts.days == null ? 5 : Number(opts.days);
    if (!lines.length) return { matched: [], statementOnly: [], ledgerOnly: [], near: [], range: null };
    var dates = lines.map(function (l) { return l.date; }).sort();
    var range = { from: dates[0], to: dates[dates.length - 1] };
    var entries = (ledger || []).map(function (e, i) { return { i: i, e: e, cents: ledgerAmount(e), day: /^\d{4}-\d{2}-\d{2}/.test(e.date || "") ? dayNum(String(e.date).slice(0, 10)) : null, used: false }; })
      .filter(function (x) { return x.day != null && x.cents !== 0; });
    var isTransfer = function (x) { return C.TRANSFER_CATEGORIES.indexOf(x.e.category) >= 0; };
    var matched = [], left = [];
    lines.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (l) {
      var lc = Math.round(l.amount * 100), ld = dayNum(l.date), best = null;
      // What the statement line reads as: a transfer (owner payout, funding, deposit),
      // something else (rent, a repair...), or unknown (null).
      var lg = rawGuess(l), lineTransfer = lg ? C.TRANSFER_CATEGORIES.indexOf(lg) >= 0 : null;
      entries.forEach(function (x) {
        if (x.used) return;
        // A transfer in the ledger and a line that reads as rent or a cost (or the other way
        // round) are never matched automatically, even with the same amount and date.
        // They are left as close calls for a person to check.
        if (lineTransfer !== null && lineTransfer !== isTransfer(x)) return;
        // A line with no clue in its description ("ACH CREDIT") is never matched to a transfer
        // automatically, even with the same amount and date: it's left as a close call to confirm.
        if (lineTransfer === null && isTransfer(x)) return;
        var same = x.cents === lc || (isTransfer(x) && Math.abs(x.cents) === Math.abs(lc));
        if (!same) return;
        var gap = Math.abs(x.day - ld);
        if (gap > days) return;
        var score = gap + (opts.source && x.e.source !== opts.source ? 0.5 : 0);
        if (!best || score < best.score) best = { x: x, score: score, gap: gap };
      });
      if (best) { best.x.used = true; matched.push({ line: l, entry: best.x.e, index: best.x.i, daysApart: best.gap }); }
      else left.push(l);
    });
    var ledgerOnly = entries.filter(function (x) {
      return !x.used && x.day >= dayNum(range.from) && x.day <= dayNum(range.to) && (!opts.source || x.e.source === opts.source);
    });
    // Close calls: same date window, amounts within 10% (or $25). Often a typo or a fee taken out.
    var near = [];
    left.forEach(function (l) {
      var lc = Math.round(l.amount * 100), ld = dayNum(l.date);
      // Any unmatched entry within the day window, also just outside the statement's dates,
      // so a transfer a day before the statement's first line still shows as a close call.
      entries.forEach(function (x) {
        if (x.used || x.near || (opts.source && x.e.source !== opts.source)) return;
        if (Math.sign(x.cents) !== Math.sign(lc) && !isTransfer(x)) return;
        var diff = Math.abs(Math.abs(x.cents) - Math.abs(lc));
        if (Math.abs(x.day - ld) <= days && diff <= Math.max(2500, Math.abs(lc) * 0.1)) {
          x.near = true; l.near = true;
          near.push({ line: l, entry: x.e, index: x.i, difference: (Math.abs(lc) - Math.abs(x.cents)) / 100 * Math.sign(lc || 1) });
        }
      });
    });
    return {
      matched: matched,
      near: near,
      statementOnly: left.filter(function (l) { return !l.near; }),
      ledgerOnly: ledgerOnly.filter(function (x) { return !x.near; }).map(function (x) { return { entry: x.e, index: x.i }; }),
      range: range
    };
  }

  // ---- Turning a statement line into a ledger entry ---------------------------
  var GUESSES = [
    [/owner (draw|distribution|payout|disbursement)|distribution to owner|owner payment|payout/i, "Owner payout"],
    [/owner (contribution|funds|funding)|contribution from owner/i, "Owner funding"],
    [/security deposit|deposit (held|refund|return)/i, "Security deposit"],
    [/management fee|mgmt|mgt fee|managment/i, "Management fees"],
    [/leasing|tenant placement|new lease fee|commission/i, "Leasing commissions"],
    [/late fee|pet rent|laundry|parking|application fee|other income/i, "Other income"],
    [/\brent/i, "Rent"],
    [/snow|plow|lawn|landscap|mow|grounds/i, "Grounds and snow"],
    [/clean|paint|turnover/i, "Cleaning and maintenance"],
    [/repair|plumb|electric(ian)? (service|repair)|hvac|furnace (service|repair)|fix|handyman|maint/i, "Repairs"],
    [/insur/i, "Insurance"],
    [/property tax|school tax|county tax|town tax|tax bill|taxes/i, "Property tax"],
    [/replace(ment)?|install(ation|ed)?|upgrade|water heater|new (roof|furnace|boiler|windows?|siding)/i, "Capital project"],
    [/water|sewer|electric|gas|utility|utilities|trash|garbage|refuse/i, "Utilities"],
    // A whole mortgage or loan payment is interest plus principal, and only the interest
    // goes on Schedule E line 12. These get no automatic category: the person splits them.
    [/\b(mortgage|loan)\b.*\b(payment|pmt|pymt)\b|\b(payment|pmt|pymt)\b.*\b(mortgage|loan)\b/i, ""],
    // An escrow payment is part of the loan payment (tax and insurance held by the lender): split it too.
    [/\bescrow\b/i, ""],
    // Loan servicers whose bank lines often don't say "mortgage".
    [/\b(mr\.? ?cooper|nationstar|newrez|shellpoint|pennymac|loancare|cenlar|dovenmuehle)\b/i, ""],
    [/interest/i, "Mortgage interest"],
    [/mortgage|loan/i, ""],
    [/bank fee|service charge|account fee|wire fee|admin/i, "Admin and bank fees"],
    [/advertis|listing/i, "Advertising"],
    [/supplies|hardware|home depot|lowe/i, "Supplies"],
    [/legal|attorney|lawyer|accountant|cpa|bookkeep/i, "Legal and professional fees"]
  ];
  // The first rule that fits the description, or null when none does.
  // "" means the line needs a person to pick (a whole loan payment).
  function rawGuess(line) {
    var d = line.description || "";
    for (var i = 0; i < GUESSES.length; i++) if (GUESSES[i][0].test(d)) {
      var c = GUESSES[i][1];
      if (c === "Rent" && line.amount < 0) continue;
      // Interest coming in (a bank account paying interest) is income, not mortgage interest.
      if (c === "Mortgage interest" && line.amount > 0) return "Other income";
      return c;
    }
    return null;
  }
  function guessCategory(line) {
    var c = rawGuess(line);
    if (c !== null) return c;
    return line.amount >= 0 ? "Other income" : "Other expense";
  }
  // Returns null when there's no category to use (a loan payment nobody has split yet).
  function toEntry(line, category, source) {
    var cat = C.LEDGER_CATEGORIES.indexOf(category) >= 0 ? category : guessCategory(line);
    if (C.LEDGER_CATEGORIES.indexOf(cat) < 0) return null;
    var a = Math.abs(line.amount);
    // Owner payouts reach the owner as money in, even when a manager's statement shows them as money out.
    var asIn = cat === "Owner payout" ? true : cat === "Owner funding" ? false : line.amount > 0;
    // Bank interest earned isn't rental income, so it isn't tagged for Schedule E (it usually goes on Schedule B).
    var interestEarned = cat === "Other income" && line.amount > 0 && /interest/i.test(line.description || "");
    return { date: line.date, category: cat, scheduleE: interestEarned ? "" : C.CATEGORY_LINE[cat], unit: "", description: line.description || "",
      cashIn: asIn ? a : "", cashOut: asIn ? "" : a, source: source || "Statement" };
  }

  // Made-up manager statement for the made-up sample property: a few lines don't match on purpose.
  function sampleStatement() {
    return [
      "Date,Description,Money in,Money out",
      "01/05/2026,Rent collected - 3 units,4000.00,",
      "01/09/2026,Snow plowing (2 visits),,260.00",
      "01/31/2026,Management fee January,,320.00",
      "03/01/2026,Rent collected - Units 1 and 3,2600.00,",
      "03/18/2026,Paint and cleaning Unit 2,,640.00",
      "05/12/2026,Water heater replacement Unit 3,,2200.00",
      "09/02/2026,Pet rent Unit 1,50.00,",
      "11/03/2026,Kitchen faucet repair Unit 1,,195.00",
      "11/30/2026,Management fee November,,320.00"
    ].join("\n");
  }

  var api = { parseCSV: parseCSV, parseDate: parseDate, amountOf: amountOf, cents: cents, guessColumns: guessColumns, toLines: toLines,
    match: match, guessCategory: guessCategory, toEntry: toEntry, sampleStatement: sampleStatement };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.StatementCheck = api;
})(typeof window !== "undefined" ? window : globalThis);
