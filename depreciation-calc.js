/* FIRE on Rent: depreciation and basis math for one rental property.
   Pure functions, no page code, so the same math can be tested outside the browser.
   An estimate to help someone prepare, not a tax return or tax advice.

   Rules used (IRS Publication 527 and Publication 946, 2025 editions):
   - Residential rental buildings and improvements to them: GDS, 27.5 years,
     straight line, mid-month convention (placed in service, or sold, at the
     middle of the month). Land is never depreciated.
   - Appliances, carpet and furniture used in the rental: 5-year property.
     Land improvements such as fences and roads: 15-year property. Both use the
     Table A-1 half-year convention percentages; half a year in the year of sale.
   - Depreciation lowers basis whether or not it was claimed ("allowed or allowable").
   - On a sale, depreciation on the building and its improvements is taxed at up to
     25% (unrecaptured section 1250 gain). Shorter-life items are estimated at the
     owner's ordinary rate. Both are capped by the actual gain. */
(function (global) {
  "use strict";

  var BUILDING_MONTHS = 330; // 27.5 years

  // IRS Publication 946, Table A-1 (half-year convention), percent of basis by year.
  var TABLE_A1 = {
    "5": [20.00, 32.00, 19.20, 11.52, 11.52, 5.76],
    "15": [5.00, 9.50, 8.55, 7.70, 6.93, 6.23, 5.90, 5.90, 5.91, 5.90, 5.91, 5.90, 5.91, 5.90, 5.91, 2.95]
  };

  var CLASSES = {
    "27.5": { label: "Building improvement (27.5 years)", short: "27.5-year", years: 27.5 },
    "5": { label: "Appliance, carpet or furniture (5 years)", short: "5-year", years: 5 },
    "15": { label: "Land improvement: fence, road, paving (15 years)", short: "15-year", years: 15 },
    "skip": { label: "Not depreciated here", short: "Not depreciated", years: 0 }
  };
  var CLASS_ORDER = ["27.5", "5", "15", "skip"];

  function num(v) {
    if (v === "" || v == null) return null;
    var n = typeof v === "number" ? v : Number(String(v).replace(/[$,\s]/g, ""));
    return isFinite(n) ? n : null;
  }
  function round2(v) { return Math.round(v * 100) / 100; }

  // "YYYY-MM" (or a full "YYYY-MM-DD" date) -> { y, m }, or null.
  function ym(v) {
    var m = /^(\d{4})-(\d{2})/.exec(String(v || ""));
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]);
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12) return null;
    return { y: y, m: mo };
  }
  function ymText(p) { return p ? p.y + "-" + String(p.m).padStart(2, "0") : ""; }
  function before(a, b) { return a.y < b.y || (a.y === b.y && a.m < b.m); }

  // ---- One item's schedule ---------------------------------------------------
  // Returns { "2026": amount, ... } in cents-rounded dollars that add up to the
  // basis exactly when the item runs its full life. sale: { y, m } or null.
  function schedule(basis, cls, start, sale) {
    var out = {};
    basis = num(basis) || 0;
    if (!(basis > 0) || !start || !CLASSES[cls] || cls === "skip") return out;
    if (sale && !before(start, sale)) {
      // Sold in the month it was placed in service (or earlier): nothing to depreciate.
      if (cls === "27.5" || sale.y <= start.y) return out;
    }
    if (cls === "27.5") return buildingSchedule(basis, start, sale);
    return tableSchedule(basis, TABLE_A1[cls], start, sale);
  }

  function buildingSchedule(basis, start, sale) {
    var out = {}, used = 0, taken = 0;
    for (var y = start.y; ; y++) {
      var from = y === start.y ? start.m - 0.5 : 0;          // service starts mid-month
      var to = sale && y === sale.y ? sale.m - 0.5 : 12;     // and ends mid-month in the month sold
      var months = Math.max(0, Math.min(to - from, BUILDING_MONTHS - used));
      used += months;
      // Rounded on the running total, so the years add up to the basis exactly.
      var amt = round2(round2(basis * Math.min(used, BUILDING_MONTHS) / BUILDING_MONTHS) - taken);
      if (months > 0 && amt > 0) { out[y] = amt; taken = round2(taken + amt); }
      if (used >= BUILDING_MONTHS - 1e-9 || (sale && y >= sale.y)) break;
    }
    return out;
  }

  function tableSchedule(basis, pcts, start, sale) {
    var out = {}, taken = 0;
    if (sale && sale.y === start.y) return out;   // placed in service and sold in the same year
    for (var k = 0; k < pcts.length; k++) {
      var y = start.y + k;
      var rate = pcts[k] / 100;
      var last = k === pcts.length - 1;
      if (sale && y === sale.y) {
        // Half-year convention: half a year in the year of sale, unless this is
        // already the table's last (half) year.
        if (!last) rate = rate / 2;
        var amt = round2(basis * rate);
        if (amt > 0) out[y] = amt;
        return out;
      }
      var a = last ? round2(basis - taken) : round2(basis * rate);
      out[y] = a; taken = round2(taken + a);
      if (sale && y > sale.y) break;
    }
    return out;
  }

  // ---- The property's inputs -------------------------------------------------
  function blankDep() {
    return { placedInService: "", purchasePrice: "", closingCosts: "", landValue: "", assessedLand: "", assessedTotal: "",
      ledgerChoices: {}, improvements: [], sale: { date: "", price: "", costs: "" }, ordinaryRate: "" };
  }

  // Make a loaded depreciation section safe to use. Unknown fields are kept.
  function normalizeDep(dep) {
    var base = blankDep();
    dep = dep && typeof dep === "object" && !Array.isArray(dep) ? dep : {};
    Object.keys(base).forEach(function (k) { if (dep[k] === undefined) dep[k] = base[k]; });
    if (!dep.ledgerChoices || typeof dep.ledgerChoices !== "object" || Array.isArray(dep.ledgerChoices)) dep.ledgerChoices = {};
    dep.improvements = (Array.isArray(dep.improvements) ? dep.improvements : []).slice(0, 500)
      .filter(function (r) { return r && typeof r === "object"; });
    dep.improvements.forEach(function (r) { if (!CLASSES[r.cls]) r.cls = "27.5"; });
    if (!dep.sale || typeof dep.sale !== "object" || Array.isArray(dep.sale)) dep.sale = base.sale;
    Object.keys(dep.ledgerChoices).forEach(function (k) {
      var c = dep.ledgerChoices[k];
      if (!c || typeof c !== "object") { delete dep.ledgerChoices[k]; return; }
      if (!CLASSES[c.cls]) c.cls = "27.5";
    });
    return dep;
  }

  // Capital projects in the owner ledger, as items. Each keeps a key so the
  // owner's choice of class and in-service month survives a reload.
  function ledgerKey(e) {
    return [String(e.date || ""), String(num(e.cashOut) || 0), String(num(e.cashIn) || 0), String(e.description || "").slice(0, 60)].join("|");
  }
  function ledgerItems(d, dep) {
    var seen = {};
    return (d.ledger || []).filter(function (e) { return e && e.category === "Capital project"; }).map(function (e) {
      var k = ledgerKey(e);
      seen[k] = (seen[k] || 0) + 1;
      if (seen[k] > 1) k += "#" + seen[k];
      var c = dep.ledgerChoices[k] || {};
      return { key: k, fromLedger: true, description: e.description || "Capital project", unit: e.unit || "",
        date: c.date || String(e.date || "").slice(0, 7), cost: round2((num(e.cashOut) || 0) - (num(e.cashIn) || 0)),
        cls: CLASSES[c.cls] ? c.cls : "27.5", ledgerDate: String(e.date || "") };
    });
  }

  function landShare(dep) {
    var land = num(dep.landValue), al = num(dep.assessedLand), at = num(dep.assessedTotal);
    if (land != null) return { mode: "value", land: land };
    if (al != null && at > 0) return { mode: "assessed", share: Math.max(0, Math.min(1, al / at)) };
    return { mode: "none" };
  }

  // The building's starting basis: price plus closing costs, minus land.
  function basis(dep) {
    var price = num(dep.purchasePrice), cc = num(dep.closingCosts) || 0;
    if (price == null) return { cost: null, land: null, building: null, landMode: "none" };
    var cost = round2(price + cc), ls = landShare(dep), land;
    if (ls.mode === "value") land = Math.min(cost, Math.max(0, ls.land));
    else if (ls.mode === "assessed") land = round2(cost * ls.share);
    else land = null;
    return { cost: cost, land: land, building: land == null ? null : round2(cost - land), landMode: ls.mode,
      landShare: ls.mode === "assessed" ? ls.share : (land != null && cost > 0 ? land / cost : null) };
  }

  // ---- Everything for one property ------------------------------------------
  // asOf: the tax year shown. Returns items with their schedules, year totals,
  // totals through the end of asOf, the sale estimate and checks.
  function figure(d, asOf) {
    var dep = normalizeDep(d.depreciation);
    var sale = ym(dep.sale.date);
    var start = ym(dep.placedInService);
    var b = basis(dep);
    var items = [];
    if (b.building != null && b.building > 0 && start) {
      items.push({ key: "building", kind: "building", description: "Building", cls: "27.5", cost: b.building, start: start });
    }
    ledgerItems(d, dep).forEach(function (it) {
      items.push({ key: it.key, kind: "ledger", description: it.description, unit: it.unit, cls: it.cls, cost: it.cost,
        start: ym(it.date), dateText: it.date, ledgerDate: it.ledgerDate });
    });
    dep.improvements.forEach(function (r, i) {
      items.push({ key: "own-" + i, kind: "own", index: i, description: r.description || "Improvement", cls: r.cls,
        cost: num(r.cost) || 0, start: ym(r.date), dateText: r.date || "" });
    });

    var years = {}, minY = null, maxY = null;
    items.forEach(function (it) {
      it.schedule = (sale && it.start && before(sale, it.start)) ? {} : schedule(it.cost, it.cls, it.start, sale);
      it.depreciable = it.cls !== "skip" && it.cost > 0 && !!it.start;
      Object.keys(it.schedule).forEach(function (y) {
        var t = years[y] || (years[y] = { year: Number(y), building: 0, real: 0, short: 0, total: 0 });
        var a = it.schedule[y];
        if (it.cls === "27.5") { t.real += a; if (it.kind === "building") t.building += a; } else t.short += a;
        t.total += a;
        minY = minY == null ? Number(y) : Math.min(minY, Number(y));
        maxY = maxY == null ? Number(y) : Math.max(maxY, Number(y));
      });
    });
    var yearList = Object.keys(years).sort().map(function (y) {
      var t = years[y];
      t.building = round2(t.building); t.real = round2(t.real); t.short = round2(t.short); t.total = round2(t.total);
      return t;
    });

    // Running totals and adjusted basis at the end of each year.
    var costIn = function (y) {
      // Cost basis (land included) of everything in service by the end of year y.
      var c = b.cost != null && start && start.y <= y ? b.cost : 0;
      items.forEach(function (it) { if (it.kind !== "building" && it.cost > 0 && it.start && it.start.y <= y) c += it.cost; });
      return round2(c);
    };
    var cum = 0;
    yearList.forEach(function (t) { cum = round2(cum + t.total); t.cumulative = cum; t.adjustedBasis = round2(costIn(t.year) - cum); });

    var y = Number(asOf);
    function through(it, yr) {
      return round2(Object.keys(it.schedule).reduce(function (s, k) { return Number(k) <= yr ? s + it.schedule[k] : s; }, 0));
    }
    items.forEach(function (it) {
      it.thisYear = round2(it.schedule[y] || 0);
      it.toDate = through(it, y);
      // What's still to come on the schedule after this year (nothing past a sale).
      it.left = round2(through(it, 9999) - it.toDate);
    });
    var toDate = { real: 0, short: 0, total: 0, building: 0 };
    items.forEach(function (it) {
      if (it.cls === "27.5") { toDate.real += it.toDate; if (it.kind === "building") toDate.building += it.toDate; }
      else if (it.cls !== "skip") toDate.short += it.toDate;
    });
    toDate.real = round2(toDate.real); toDate.short = round2(toDate.short); toDate.building = round2(toDate.building);
    toDate.total = round2(toDate.real + toDate.short);
    var thisYear = round2(items.reduce(function (s, it) { return s + it.thisYear; }, 0));
    var basisEnd = round2(costIn(y) - toDate.total);

    // Sale, or a running estimate as if sold at the end of the year shown.
    var rate = num(dep.ordinaryRate);
    var sl = null;
    if (sale) {
      var all = { real: 0, short: 0 };
      items.forEach(function (it) {
        var t = through(it, 9999);
        if (it.cls === "27.5") all.real += t; else if (it.cls !== "skip") all.short += t;
      });
      all.real = round2(all.real); all.short = round2(all.short);
      var price = num(dep.sale.price), costs = num(dep.sale.costs) || 0;
      var costAtSale = 0;
      if (b.cost != null && start && !before(sale, start)) costAtSale += b.cost;
      items.forEach(function (it) { if (it.kind !== "building" && it.cost > 0 && it.start && !before(sale, it.start)) costAtSale += it.cost; });
      costAtSale = round2(costAtSale);
      var adj = round2(costAtSale - all.real - all.short);
      sl = { date: ymText(sale), year: sale.y, realDep: all.real, shortDep: all.short, adjustedBasis: adj, costBasis: costAtSale };
      if (price != null) {
        sl.amountRealized = round2(price - costs);
        sl.gain = round2(sl.amountRealized - adj);
        var g = Math.max(0, sl.gain);
        sl.shortRecapture = round2(Math.min(g, all.short));                    // shorter-life items first
        sl.realRecapture = round2(Math.min(g - sl.shortRecapture, all.real));  // then up to 25%
        sl.capitalGain = round2(g - sl.shortRecapture - sl.realRecapture);
      }
    }
    var recapture = {
      realDep: toDate.real, shortDep: toDate.short,
      realTax: round2(toDate.real * 0.25),
      shortTax: rate != null ? round2(toDate.short * rate / 100) : null
    };
    if (sl && sl.gain != null) {
      sl.realTax = round2(sl.realRecapture * 0.25);
      sl.shortTax = rate != null ? round2(sl.shortRecapture * rate / 100) : null;
    }

    return { dep: dep, basis: b, start: start, sale: sale, items: items, years: yearList, asOf: y, thisYear: thisYear,
      toDate: toDate, adjustedBasis: basisEnd, recapture: recapture, saleEstimate: sl, ordinaryRate: rate,
      checks: checks(d, dep, b, start, sale, items, y) };
  }

  // Things a preparer would ask about. Each is a gentle "look at this".
  function checks(d, dep, b, start, sale, items, y) {
    var out = [];
    if (num(dep.purchasePrice) == null) out.push("Add the purchase price to figure the building's depreciation.");
    else if (b.landMode === "none") out.push("Add the land value, or the land and total assessed values from your property tax bill. Land isn't depreciated, so the building can't be figured without it.");
    if (num(dep.purchasePrice) != null && !start) out.push("Add the month the property was first rented or ready to rent. That's when depreciation starts, not always the closing date.");
    if (start && start.y < 1987) out.push("This property was placed in service before 1987, when older depreciation rules applied. Check the figures with your tax preparer.");
    if (b.landShare != null && b.cost > 0 && b.landShare < 0.05) out.push("The land share is under 5% of the cost. Land usually carries real value; check it against your tax assessment.");
    items.forEach(function (it) {
      if (it.kind !== "building" && it.cls !== "skip" && it.cost > 0 && !it.start) out.push(it.description + " has no in-service month, so it isn't depreciated yet.");
      if (it.kind !== "building" && it.cost < 0) out.push(it.description + " shows more money in than out, so it's left out.");
      if (it.kind !== "building" && start && it.start && before(it.start, start)) out.push(it.description + " is dated before the building's in-service month. Check both dates.");
    });
    // Mid-quarter convention: if more than 40% of a year's 5- and 15-year basis went into service in October to December.
    var q = {};
    items.forEach(function (it) {
      if ((it.cls === "5" || it.cls === "15") && it.cost > 0 && it.start) {
        var t = q[it.start.y] || (q[it.start.y] = { all: 0, q4: 0 });
        t.all += it.cost; if (it.start.m >= 10) t.q4 += it.cost;
      }
    });
    Object.keys(q).forEach(function (yr) {
      if (q[yr].all > 0 && q[yr].q4 / q[yr].all > 0.4)
        out.push("In " + yr + ", most of the shorter-life items went into service in October to December. The mid-quarter convention may apply instead of the half-year figures shown, depending on everything you placed in service that year.");
    });
    var shortItems = items.filter(function (it) { return (it.cls === "5" || it.cls === "15") && it.cost > 0; });
    if (shortItems.length) out.push("Shorter-life items are figured with the regular schedule. Bonus depreciation, section 179 or the de minimis safe harbor may let you deduct some of them sooner. Ask your preparer.");
    // Capital projects in the monthly history that the ledger and the improvements list don't cover.
    var recorded = {}, histProj = {};
    items.forEach(function (it) {
      if (it.kind === "building" || !it.start) return;
      recorded[it.start.y] = round2((recorded[it.start.y] || 0) + Math.max(0, it.cost));
    });
    (d.ledger || []).forEach(function (e) {
      if (e && e.category === "Capital project") {
        var yr = Number(String(e.date || "").slice(0, 4));
        if (yr) recorded["L" + yr] = round2((recorded["L" + yr] || 0) + (num(e.cashOut) || 0) - (num(e.cashIn) || 0));
      }
    });
    (d.history || []).forEach(function (r) {
      var yr = String(r.month || "").slice(0, 4), p = num(r.projects);
      if (/^\d{4}$/.test(yr) && p > 0) histProj[yr] = round2((histProj[yr] || 0) + p);
    });
    Object.keys(histProj).sort().forEach(function (yr) {
      var have = Math.max(recorded[yr] || 0, recorded["L" + yr] || 0);
      if (histProj[yr] > have + 1)
        out.push("Your monthly history shows " + histProj[yr].toLocaleString("en-US", { style: "currency", currency: "USD" }) + " of capital projects in " + yr +
          ", but only " + have.toLocaleString("en-US", { style: "currency", currency: "USD" }) + " is listed as improvements for that year. Add any that are missing below so they're depreciated.");
    });
    if (sale && start && !before(start, sale)) out.push("The sale month is on or before the building's in-service month. Check the dates.");
    if (sale && num(dep.sale.price) == null) out.push("Add the sale price to estimate the gain and how much depreciation is taxed back.");
    out.push("Depreciation lowers your basis even in years you didn't claim it. If past returns claimed different amounts, your preparer can tell you how to fix that.");
    return out;
  }

  // ---- CSV rows --------------------------------------------------------------
  function csvRows(r, propertyName) {
    var rows = [["FIRE on Rent depreciation and basis", propertyName || "", String(r.asOf)],
      ["These figures are an estimate to help you prepare. Have a tax professional review them before you file."], [],
      ["Cost basis (price plus closing costs)", r.basis.cost == null ? "" : r.basis.cost.toFixed(2)],
      ["Land (not depreciated)", r.basis.land == null ? "" : r.basis.land.toFixed(2)],
      ["Building basis", r.basis.building == null ? "" : r.basis.building.toFixed(2)],
      ["Placed in service", ymText(r.start)], [],
      ["Item", "Class", "In service", "Basis", "Depreciation " + r.asOf, "Total through " + r.asOf, "Left to depreciate"]];
    r.items.forEach(function (it) {
      rows.push([it.description, CLASSES[it.cls].short, ymText(it.start), it.cost.toFixed(2), it.thisYear.toFixed(2), it.toDate.toFixed(2), it.left.toFixed(2)]);
    });
    rows.push(["Total (Schedule E line 18)", "", "", "", r.thisYear.toFixed(2), r.toDate.total.toFixed(2), ""]);
    rows.push([]);
    rows.push(["Year", "Building and improvements (27.5-year)", "Shorter-life items", "Total", "Total so far", "Adjusted basis at year end"]);
    r.years.forEach(function (t) { rows.push([String(t.year), t.real.toFixed(2), t.short.toFixed(2), t.total.toFixed(2), t.cumulative.toFixed(2), t.adjustedBasis.toFixed(2)]); });
    return rows;
  }

  // ---- Sample ----------------------------------------------------------------
  // Made-up numbers for the made-up triplex in the budget page's sample file.
  function sampleDep() {
    var dep = blankDep();
    dep.placedInService = "2019-06";
    dep.purchasePrice = 310000;
    dep.closingCosts = 4200;
    dep.assessedLand = 52000;
    dep.assessedTotal = 260000;
    dep.improvements = [
      { description: "New roof", date: "2021-09", cost: 14500, cls: "27.5" },
      { description: "Refrigerator, Unit 2", date: "2024-04", cost: 1150, cls: "5" },
      { description: "Porch and stairs rebuilt", date: "2025-08", cost: 6500, cls: "27.5" }
    ];
    dep.ordinaryRate = 22;
    return dep;
  }

  var api = { CLASSES: CLASSES, CLASS_ORDER: CLASS_ORDER, TABLE_A1: TABLE_A1, BUILDING_MONTHS: BUILDING_MONTHS,
    num: num, ym: ym, ymText: ymText, schedule: schedule, blankDep: blankDep, normalizeDep: normalizeDep,
    ledgerKey: ledgerKey, ledgerItems: ledgerItems, basis: basis, figure: figure, csvRows: csvRows, sampleDep: sampleDep };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.Depreciation = api;
})(typeof window !== "undefined" ? window : globalThis);
