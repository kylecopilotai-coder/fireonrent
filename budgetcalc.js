/* FIRE on Rent: rental operating budget math. Pure functions, no page code,
   so the same math can be tested outside the browser. All figures are cash
   per month or per year; a blank entry means "unknown", never zero. */
(function (global) {
  "use strict";

  var SCHEMA_VERSION = 1;
  var TOOL = "rental-budget";

  // Schedule E (Form 1040), Part I line labels, from the 2025 form. Tags are a starting
  // point for the owner's tax preparer, not tax advice. "" means not on Schedule E.
  var TAX_TAG_SET = "schedule-e-2025";
  var SCHEDULE_E = {
    "3": "Rents received", "4": "Royalties received", "5": "Advertising", "6": "Auto and travel",
    "7": "Cleaning and maintenance", "8": "Commissions", "9": "Insurance", "10": "Legal and other professional fees",
    "11": "Management fees", "12": "Mortgage interest", "13": "Other interest", "14": "Repairs", "15": "Supplies",
    "16": "Taxes", "17": "Utilities", "18": "Depreciation", "19": "Other", "": "Not on Schedule E"
  };
  var SCHEDULE_E_ORDER = ["3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", ""];
  function lineLabel(l) { l = l == null ? "" : String(l); return l ? "Line " + l + ": " + SCHEDULE_E[l] : SCHEDULE_E[""]; }

  // Ledger category -> its usual Schedule E line. Each entry also keeps its own line,
  // so a person can change it for one entry.
  var CATEGORY_LINES = [
    ["Rent", "3"], ["Other income", "3"], ["Advertising", "5"], ["Auto and travel", "6"],
    ["Cleaning and maintenance", "7"], ["Grounds and snow", "7"], ["Leasing commissions", "8"], ["Insurance", "9"],
    ["Legal and professional fees", "10"], ["Management fees", "11"], ["Mortgage interest", "12"], ["Repairs", "14"],
    ["Supplies", "15"], ["Property tax", "16"], ["Utilities", "17"], ["Admin and bank fees", "19"], ["Other expense", "19"],
    ["Capital project", ""], ["Mortgage principal", ""], ["Security deposit", ""], ["Owner payout", ""], ["Owner funding", ""]
  ];
  var LEDGER_CATEGORIES = CATEGORY_LINES.map(function (c) { return c[0]; });
  var CATEGORY_LINE = {};
  CATEGORY_LINES.forEach(function (c) { CATEGORY_LINE[c[0]] = c[1]; });
  var FALLBACK_CATEGORY = "Other expense";
  // Money that passes through but isn't income or cost: shown, never counted in the totals.
  var TRANSFER_CATEGORIES = ["Owner payout", "Owner funding", "Security deposit"];
  // Notes shown with entries that aren't on Schedule E.
  var CATEGORY_NOTES = {
    "Capital project": "Big improvements are usually depreciated over years (line 18), not deducted at once.",
    "Mortgage principal": "Principal isn't deductible. Only interest goes on line 12."
  };

  // Lines for the budget's own rows, and for the monthly history columns. Saved in each file.
  var BUDGET_LINES = { scheduledRent: "3", mgmt: "11", admin: "19", grounds: "7", repairs: "14", propertyTax: "16",
    insurance: "9", utilities: "17", otherRecurring: "19", mortgageMonthly: "12", capitalReserve: "" };
  var HISTORY_LINES = { rent: "3", otherIncome: "3", opCosts: "several", projects: "", mortgage: "12",
    ownerPayouts: "", ownerFunding: "" };

  var HISTORY_FIELDS = ["rent", "otherIncome", "opCosts", "projects", "mortgage", "ownerPayouts", "ownerFunding"];

  function num(v) {
    if (v === "" || v == null) return null;
    var n = typeof v === "number" ? v : Number(String(v).replace(/[$,\s]/g, ""));
    return isFinite(n) ? n : null;
  }
  function add(a, b) { return a == null ? b : b == null ? a : a + b; }
  function sub(a, b) { return a == null || b == null ? null : a - b; }

  // ---- Monthly history ------------------------------------------------------
  function historyRow(r) {
    var income = add(num(r.rent), num(r.otherIncome));
    var margin = sub(income, num(r.opCosts));
    var afterDebt = margin == null ? null : margin - (num(r.projects) || 0) - (num(r.mortgage) || 0);
    return { income: income, margin: margin, afterDebt: afterDebt };
  }

  // ---- Annual snapshot: one column per year in the history ------------------
  function annualSnapshot(history) {
    var years = {};
    (history || []).forEach(function (r) {
      var m = /^(\d{4})-(\d{2})$/.exec(String(r.month || ""));
      if (!m) return;
      var y = m[1];
      var t = years[y] || (years[y] = { year: Number(y), months: 0, income: null, margin: null, afterDebt: null });
      t.months++;
      HISTORY_FIELDS.forEach(function (f) { t[f] = add(t[f] === undefined ? null : t[f], num(r[f])); });
      var c = historyRow(r);
      t.income = add(t.income, c.income);
      t.margin = add(t.margin, c.margin);
      t.afterDebt = add(t.afterDebt, c.afterDebt);
    });
    return Object.keys(years).sort().map(function (y) {
      var t = years[y];
      HISTORY_FIELDS.forEach(function (f) { if (t[f] === undefined) t[f] = null; });
      return t;
    });
  }

  // ---- Next-year budget -----------------------------------------------------
  function budget(b) {
    b = b || {};
    var units = b.units || [];
    var rentMonthly = units.reduce(function (s, u) { return s + (num(u.rent) || 0); }, 0);
    var scheduled = rentMonthly * 12;
    var vacancy = scheduled * (num(b.vacancyPct) || 0) / 100;
    var effective = scheduled - vacancy;
    var mgmt = effective * (num(b.mgmtPct) || 0) / 100;
    var lines = [
      ["Management fees", mgmt, BUDGET_LINES.mgmt],
      ["Admin and bank fees", num(b.admin) || 0, BUDGET_LINES.admin],
      ["Grounds and snow", num(b.grounds) || 0, BUDGET_LINES.grounds],
      ["Routine repairs and inspections", num(b.repairs) || 0, BUDGET_LINES.repairs],
      ["Property tax", num(b.propertyTax) || 0, BUDGET_LINES.propertyTax],
      ["Insurance", num(b.insurance) || 0, BUDGET_LINES.insurance],
      ["Utilities you pay", num(b.utilities) || 0, BUDGET_LINES.utilities],
      ["Other recurring costs", num(b.otherRecurring) || 0, BUDGET_LINES.otherRecurring]
    ];
    var opCosts = lines.reduce(function (s, l) { return s + l[1]; }, 0);
    var margin = effective - opCosts;
    var debt = (num(b.mortgageMonthly) || 0) * 12;
    var reserve = num(b.capitalReserve) || 0;
    // Main lines still blank. A blank means unknown, so the totals leave them out until they're filled in.
    var missing = [["vacancyPct", "vacancy"], ["mgmtPct", "management fee"], ["repairs", "routine repairs"], ["propertyTax", "property tax"],
      ["insurance", "insurance"], ["mortgageMonthly", "mortgage payment"], ["capitalReserve", "capital reserve"]]
      .filter(function (f) { return num(b[f[0]]) == null; }).map(function (f) { return f[1]; });
    return {
      missing: missing,
      scheduled: scheduled, vacancy: vacancy, effective: effective, costLines: lines,
      opCosts: opCosts, margin: margin, debt: debt, reserve: reserve,
      afterDebt: margin - debt - reserve,
      expenseRatio: effective > 0 ? opCosts / effective : null
    };
  }

  // ---- Owner ledger ---------------------------------------------------------
  function ledgerYears(ledger) {
    var ys = {};
    (ledger || []).forEach(function (e) { var y = String(e.date || "").slice(0, 4); if (/^\d{4}$/.test(y)) ys[y] = 1; });
    return Object.keys(ys).sort().reverse();
  }
  function ledgerTotals(ledger, year) {
    var byCat = {}, byLine = {}, cashIn = 0, cashOut = 0, transfersIn = 0, transfersOut = 0;
    (ledger || []).forEach(function (e) {
      if (year && String(e.date || "").slice(0, 4) !== String(year)) return;
      var i = num(e.cashIn) || 0, o = num(e.cashOut) || 0;
      var cat = LEDGER_CATEGORIES.indexOf(e.category) >= 0 ? e.category : FALLBACK_CATEGORY;
      var c = byCat[cat] || (byCat[cat] = { cashIn: 0, cashOut: 0 });
      c.cashIn += i; c.cashOut += o;
      if (TRANSFER_CATEGORIES.indexOf(cat) >= 0) { transfersIn += i; transfersOut += o; return; }
      cashIn += i; cashOut += o;
      var line = entryLine(e);
      if (line) byLine[line] = (byLine[line] || 0) + (line === "3" || line === "4" ? i - o : o - i);
    });
    var income = (byLine["3"] || 0) + (byLine["4"] || 0), expenses = 0;
    Object.keys(byLine).forEach(function (l) { if (l !== "3" && l !== "4") expenses += byLine[l]; });
    return { byCategory: byCat, byLine: byLine, scheduleE: { income: income, expenses: expenses, net: income - expenses },
      cashIn: cashIn, cashOut: cashOut, net: cashIn - cashOut,
      transfersIn: transfersIn, transfersOut: transfersOut };
  }

  // The line an entry is tagged with: its own if set, else its category's usual line.
  function entryLine(e) {
    if (e && typeof e.scheduleE === "string" && SCHEDULE_E.hasOwnProperty(e.scheduleE)) return e.scheduleE;
    var cat = e && LEDGER_CATEGORIES.indexOf(e.category) >= 0 ? e.category : FALLBACK_CATEGORY;
    return CATEGORY_LINE[cat];
  }

  // Written into every downloaded file so a later tax summary can read it without guessing.
  function taxTags() {
    return { set: TAX_TAG_SET, form: "Schedule E (Form 1040), Part I", budget: Object.assign({}, BUDGET_LINES),
      history: Object.assign({}, HISTORY_LINES), categories: Object.assign({}, CATEGORY_LINE) };
  }

  // ---- File data ------------------------------------------------------------
  function blankData(year) {
    year = year || new Date().getFullYear() + 1;
    return {
      property: { name: "", notes: "" },
      budget: { year: year, units: [{ label: "Unit 1", rent: "" }], vacancyPct: 5, mgmtPct: 0,
        admin: "", grounds: "", repairs: "", propertyTax: "", insurance: "", utilities: "", otherRecurring: "", mortgageMonthly: "", capitalReserve: "" },
      history: [],
      ledger: [],
      finalized: []
    };
  }

  // Made-up numbers for a made-up triplex. Not anyone's real property.
  function sampleData() {
    var d = blankData(2027);
    d.property = { name: "Maple Street triplex (sample)", notes: "Sample numbers only. Replace them with your own, then download your file." };
    d.budget = { year: 2027, units: [
        { label: "Unit 1", rent: 1275 }, { label: "Unit 2", rent: 1325 }, { label: "Unit 3", rent: 1400 }],
      vacancyPct: 5, mgmtPct: 8, admin: 300, grounds: 2400, repairs: 3600, propertyTax: 5800, insurance: 2200, utilities: 1600,
      otherRecurring: 600, mortgageMonthly: 1650, capitalReserve: 3000 };
    var hist = [];
    for (var y = 2025; y <= 2026; y++) {
      for (var m = 1; m <= 12; m++) {
        if (y === 2026 && m === 12) break; // history runs through last month
        var rent = y === 2025 ? 3850 : 4000;
        if (y === 2026 && m === 3) rent = 2600;           // one unit turned over
        var winter = m <= 3 || m === 12;
        var ops = Math.round(rent * 0.08) + 25 + (winter ? 260 : 120) + (m % 4 === 0 ? 380 : 140) + 800;
        var projects = (y === 2025 && m === 8) ? 6500 : (y === 2026 && m === 5) ? 2200 : "";
        var funding = (y === 2025 && m === 8) ? 3000 : "";
        var payout = Math.max(0, rent + (m % 3 === 0 ? 50 : 0) - ops - (projects || 0) + (funding || 0));
        hist.push({ month: y + "-" + String(m).padStart(2, "0"), rent: rent, otherIncome: m % 3 === 0 ? 50 : "",
          opCosts: ops, projects: projects, mortgage: 1650, ownerPayouts: payout, ownerFunding: funding, note: "" });
      }
    }
    hist[2].note = "Snow removal heavier than usual";
    hist[7].note = "Porch and stair repair";
    hist[14].note = "Unit 2 turnover, half month vacant";
    hist[16].note = "Water heater replaced";
    d.history = hist;
    d.ledger = [
      { date: "2026-01-05", category: "Rent", unit: "All", description: "January rent, 3 units", cashIn: 4000, cashOut: "", source: "Manager statement" },
      { date: "2026-01-09", category: "Grounds and snow", unit: "", description: "Snow plowing, 2 visits", cashIn: "", cashOut: 260, source: "Manager statement" },
      { date: "2026-01-15", category: "Mortgage interest", unit: "", description: "January mortgage, interest part", cashIn: "", cashOut: 1190, source: "Bank" },
      { date: "2026-01-15", category: "Mortgage principal", unit: "", description: "January mortgage, principal part", cashIn: "", cashOut: 460, source: "Bank" },
      { date: "2026-01-20", category: "Owner payout", unit: "", description: "Manager payout to owner", cashIn: 2580, cashOut: "", source: "Bank" },
      { date: "2026-02-03", category: "Insurance", unit: "", description: "Landlord policy, yearly premium", cashIn: "", cashOut: 2150, source: "Paid by owner" },
      { date: "2026-03-01", category: "Rent", unit: "1, 3", description: "March rent, Unit 2 vacant", cashIn: 2600, cashOut: "", source: "Manager statement" },
      { date: "2026-03-18", category: "Cleaning and maintenance", unit: "2", description: "Paint and cleaning between tenants", cashIn: "", cashOut: 640, source: "Manager statement" },
      { date: "2026-05-12", category: "Capital project", unit: "3", description: "Water heater replaced", cashIn: "", cashOut: 2200, source: "Manager statement" },
      { date: "2026-06-30", category: "Property tax", unit: "", description: "First half property tax", cashIn: "", cashOut: 2900, source: "Paid by owner" },
      { date: "2026-07-08", category: "Utilities", unit: "Common", description: "Water and sewer, quarter", cashIn: "", cashOut: 410, source: "Paid by owner" },
      { date: "2026-09-02", category: "Other income", unit: "1", description: "Pet rent", cashIn: 50, cashOut: "", source: "Manager statement" },
      { date: "2026-10-14", category: "Admin and bank fees", unit: "", description: "Bank account fee", cashIn: "", cashOut: 25, source: "Bank" },
      { date: "2026-11-02", category: "Repairs", unit: "1", description: "Kitchen faucet repair", cashIn: "", cashOut: 185, source: "Manager statement" }
    ];
    d.ledger.forEach(function (e) { e.scheduleE = CATEGORY_LINE[e.category]; });
    d.finalized = [{ year: 2026, finalizedAt: "2025-12-10", budget: { year: 2026, units: [
        { label: "Unit 1", rent: 1300 }, { label: "Unit 2", rent: 1325 }, { label: "Unit 3", rent: 1375 }],
      vacancyPct: 5, mgmtPct: 8, admin: 300, grounds: 2300, repairs: 3400, propertyTax: 5600, insurance: 2100, utilities: 1500,
      otherRecurring: 600, mortgageMonthly: 1650, capitalReserve: 3000 } }];
    return d;
  }

  // ---- Finalized budgets and next year's starting assumptions --------------
  // Once a budget is finalized, the next one starts from the years before it:
  // your records for a year with at least MIN_MONTHS months in them, otherwise the
  // last finalized budget. Lumpy costs are averaged over up to three such years.
  var MIN_MONTHS = 11;
  var FIELD_CATEGORIES = {
    admin: ["Admin and bank fees"], grounds: ["Grounds and snow"], repairs: ["Repairs", "Cleaning and maintenance"],
    propertyTax: ["Property tax"], insurance: ["Insurance"], utilities: ["Utilities"],
    otherRecurring: ["Advertising", "Auto and travel", "Supplies", "Legal and professional fees", "Leasing commissions", "Other expense"],
    capitalReserve: ["Capital project"]
  };
  var AVERAGED = { grounds: 1, repairs: 1, otherRecurring: 1, capitalReserve: 1 };
  var PER_MONTH_BILLS = { admin: 1, utilities: 1 };   // scaled up to 12 months when a year has 11
  var PREFILL_FIELDS = ["vacancyPct", "mgmtPct", "admin", "grounds", "repairs", "propertyTax", "insurance", "utilities",
    "otherRecurring", "mortgageMonthly", "capitalReserve"];

  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function today() { var t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); }

  function finalizedFor(d, year) {
    var f = (d.finalized || []).filter(function (x) { return x.year === Number(year); });
    return f.length ? f[0] : null;
  }
  function lastFinalizedBefore(d, year) {
    var f = (d.finalized || []).filter(function (x) { return x.year < Number(year); });
    return f.length ? f[f.length - 1] : null;
  }

  // What the records say about one calendar year.
  function yearRecords(d, year) {
    var y = String(year), histMonths = 0, hist = { rent: 0, otherIncome: 0, projects: 0, mortgage: 0 };
    (d.history || []).forEach(function (r) {
      if (String(r.month || "").slice(0, 4) !== y) return;
      histMonths++;
      ["rent", "otherIncome", "projects", "mortgage"].forEach(function (f) { hist[f] += num(r[f]) || 0; });
    });
    var months = {}, cat = {}, income = 0;
    (d.ledger || []).forEach(function (e) {
      if (String(e.date || "").slice(0, 4) !== y) return;
      var mo = String(e.date).slice(5, 7); if (/^\d\d$/.test(mo)) months[mo] = 1;
      var c = e.category, o = num(e.cashOut) || 0, i = num(e.cashIn) || 0;
      if (c === "Rent" || c === "Other income") income += i;
      cat[c] = (cat[c] || 0) + o - (c === "Rent" || c === "Other income" ? 0 : i);
    });
    return { year: Number(year), histMonths: histMonths, hist: hist,
      ledgerMonths: Object.keys(months).length, cat: cat, ledgerIncome: income };
  }

  // One field's actual for one year, or null when the records can't say.
  function fieldActual(rec, field) {
    var lm = rec.ledgerMonths, hm = rec.histMonths;
    if (FIELD_CATEGORIES[field] && lm >= MIN_MONTHS) {
      var tot = FIELD_CATEGORIES[field].reduce(function (s, c) { return s + (rec.cat[c] || 0); }, 0);
      return { value: PER_MONTH_BILLS[field] ? tot * 12 / lm : tot, months: lm };
    }
    if (field === "capitalReserve" && hm >= MIN_MONTHS) return { value: rec.hist.projects, months: hm };
    if (field === "mortgageMonthly") {
      if (lm >= MIN_MONTHS && (rec.cat["Mortgage interest"] || rec.cat["Mortgage principal"]))
        return { value: ((rec.cat["Mortgage interest"] || 0) + (rec.cat["Mortgage principal"] || 0)) / lm, months: lm };
      if (hm >= MIN_MONTHS && rec.hist.mortgage) return { value: rec.hist.mortgage / hm, months: hm };
    }
    if (field === "mgmtPct" && lm >= MIN_MONTHS && rec.cat["Management fees"] && rec.ledgerIncome > 0)
      return { value: rec.cat["Management fees"] / rec.ledgerIncome * 100, months: lm };
    return null;
  }

  function yearsText(list) {
    var ys = list.map(function (a) { return a.year; }).sort();
    var partial = list.length === 1 && list[0].months < 12 ? ", " + list[0].months + " months" : "";
    return ys.length === 1 ? ys[0] + " actual" + partial : "average of " + ys[0] + " to " + ys[ys.length - 1] + " actuals";
  }
  function round(v, places) { var p = Math.pow(10, places); return Math.round(v * p) / p; }

  // Starting assumptions for a budget year, from the years before it.
  // Returns null until some earlier budget has been finalized.
  function prefill(d, year) {
    year = Number(year);
    var base = lastFinalizedBefore(d, year);
    if (!base) return null;
    var prev = year - 1, values = {}, sources = {};
    var recs = [prev - 2, prev - 1, prev].map(function (y) { return yearRecords(d, y); });
    PREFILL_FIELDS.forEach(function (f) {
      var found = [];
      if (AVERAGED[f]) {
        recs.forEach(function (r) { var a = fieldActual(r, f); if (a) found.push({ year: r.year, value: a.value, months: a.months }); });
      } else {
        var a = fieldActual(recs[2], f); if (a) found.push({ year: prev, value: a.value, months: a.months });
      }
      if (found.length) {
        var avg = found.reduce(function (s, x) { return s + x.value; }, 0) / found.length;
        values[f] = f === "mgmtPct" ? round(avg, 1) : Math.round(avg);
        sources[f] = yearsText(found);
      } else {
        values[f] = base.budget[f];
        sources[f] = base.year + " budget";
      }
    });
    // Vacancy: rent collected against the finalized budget's scheduled rent for that same year.
    var fin = finalizedFor(d, prev), rec = recs[2];
    if (fin && rec.histMonths >= MIN_MONTHS) {
      var sched = fin.budget.units.reduce(function (s, u) { return s + (num(u.rent) || 0); }, 0) * rec.histMonths;
      if (sched > 0) {
        values.vacancyPct = round(Math.max(0, 1 - rec.hist.rent / sched) * 100, 1);
        sources.vacancyPct = prev + " actual" + (rec.histMonths < 12 ? ", " + rec.histMonths + " months" : "");
      }
    }
    return { base: base.year, values: values, sources: sources };
  }

  // Keep a copy of the working budget as finalized (replacing an earlier copy for that year).
  function finalize(d) {
    var y = Number(d.budget.year);
    if (!/^\d{4}$/.test(String(y))) return false;
    d.finalized = (d.finalized || []).filter(function (f) { return f.year !== y; });
    d.finalized.push({ year: y, finalizedAt: today(), budget: copy(d.budget) });
    d.finalized.sort(function (a, b) { return a.year - b.year; });
    return true;
  }
  // Fill the working budget's assumptions from earlier years. Rents stay as they are.
  function applyPrefill(d) {
    var p = prefill(d, d.budget.year);
    if (!p) return null;
    PREFILL_FIELDS.forEach(function (f) { d.budget[f] = p.values[f] == null ? "" : p.values[f]; });
    d.budgetSources = p.sources;
    return p;
  }
  // Start next year's budget from a finalized one: same units and rents, assumptions from earlier years.
  function startNext(d) {
    var nb = copy(d.budget); nb.year = Number(d.budget.year) + 1;
    d.budget = nb;
    return applyPrefill(d);
  }

  // Make a loaded file safe to show: right shapes, sane sizes. Unknown fields are kept.
  function normalize(d) {
    var base = blankData();
    d = d && typeof d === "object" ? d : {};
    d.property = Object.assign({}, base.property, d.property && typeof d.property === "object" ? d.property : {});
    d.budget = Object.assign({}, base.budget, d.budget && typeof d.budget === "object" ? d.budget : {});
    if (!Array.isArray(d.budget.units) || !d.budget.units.length) d.budget.units = base.budget.units;
    d.budget.units = d.budget.units.slice(0, 50).filter(function (u) { return u && typeof u === "object"; });
    d.history = (Array.isArray(d.history) ? d.history : []).slice(0, 600).filter(function (r) { return r && typeof r === "object"; });
    d.ledger = (Array.isArray(d.ledger) ? d.ledger : []).slice(0, 5000).filter(function (r) { return r && typeof r === "object"; });
    d.ledger.forEach(function (e) { if (typeof e.scheduleE !== "string" || !SCHEDULE_E.hasOwnProperty(e.scheduleE)) e.scheduleE = entryLine(e); });
    d.finalized = (Array.isArray(d.finalized) ? d.finalized : []).filter(function (f) {
      return f && typeof f === "object" && /^\d{4}$/.test(String(f.year)) && f.budget && typeof f.budget === "object";
    }).slice(-50).map(function (f) {
      f.year = Number(f.year);
      f.budget = Object.assign({}, base.budget, f.budget);
      if (!Array.isArray(f.budget.units)) f.budget.units = [];
      return f;
    }).sort(function (a, b) { return a.year - b.year; });
    if (!d.budgetSources || typeof d.budgetSources !== "object" || Array.isArray(d.budgetSources)) d.budgetSources = {};
    return d;
  }

  // Upgrade steps for older files: MIGRATIONS[1] turns a v1 file into v2, and so on.
  // None yet, because version 1 is the first layout.
  var MIGRATIONS = {};

  var api = { SCHEMA_VERSION: SCHEMA_VERSION, TOOL: TOOL, LEDGER_CATEGORIES: LEDGER_CATEGORIES,
    SCHEDULE_E: SCHEDULE_E, SCHEDULE_E_ORDER: SCHEDULE_E_ORDER, CATEGORY_LINE: CATEGORY_LINE, CATEGORY_NOTES: CATEGORY_NOTES,
    BUDGET_LINES: BUDGET_LINES, HISTORY_LINES: HISTORY_LINES, FALLBACK_CATEGORY: FALLBACK_CATEGORY,
    lineLabel: lineLabel, entryLine: entryLine, taxTags: taxTags,
    TRANSFER_CATEGORIES: TRANSFER_CATEGORIES, HISTORY_FIELDS: HISTORY_FIELDS, MIGRATIONS: MIGRATIONS,
    num: num, historyRow: historyRow, annualSnapshot: annualSnapshot, budget: budget,
    ledgerYears: ledgerYears, ledgerTotals: ledgerTotals, blankData: blankData, sampleData: sampleData, normalize: normalize,
    MIN_MONTHS: MIN_MONTHS, PREFILL_FIELDS: PREFILL_FIELDS, finalizedFor: finalizedFor, lastFinalizedBefore: lastFinalizedBefore,
    yearRecords: yearRecords, prefill: prefill, finalize: finalize, applyPrefill: applyPrefill, startNext: startNext };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.BudgetCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
