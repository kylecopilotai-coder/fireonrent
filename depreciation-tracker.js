/* FIRE on Rent: depreciation and basis tracker page. Reads a rental budget file on
   this device, adds a depreciation section to it, and lets the visitor download it
   again. Nothing is uploaded, nothing is stored. */
(function () {
  "use strict";
  var T = window.Toolkit, C = window.BudgetCalc, F = window.FireFile, D = window.Depreciation;
  var $ = T.$, h = T.h, money = T.money;
  var data = null, dep = null, year = null, isSample = false, dirty = false;
  var FILE_OPTS = { tool: C.TOOL, toolLabel: "the rental budget", schemaVersion: C.SCHEMA_VERSION, migrations: C.MIGRATIONS };
  var THIS_YEAR = new Date().getFullYear();

  function m2(v) { return money(v, { cents: true }); }

  function setStatus(msg, tone) {
    T.status($("#fileStatus"), msg || (dirty ? "You have changes that aren't in a file yet. Download your file before you close this page, or they'll be gone." : ""),
      tone || (dirty ? "warn" : ""));
  }
  function changed() { dirty = true; isSample = false; setStatus(); render(); }

  // ---- Inputs ----------------------------------------------------------------
  function monthField(obj, key, label, hint, onChange) {
    var inp = h("input", { type: "month", value: D.ym(obj[key]) ? D.ymText(D.ym(obj[key])) : "", min: "1900-01", max: "2200-12" });
    inp.addEventListener("input", function () { obj[key] = inp.value; onChange(); });
    var lab = h("label", null, [label]);
    if (hint) lab.appendChild(h("small", { text: hint }));
    lab.appendChild(inp);
    return lab;
  }

  function buildInputs() {
    var g = T.clear($("#basisInputs"));
    var name = h("input", { type: "text", value: data.property.name || "", maxlength: 80 });
    name.addEventListener("input", function () { data.property.name = name.value; $("#propTitle").textContent = name.value || "Your property"; changed(); });
    g.appendChild(h("label", { class: "wide" }, ["Property name", name]));
    g.appendChild(T.field(dep, "purchasePrice", "Purchase price", { onChange: changed }));
    g.appendChild(T.field(dep, "closingCosts", "Closing costs added to basis", { onChange: changed, hint: "From your settlement statement" }));
    g.appendChild(monthField(dep, "placedInService", "First rented or ready to rent", "When depreciation starts", changed));
    g.appendChild(T.field(dep, "landValue", "Land value", { onChange: changed, hint: "Leave blank to use the assessment" }));
    g.appendChild(T.field(dep, "assessedLand", "Assessed land value", { onChange: changed, hint: "From the property tax bill" }));
    g.appendChild(T.field(dep, "assessedTotal", "Assessed total value", { onChange: changed, hint: "Land and building together" }));

    var s = T.clear($("#saleInputs"));
    s.appendChild(monthField(dep.sale, "date", "Month sold", "Or the month you plan to sell", changed));
    s.appendChild(T.field(dep.sale, "price", "Sale price", { onChange: changed }));
    s.appendChild(T.field(dep.sale, "costs", "Selling costs", { onChange: changed, hint: "Commission, transfer tax, legal" }));
    s.appendChild(T.field(dep, "ordinaryRate", "Your ordinary tax rate (%)", { kind: "number", min: 0, max: 60, step: "0.1", onChange: changed,
      hint: "Federal bracket, for shorter-life items" }));
    buildImprovements();
  }

  function classSelect(value, onChange) {
    var sel = h("select", { "aria-label": "Class" });
    D.CLASS_ORDER.forEach(function (c) { sel.appendChild(h("option", { value: c, text: D.CLASSES[c].label })); });
    sel.value = D.CLASSES[value] ? value : "27.5";
    sel.addEventListener("change", function () { onChange(sel.value); });
    return sel;
  }
  function monthInput(value, onChange) {
    var p = D.ym(value);
    var inp = h("input", { type: "month", value: p ? D.ymText(p) : "", "aria-label": "In service", min: "1900-01", max: "2200-12" });
    inp.addEventListener("input", function () { onChange(inp.value); });
    return inp;
  }

  function buildImprovements() {
    var body = T.clear($("#improvementRows"));
    var led = D.ledgerItems(data, dep);
    led.forEach(function (it) {
      function choice() { return dep.ledgerChoices[it.key] || (dep.ledgerChoices[it.key] = { cls: it.cls, date: it.date }); }
      body.appendChild(h("tr", null, [
        h("td", { class: "wrap" }, [it.description + (it.unit ? " (unit " + it.unit + ")" : ""), h("br"), h("small", { class: "muted", text: "From the owner ledger, " + it.ledgerDate })]),
        h("td", null, [monthInput(it.date, function (v) { choice().date = v; changed(); })]),
        h("td", { text: m2(it.cost) }),
        h("td", null, [classSelect(it.cls, function (v) { choice().cls = v; changed(); })]),
        h("td")
      ]));
    });
    dep.improvements.forEach(function (r, i) {
      var desc = h("input", { type: "text", value: r.description || "", maxlength: 80, "aria-label": "Description", placeholder: "New roof" });
      desc.addEventListener("input", function () { r.description = desc.value; changed(); });
      var cost = h("input", { type: "text", inputmode: "decimal", class: "money", value: T.fmtInput(r.cost), "aria-label": "Cost" });
      cost.addEventListener("input", function () { var n = T.num(cost.value); r.cost = n == null ? "" : n; changed(); });
      cost.addEventListener("blur", function () { cost.value = T.fmtInput(r.cost); });
      body.appendChild(h("tr", null, [
        h("td", null, [desc]),
        h("td", null, [monthInput(r.date, function (v) { r.date = v; changed(); })]),
        h("td", null, [cost]),
        h("td", null, [classSelect(r.cls, function (v) { r.cls = v; changed(); })]),
        h("td", null, [h("button", { type: "button", text: "Remove", "aria-label": "Remove " + (r.description || "improvement"),
          onclick: function () { dep.improvements.splice(i, 1); buildImprovements(); changed(); } })])
      ]));
    });
    if (!led.length && !dep.improvements.length)
      body.appendChild(h("tr", null, [h("td", { colspan: 5, class: "left muted", text: "No capital projects in the owner ledger. Add any improvements you've made since you bought the property." })]));
  }

  // ---- Results ---------------------------------------------------------------
  function yearRange() {
    var r = D.figure(data, THIS_YEAR), first = null, last = THIS_YEAR;
    if (r.start) first = r.start.y;
    r.items.forEach(function (it) { if (it.start && it.cost > 0) first = first == null ? it.start.y : Math.min(first, it.start.y); });
    if (r.sale) last = r.sale.y;
    if (first == null) return [];
    if (first > last) last = first;
    var out = [];
    for (var y = last; y >= first && out.length < 120; y--) out.push(y);
    return out;
  }
  function fillYears() {
    var ys = yearRange(), sel = T.clear($("#taxYear"));
    ys.forEach(function (y) { sel.appendChild(h("option", { value: y, text: y })); });
    if (!ys.length) { year = null; return; }
    if (year == null || ys.indexOf(Number(year)) < 0) {
      var pref = isSample ? 2026 : THIS_YEAR - 1;
      year = ys.indexOf(pref) >= 0 ? pref : ys[0];
    }
    sel.value = String(year);
  }

  function li(label, value, cls) {
    return h("li", { class: cls || "" }, [h("span", { text: label }), h("span", { text: value })]);
  }

  function render() {
    fillYears();
    var r = D.figure(data, year || THIS_YEAR);
    var b = r.basis, bs = T.clear($("#basisSummary"));
    bs.appendChild(li("Cost basis (price plus closing costs)", b.cost == null ? "–" : m2(b.cost)));
    bs.appendChild(li("Land, not depreciated" + (b.landMode === "assessed" ? " (" + (b.landShare * 100).toFixed(1) + "% from the assessment)" : ""), b.land == null ? "–" : m2(b.land)));
    bs.appendChild(li("Building basis to depreciate", b.building == null ? "–" : m2(b.building)));
    if (b.building != null && b.building > 0) bs.appendChild(li("A full year of building depreciation", m2(b.building / 27.5)));

    var rows = T.clear($("#itemRows")), yrRows = T.clear($("#yearRows")), ck = T.clear($("#checks")), rc = T.clear($("#recapRows"));
    r.checks.forEach(function (c) { ck.appendChild(h("li", { text: c })); });
    if (!year) {
      $("#yearLabel").textContent = "";
      $("#kThisYear").textContent = $("#kToDate").textContent = $("#kBasis").textContent = "–";
      $("#kpiYearLabel").textContent = "This year (line 18)";
      rows.appendChild(h("tr", null, [h("td", { colspan: 7, class: "left muted", text: "Add the purchase price, land value and in-service month, or an improvement, to see the schedule." })]));
      yrRows.appendChild(h("tr", null, [h("td", { colspan: 6, class: "left muted", text: "Nothing to show yet." })]));
      $("#recapHint").textContent = "";
      return;
    }
    $("#yearLabel").textContent = String(year);
    $("#kpiYearLabel").textContent = year + " (Schedule E line 18)";
    $("#kThisYear").textContent = m2(r.thisYear);
    $("#kToDate").textContent = m2(r.toDate.total);
    $("#kBasis").textContent = m2(r.adjustedBasis);

    r.items.forEach(function (it) {
      var notYet = it.start && it.start.y > year;
      rows.appendChild(h("tr", { class: it.cls === "skip" || notYet ? "count" : "" }, [
        h("td", { class: "wrap", text: it.description }),
        h("td", { text: D.CLASSES[it.cls].short }),
        h("td", { text: it.start ? D.ymText(it.start) : "not set" }),
        h("td", { text: m2(it.cost) }),
        h("td", { text: notYet ? "starts " + it.start.y : m2(it.thisYear) }),
        h("td", { text: m2(it.toDate) }),
        h("td", { text: it.cls === "skip" ? "–" : m2(it.left) })
      ]));
    });
    if (!r.items.length) rows.appendChild(h("tr", null, [h("td", { colspan: 7, class: "left muted", text: "Nothing to depreciate yet." })]));
    else rows.appendChild(h("tr", { class: "total" }, [h("td", { text: "Total" }), h("td"), h("td"), h("td"),
      h("td", { text: m2(r.thisYear) }), h("td", { text: m2(r.toDate.total) }), h("td")]));

    r.years.forEach(function (t) {
      yrRows.appendChild(h("tr", { class: t.year === Number(year) ? "sub" : "" }, [h("td", { text: String(t.year) }),
        h("td", { text: m2(t.real) }), h("td", { text: m2(t.short) }), h("td", { text: m2(t.total) }),
        h("td", { text: m2(t.cumulative) }), h("td", { text: m2(t.adjustedBasis) })]));
    });
    if (!r.years.length) yrRows.appendChild(h("tr", null, [h("td", { colspan: 6, class: "left muted", text: "Nothing to show yet." })]));

    var rate = r.ordinaryRate, rateText = rate == null ? null : rate + "%";
    var s = r.saleEstimate;
    if (s && s.gain != null) {
      $("#recapTitle").textContent = "Your sale in " + s.date;
      $("#recapHint").textContent = "Estimated from the sale price and the depreciation through the month of sale. The 25% is the top rate; yours may be lower.";
      rc.appendChild(li("Sale price less selling costs", m2(s.amountRealized)));
      rc.appendChild(li("Adjusted basis at sale", m2(s.adjustedBasis)));
      rc.appendChild(li(s.gain >= 0 ? "Gain" : "Loss", m2(s.gain), "sub"));
      rc.appendChild(li("Depreciation taxed back, building and improvements", m2(s.realRecapture)));
      rc.appendChild(li("Tax on it at up to 25%", m2(s.realTax)));
      if (s.shortDep > 0) {
        rc.appendChild(li("Depreciation taxed back, shorter-life items", m2(s.shortRecapture)));
        rc.appendChild(li(rateText ? "Tax on it at your " + rateText + " rate" : "Tax on it", s.shortTax == null ? "add your rate" : m2(s.shortTax)));
      }
      rc.appendChild(li("Rest of the gain, at capital gains rates", m2(s.capitalGain)));
    } else if (s) {
      $("#recapTitle").textContent = "Your sale in " + s.date;
      $("#recapHint").textContent = "Add a sale price to estimate the gain.";
      rc.appendChild(li("Depreciation through the sale, building and improvements", m2(s.realDep)));
      rc.appendChild(li("Depreciation through the sale, shorter-life items", m2(s.shortDep)));
      rc.appendChild(li("Adjusted basis at sale", m2(s.adjustedBasis)));
    } else {
      var rec = r.recapture;
      $("#recapTitle").textContent = "Taxed back if you sold";
      $("#recapHint").textContent = "If you sold at the end of " + year + " for more than your adjusted basis, about this much would be taxed back. It can't be more than your gain. The 25% is the top rate; yours may be lower.";
      rc.appendChild(li("Building and improvement depreciation so far", m2(rec.realDep)));
      rc.appendChild(li("Tax on it at up to 25%", m2(rec.realTax), "sub"));
      if (rec.shortDep > 0) {
        rc.appendChild(li("Shorter-life item depreciation so far", m2(rec.shortDep)));
        rc.appendChild(li(rateText ? "Tax on it at your " + rateText + " rate" : "Tax on it at your ordinary rate", rec.shortTax == null ? "add your rate" : m2(rec.shortTax), "sub"));
      }
    }
  }

  // ---- File handling ---------------------------------------------------------
  function show(d, sample, msg) {
    data = C.normalize(d);
    if (sample && !data.depreciation) data.depreciation = D.sampleDep();
    data.depreciation = D.normalizeDep(data.depreciation);
    dep = data.depreciation;
    isSample = sample; dirty = false; year = null;
    $("#propTitle").textContent = data.property.name || "Your property";
    $("#work").hidden = false;
    $("#emptyState").hidden = true;
    buildInputs();
    setStatus(msg, sample ? "" : "ok");
    render();
  }
  function confirmLeave() { return !dirty || window.confirm("Your changes aren't in a file yet and will be lost. Go on?"); }

  $("#taxYear").addEventListener("change", function () { year = Number(this.value); render(); });
  $("#loadFile").addEventListener("click", function () { if (!confirmLeave()) return; $("#filePicker").value = ""; $("#filePicker").click(); });
  $("#filePicker").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    F.open(f, FILE_OPTS).then(function (res) {
      var had = res.data && res.data.depreciation;
      show(res.data, false, "Read " + f.name + " on your device." + (had ? " It already has depreciation details." : " Fill in the property details below, then download your file to keep them.") +
        (res.upgraded ? " It was made with an older version of the budget page and was read without changing your file." : ""));
    }).catch(function (e) { T.status($("#fileStatus"), e.message, "err"); });
  });
  $("#loadSample").addEventListener("click", function () {
    if (!confirmLeave()) return;
    show(C.sampleData(), true, "Showing the sample file for a made-up property.");
  });
  $("#startBlank").addEventListener("click", function () {
    if (!confirmLeave()) return;
    show(C.blankData(), false, "Started without a file. Download your file when you're done, and load it on the rental budget page too if you like.");
  });
  $("#addImprovement").addEventListener("click", function () {
    dep.improvements.push({ description: "", date: "", cost: "", cls: "27.5" });
    buildImprovements(); changed();
    var rows = $("#improvementRows").querySelectorAll("input[type=text]");
    var last = rows[rows.length - 2]; if (last) last.focus();
  });
  $("#saveFile").addEventListener("click", function () {
    if (!data) { T.status($("#fileStatus"), "Load a budget file or start without one first.", "warn"); return; }
    F.save({ tool: C.TOOL, schemaVersion: C.SCHEMA_VERSION, data: data, name: data.property.name || "rental-budget" });
    dirty = false;
    setStatus("Downloaded your file to this device. It's your full rental budget file with the depreciation details added.", "ok");
  });
  $("#exportCSV").addEventListener("click", function () {
    if (!data || !year) { T.status($("#fileStatus"), "Fill in the property first.", "warn"); return; }
    F.saveCSV(D.csvRows(D.figure(data, year), data.property.name), (data.property.name || "rental").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-depreciation-" + year + ".csv");
  });
  $("#printBtn").addEventListener("click", function () { window.print(); });
  T.guardUnsaved(function () { return dirty; });
})();
