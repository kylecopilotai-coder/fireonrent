/* FIRE on Rent: rental operating budget page.
   Your numbers live only in this browser tab while it's open. Nothing is sent
   anywhere and nothing is kept by the site: no accounts, no cookies, no
   browser storage. "Download my file" puts a copy on your own device, and
   "Load my file" reads it back locally. */
(function () {
  "use strict";
  var C = window.BudgetCalc, F = window.FireFile;
  var data = C.sampleData();
  var dirty = false;        // edits since the last download or load
  var isSample = true;      // still showing the untouched sample
  var activeTab = "budget";
  var ledgerYear = "";

  // ---- Helpers --------------------------------------------------------------
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") e.textContent = attrs[k];
      else if (k === "class") e.className = attrs[k];
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    });
    (kids || []).forEach(function (k) { if (k != null) e.appendChild(typeof k === "string" ? document.createTextNode(k) : k); });
    return e;
  }
  function money(v, opts) {
    if (v == null || !isFinite(v)) return "–";
    var s = (v < 0 ? "-$" : "$") + Math.round(Math.abs(v)).toLocaleString("en-US");
    return opts && opts.signed && v > 0 ? "+" + s : s;
  }
  function fmtInput(v) {
    var n = C.num(v);
    return n == null ? "" : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  function monthLabel(ym) {
    var m = /^(\d{4})-(\d{2})$/.exec(ym || "");
    if (!m) return ym || "";
    return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleString("en-US", { month: "short", year: "numeric" });
  }

  function edited() {
    dirty = true; isSample = false;
    setStatus();
  }
  function setStatus(msg, tone) {
    var el = $("#fileStatus");
    el.className = "file-status" + (tone ? " " + tone : dirty ? " warn" : "");
    el.textContent = msg || (dirty ? "You have changes that aren't in a file yet. Download your file before you close this page, or they'll be gone."
      : isSample ? "Showing sample numbers for a made-up property." : "Your file on your device has everything shown here.");
  }
  window.addEventListener("beforeunload", function (e) {
    if (!dirty) return;
    e.preventDefault(); e.returnValue = "";
  });

  // A money box: shows commas, stores a number or "" (blank = unknown).
  function moneyBox(obj, key, label, after) {
    var inp = h("input", { type: "text", inputmode: "decimal", class: "money", value: fmtInput(obj[key]), "aria-label": label || key });
    inp.addEventListener("input", function () {
      var raw = inp.value.replace(/[^0-9.\-]/g, "");
      obj[key] = raw === "" || raw === "-" || raw === "." ? "" : Number(raw);
      edited(); if (after) after();
    });
    inp.addEventListener("blur", function () { inp.value = fmtInput(obj[key]); });
    return inp;
  }
  function textBox(obj, key, label, after, type) {
    var inp = h("input", { type: type || "text", value: obj[key] == null ? "" : String(obj[key]), "aria-label": label || key, maxlength: 200 });
    inp.addEventListener("input", function () { obj[key] = inp.value; edited(); if (after) after(); });
    return inp;
  }
  function pctBox(obj, key, label, after) {
    var inp = h("input", { type: "number", min: 0, max: 100, step: 0.1, value: obj[key] == null ? "" : obj[key], "aria-label": label });
    inp.addEventListener("input", function () {
      obj[key] = inp.value === "" ? "" : Math.min(100, Math.max(0, Number(inp.value)));
      edited(); if (after) after();
    });
    return inp;
  }

  // Short tag for a Schedule E line, e.g. "Sched. E line 14".
  function tag(line) {
    if (line === "several") return "several Sched. E lines";
    return line ? "Sched. E line " + line : "not on Sched. E";
  }

  // ---- Tabs -----------------------------------------------------------------
  function showTab(id) {
    activeTab = id;
    $$(".tab").forEach(function (t) { var on = t.dataset.tab === id; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; });
    $$(".panel").forEach(function (p) { p.hidden = p.id !== "panel-" + id; });
  }
  $$(".tab").forEach(function (t) { t.addEventListener("click", function () { showTab(t.dataset.tab); }); });

  // ---- Property -------------------------------------------------------------
  function renderProperty() {
    var box = $("#propertyFields"); box.innerHTML = "";
    box.appendChild(h("label", null, ["Property nickname ", h("small", { text: "for your own reference" }), textBox(data.property, "name", "Property nickname", function () { $("#propTitle").textContent = data.property.name || "Your property"; })]));
    box.appendChild(h("label", { class: "wide" }, ["Notes", textBox(data.property, "notes", "Notes")]));
    $("#propTitle").textContent = data.property.name || "Your property";
  }

  // ---- Next-year budget -----------------------------------------------------
  // Where a prefilled assumption came from, e.g. "from 2026 actual". Typing in the box clears it.
  function sourceNote(key) {
    var src = data.budgetSources && data.budgetSources[key];
    return h("span", { class: "src-note", id: "src-" + key, text: src ? " · from " + src : "" });
  }
  function typed(key) {
    return function () {
      if (data.budgetSources && data.budgetSources[key]) { delete data.budgetSources[key]; var el = $("#src-" + key); if (el) el.textContent = ""; }
      updateBudget();
    };
  }
  var BUDGET_COSTS = [
    ["admin", "Admin and bank fees", "per year"],
    ["grounds", "Grounds and snow", "per year"],
    ["repairs", "Routine repairs and inspections", "per year"],
    ["propertyTax", "Property tax", "per year"],
    ["insurance", "Insurance", "per year"],
    ["utilities", "Utilities you pay", "per year, the ones tenants don't pay"],
    ["otherRecurring", "Other recurring costs", "per year, e.g. HOA, pest control"]
  ];
  function renderBudget() {
    var b = data.budget;
    var units = $("#unitRows"); units.innerHTML = "";
    b.units.forEach(function (u, i) {
      units.appendChild(h("div", { class: "unit-row" }, [
        h("label", null, ["Unit", textBox(u, "label", "Unit name", null)]),
        h("label", null, ["Scheduled rent / month", moneyBox(u, "rent", "Scheduled rent for " + (u.label || "unit"), updateBudget)]),
        h("button", { type: "button", class: "icon danger", text: "Remove", disabled: b.units.length < 2, onclick: function () {
          b.units.splice(i, 1); edited(); renderBudget(); } })
      ]));
    });
    $("#addUnit").disabled = b.units.length >= 50;

    var grid = $("#budgetInputs"); grid.innerHTML = "";
    var yr = h("input", { type: "number", min: 2000, max: 2100, value: b.year, "aria-label": "Budget year" });
    yr.addEventListener("input", function () { b.year = yr.value === "" ? "" : Number(yr.value); edited(); updateBudget(); renderFinalize(); });
    grid.appendChild(h("label", null, ["Budget year", yr]));
    grid.appendChild(h("label", null, ["Vacancy and collection loss ", h("small", null, ["% of scheduled rent", sourceNote("vacancyPct")]), pctBox(b, "vacancyPct", "Vacancy percent", typed("vacancyPct"))]));
    grid.appendChild(h("label", null, ["Management fee ", h("small", null, ["% of rent collected, 0 if you self-manage", sourceNote("mgmtPct")]), pctBox(b, "mgmtPct", "Management percent", typed("mgmtPct"))]));
    BUDGET_COSTS.forEach(function (c) {
      grid.appendChild(h("label", null, [c[1] + " ", h("small", null, [c[2] + " · " + tag(C.BUDGET_LINES[c[0]]), sourceNote(c[0])]), moneyBox(b, c[0], c[1], typed(c[0]))]));
    });
    grid.appendChild(h("label", null, ["Mortgage payment ", h("small", null, ["per month, principal and interest. If your lender also collects property tax and insurance (escrow), leave that part out and enter them in their own boxes.", sourceNote("mortgageMonthly")]), moneyBox(b, "mortgageMonthly", "Mortgage payment", typed("mortgageMonthly"))]));
    grid.appendChild(h("label", null, ["Capital reserve ", h("small", null, ["per year, set aside for roofs, furnaces and other big items", sourceNote("capitalReserve")]), moneyBox(b, "capitalReserve", "Capital reserve", typed("capitalReserve"))]));
    updateBudget();
    renderFinalize();
  }
  $("#addUnit").addEventListener("click", function () {
    data.budget.units.push({ label: "Unit " + (data.budget.units.length + 1), rent: "" }); edited(); renderBudget();
  });

  // ---- Finalize ---------------------------------------------------------------
  function fmtDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  }
  function renderFinalize() {
    var y = Number(data.budget.year), ok = /^\d{4}$/.test(String(data.budget.year));
    var done = ok && C.finalizedFor(data, y), earlier = ok && C.lastFinalizedBefore(data, y);
    var fin = $("#finalizeBudget"), next = $("#startNextBudget"), fill = $("#fillFromPrior");
    fin.disabled = !ok;
    fin.textContent = done ? "Finalize " + y + " again" : "Finalize the " + (ok ? y : "") + " budget";
    next.hidden = !done; next.textContent = "Start the " + (y + 1) + " budget";
    fill.hidden = !!done || !earlier;
    $("#finalizeHint").textContent = !ok ? "Set a budget year first."
      : done ? "Your " + y + " budget is finalized and a copy is kept in your file. Start the " + (y + 1) + " budget and its assumptions fill in from your records."
      : earlier ? "Fill in from prior years sets these assumptions from your records for " + (y - 1) + " where you have at least " + C.MIN_MONTHS + " months, and from your " + earlier.year + " budget where you don't. Repairs, grounds, other costs and the capital reserve average up to three years. Rents stay as you typed them."
      : "When this budget is final, finalize it. Your file keeps a copy, and from then on each new year's assumptions fill in from your prior years.";
    var list = $("#finalizedList"); list.innerHTML = "";
    (data.finalized || []).slice().reverse().forEach(function (f) {
      var r = C.budget(f.budget);
      list.appendChild(h("li", null, [h("span", { text: f.year + " budget, finalized " + fmtDate(f.finalizedAt) }), h("strong", { text: money(r.margin) + " margin" })]));
    });
  }
  $("#finalizeBudget").addEventListener("click", function () {
    var y = data.budget.year;
    if (C.finalizedFor(data, y) && !confirm("Replace the finalized copy of your " + y + " budget with what's on screen now?")) return;
    if (!C.finalize(data)) return;
    edited(); renderFinalize();
    setStatus("Finalized the " + y + " budget. Download your file to keep it.", "warn");
  });
  $("#startNextBudget").addEventListener("click", function () {
    var p = C.startNext(data);
    edited(); renderBudget();
    setStatus("Started the " + data.budget.year + " budget from your " + (p ? p.base : "") + " budget and your records. Check each assumption, then download your file.", "warn");
  });
  $("#fillFromPrior").addEventListener("click", function () {
    if (!confirm("Replace the assumptions for " + data.budget.year + " with numbers from your prior years? Rents stay as they are.")) return;
    C.applyPrefill(data);
    edited(); renderBudget();
  });

  function lastFullYear() {
    var snap = C.annualSnapshot(data.history);
    for (var i = snap.length - 1; i >= 0; i--) if (snap[i].months === 12) return snap[i];
    return null;
  }

  function updateBudget() {
    var r = C.budget(data.budget), last = lastFullYear();
    $("#budgetYearLabel").textContent = data.budget.year || "next year";
    var rows = [
      ["Scheduled rent", r.scheduled, null, "", "3"],
      ["Vacancy and collection loss", -r.vacancy, null, "", null],
      ["Effective rent", r.effective, last ? last.income : null, "sub", "3"]
    ];
    r.costLines.forEach(function (l) { rows.push(["  " + l[0], -l[1], null, "indent", l[2]]); });
    rows.push(["Operating costs", -r.opCosts, last && last.opCosts != null ? -last.opCosts : null, "sub", null]);
    rows.push(["Operating margin before debt", r.margin, last ? last.margin : null, "total", null]);
    rows.push(["Mortgage", -r.debt, last && last.mortgage != null ? -last.mortgage : null, "", "12i"]);
    rows.push(["Capital reserve", -r.reserve, last && last.projects != null ? -last.projects : null, "", ""]);
    rows.push(["Cash after debt and reserve", r.afterDebt, last ? last.afterDebt : null, "total", null]);

    $("#lastYearHead").textContent = last ? last.year + " actual" : "Last full year";
    var body = $("#budgetTable tbody"); body.innerHTML = "";
    rows.forEach(function (row) {
      body.appendChild(h("tr", { class: row[3] || "" }, [
        h("td", { text: row[0].trim() }), h("td", { text: money(row[1] / 12) }), h("td", { text: money(row[1]) }),
        h("td", { class: "muted", text: row[2] == null ? "–" : money(row[2]) }),
        h("td", { class: "tax-tag", text: row[4] == null ? "" : row[4] === "12i" ? "12, interest only" : row[4] || "none" })
      ]));
    });
    $("#kpiMargin").textContent = money(r.margin);
    $("#kpiCash").textContent = money(r.afterDebt / 12);
    $("#kpiCash").className = r.afterDebt < 0 ? "neg" : "";
    var cashLabel = $("#kpiCash").nextElementSibling;
    if (cashLabel) cashLabel.textContent = r.missing.length ? "per month, incomplete" : "per month";
    $("#kpiRatio").textContent = r.expenseRatio == null ? "–" : Math.round(r.expenseRatio * 100) + "%";
    $("#budgetNote").textContent = (r.missing.length ? "Still blank: " + r.missing.join(", ") +
      ". Blank lines count as nothing in these totals, so enter 0 for any that don't apply. " : "") + (last
      ? "The last column is what actually happened in " + last.year + ", from your monthly history. Its effective rent is rent and other income collected, and its capital reserve row is what major projects cost that year."
      : "Add 12 months of history to compare this budget with a real year.");
  }

  // ---- Monthly history ------------------------------------------------------
  var HIST_COLS = [
    ["rent", "Rent collected"], ["otherIncome", "Other income"], ["opCosts", "Operating costs"],
    ["projects", "Major projects"], ["mortgage", "Mortgage paid"],
    ["ownerPayouts", "Payouts to you"], ["ownerFunding", "Money you put in"]
  ];
  function renderHistory() {
    var table = $("#historyTable");
    var head = h("tr", null, [h("th", { text: "Month" })].concat(HIST_COLS.map(function (c) {
        return h("th", null, [c[1], h("span", { class: "th-tag", text: tag(C.HISTORY_LINES[c[0]]) })]); }))
      .concat([h("th", { text: "Operating margin" }), h("th", { text: "Cash after debt" }), h("th", { text: "Note" }), h("th")]));
    var body = h("tbody");
    var rows = data.history.slice().map(function (r, i) { return { r: r, i: i }; })
      .sort(function (a, b) { return String(b.r.month).localeCompare(String(a.r.month)); });
    rows.forEach(function (o) {
      var r = o.r, tr = h("tr");
      var calc = function () {
        var c = C.historyRow(r);
        $(".c-margin", tr).textContent = money(c.margin);
        $(".c-after", tr).textContent = money(c.afterDebt);
        $(".c-after", tr).className = "c-after num" + (c.afterDebt != null && c.afterDebt < 0 ? " neg" : "");
        renderSnapshot();
      };
      tr.appendChild(h("td", null, [textBox(r, "month", "Month", calc, "month")]));
      HIST_COLS.forEach(function (c) { tr.appendChild(h("td", null, [moneyBox(r, c[0], c[1] + " " + r.month, calc)])); });
      tr.appendChild(h("td", { class: "c-margin num" }));
      tr.appendChild(h("td", { class: "c-after num" }));
      tr.appendChild(h("td", null, [textBox(r, "note", "Note", null)]));
      tr.appendChild(h("td", null, [h("button", { type: "button", class: "icon danger", text: "Remove", onclick: function () {
        data.history.splice(o.i, 1); edited(); renderHistory(); renderSnapshot(); updateBudget(); } })]));
      body.appendChild(tr);
      calc();
    });
    table.innerHTML = "";
    table.appendChild(h("thead", null, [head]));
    table.appendChild(body);
    $("#historyEmpty").hidden = data.history.length > 0;
  }
  $("#addMonth").addEventListener("click", function () {
    var latest = data.history.map(function (r) { return r.month; }).filter(Boolean).sort().pop();
    var next;
    if (latest) {
      var y = Number(latest.slice(0, 4)), m = Number(latest.slice(5, 7)) + 1;
      if (m > 12) { m = 1; y++; }
      next = y + "-" + String(m).padStart(2, "0");
    } else {
      var d = new Date(); d.setMonth(d.getMonth() - 1);
      next = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    }
    data.history.push({ month: next, rent: "", otherIncome: "", opCosts: "", projects: "", mortgage: "", ownerPayouts: "", ownerFunding: "", note: "" });
    edited(); renderHistory(); renderSnapshot();
  });

  // ---- Annual snapshot ------------------------------------------------------
  function renderSnapshot() {
    var snap = C.annualSnapshot(data.history);
    var table = $("#snapshotTable");
    table.innerHTML = "";
    $("#snapshotEmpty").hidden = snap.length > 0;
    if (!snap.length) return;
    var lines = [
      ["Months recorded", "months", "count"],
      ["Rent collected", "rent"], ["Other income", "otherIncome"], ["Operating costs", "opCosts"],
      ["Operating margin", "margin", "total"], ["Major projects", "projects"], ["Mortgage paid", "mortgage"],
      ["Cash after debt", "afterDebt", "total"], ["Payouts to you", "ownerPayouts", "transfer"], ["Money you put in", "ownerFunding", "transfer"]
    ];
    table.appendChild(h("thead", null, [h("tr", null, [h("th")].concat(snap.map(function (y) {
      return h("th", { text: String(y.year) + (y.months < 12 ? " (part)" : "") });
    })))]));
    var body = h("tbody");
    lines.forEach(function (l) {
      body.appendChild(h("tr", { class: l[2] || "" }, [h("td", { text: l[0] })].concat(snap.map(function (y) {
        var v = y[l[1]];
        return h("td", { class: "num" + (l[2] !== "count" && v != null && v < 0 ? " neg" : ""), text: l[2] === "count" ? String(v) : money(v) });
      }))));
    });
    table.appendChild(body);
  }

  // ---- Owner ledger ---------------------------------------------------------
  function renderLedger() {
    var years = C.ledgerYears(data.ledger);
    if (ledgerYear && years.indexOf(ledgerYear) < 0) ledgerYear = "";
    var sel = $("#ledgerYear");
    sel.innerHTML = "";
    sel.appendChild(h("option", { value: "", text: "All years" }));
    years.forEach(function (y) { sel.appendChild(h("option", { value: y, text: y })); });
    sel.value = ledgerYear;

    var body = $("#ledgerTable tbody"); body.innerHTML = "";
    data.ledger.map(function (e, i) { return { e: e, i: i }; })
      .filter(function (o) { return !ledgerYear || String(o.e.date || "").slice(0, 4) === ledgerYear; })
      .sort(function (a, b) { return String(b.e.date).localeCompare(String(a.e.date)); })
      .forEach(function (o) {
        var e = o.e;
        var cat = h("select", { "aria-label": "Category" }, C.LEDGER_CATEGORIES.map(function (c) { return h("option", { value: c, text: c }); }));
        cat.value = C.LEDGER_CATEGORIES.indexOf(e.category) >= 0 ? e.category : C.FALLBACK_CATEGORY;
        var line = h("select", { "aria-label": "Schedule E line", class: "line-select" }, C.SCHEDULE_E_ORDER.map(function (l) {
          return h("option", { value: l, text: l ? l + " " + C.SCHEDULE_E[l] : "None" }); }));
        line.value = C.entryLine(e);
        var note = C.CATEGORY_NOTES[cat.value];
        if (note) line.title = note;
        cat.addEventListener("change", function () {
          e.category = cat.value; e.scheduleE = C.CATEGORY_LINE[cat.value]; line.value = e.scheduleE;
          line.title = C.CATEGORY_NOTES[cat.value] || ""; edited(); renderLedgerTotals(); });
        line.addEventListener("change", function () { e.scheduleE = line.value; edited(); renderLedgerTotals(); });
        body.appendChild(h("tr", null, [
          h("td", null, [textBox(e, "date", "Date", function () { renderLedgerTotals(); }, "date")]),
          h("td", null, [cat]),
          h("td", null, [line]),
          h("td", null, [textBox(e, "unit", "Unit")]),
          h("td", null, [textBox(e, "description", "Description")]),
          h("td", null, [moneyBox(e, "cashIn", "Cash in", renderLedgerTotals)]),
          h("td", null, [moneyBox(e, "cashOut", "Cash out", renderLedgerTotals)]),
          h("td", null, [textBox(e, "source", "Source")]),
          h("td", null, [h("button", { type: "button", class: "icon danger", text: "Remove", onclick: function () {
            data.ledger.splice(o.i, 1); edited(); renderLedger(); } })])
        ]));
      });
    $("#ledgerEmpty").hidden = data.ledger.length > 0;
    renderLedgerTotals();
  }
  function renderLedgerTotals() {
    var t = C.ledgerTotals(data.ledger, ledgerYear);
    $("#ledgerIn").textContent = money(t.cashIn);
    $("#ledgerOut").textContent = money(t.cashOut);
    $("#ledgerNet").textContent = money(t.net);
    $("#ledgerNet").className = t.net < 0 ? "neg" : "";
    var list = $("#ledgerByCat"); list.innerHTML = "";
    C.LEDGER_CATEGORIES.forEach(function (c) {
      var v = t.byCategory[c]; if (!v) return;
      var net = v.cashIn - v.cashOut;
      list.appendChild(h("li", { class: C.TRANSFER_CATEGORIES.indexOf(c) >= 0 ? "transfer" : "" },
        [h("span", { text: c }), h("strong", { class: net < 0 ? "neg" : "", text: money(net, { signed: true }) })]));
    });
    var lines = $("#ledgerByLine"); lines.innerHTML = "";
    C.SCHEDULE_E_ORDER.forEach(function (l) {
      if (!l || t.byLine[l] == null) return;
      lines.appendChild(h("li", null, [h("span", { text: "Line " + l + " " + C.SCHEDULE_E[l] }), h("strong", { text: money(t.byLine[l]) })]));
    });
    $("#seIncome").textContent = money(t.scheduleE.income);
    $("#seExpenses").textContent = money(t.scheduleE.expenses);
    $("#seNet").textContent = money(t.scheduleE.net);
    $("#seYear").textContent = ledgerYear ? "for " + ledgerYear : "for all years shown";
  }
  $("#ledgerYear").addEventListener("change", function () { ledgerYear = this.value; renderLedger(); });
  $("#addEntry").addEventListener("click", function () {
    var today = new Date();
    data.ledger.push({ scheduleE: "3", date: today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0"),
      category: "Rent", unit: "", description: "", cashIn: "", cashOut: "", source: "" });
    ledgerYear = ""; edited(); renderLedger();
  });

  // ---- Files ----------------------------------------------------------------
  var FILE_OPTS = { tool: C.TOOL, toolLabel: "the rental budget", schemaVersion: C.SCHEMA_VERSION, migrations: C.MIGRATIONS };

  $("#downloadFile").addEventListener("click", function () {
    data.taxTags = C.taxTags();
    F.save({ tool: C.TOOL, schemaVersion: C.SCHEMA_VERSION, data: data, name: data.property.name || "rental-budget" });
    dirty = false;
    setStatus("Downloaded a copy to your device at " + new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) +
      ". Keep that file somewhere safe. It's the only copy, and we don't have one.", "ok");
  });
  $("#loadFile").addEventListener("click", function () {
    if (dirty && !window.confirm("Load another file? Changes you haven't downloaded will be lost.")) return;
    $("#filePicker").value = ""; $("#filePicker").click();
  });
  $("#filePicker").addEventListener("change", function () {
    var file = this.files && this.files[0];
    if (!file) return;
    F.open(file, FILE_OPTS).then(function (res) {
      data = C.normalize(res.data); dirty = false; isSample = false; ledgerYear = "";
      renderAll();
      setStatus("Loaded " + file.name + (res.upgraded ? ". It was made with an older version, so it was updated to the current layout. Download it again to keep the update." : "."), "ok");
    }).catch(function (err) { setStatus(err.message, "err"); });
  });
  $("#loadSample").addEventListener("click", function () {
    if (dirty && !window.confirm("Load the sample? Changes you haven't downloaded will be lost.")) return;
    data = C.sampleData(); dirty = false; isSample = true; ledgerYear = ""; renderAll(); setStatus();
  });
  $("#startBlank").addEventListener("click", function () {
    if (dirty && !window.confirm("Start blank? Changes you haven't downloaded will be lost.")) return;
    data = C.blankData(); dirty = false; isSample = false; ledgerYear = ""; renderAll(); showTab("budget");
    setStatus("Blank budget ready. Enter your numbers, then download your file.");
  });

  // CSV of the tab you're looking at.
  $("#exportCSV").addEventListener("click", function () {
    var name = (data.property.name || "rental-budget").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "rental-budget";
    var rows;
    if (activeTab === "history") {
      rows = [["Month"].concat(HIST_COLS.map(function (c) { return c[1]; }), ["Operating margin", "Cash after debt", "Note"])];
      data.history.slice().sort(function (a, b) { return String(a.month).localeCompare(String(b.month)); }).forEach(function (r) {
        var c = C.historyRow(r);
        rows.push([r.month].concat(HIST_COLS.map(function (k) { return C.num(r[k[0]]); }), [c.margin, c.afterDebt, r.note || ""]));
      });
    } else if (activeTab === "snapshot") {
      var snap = C.annualSnapshot(data.history);
      rows = [["Year", "Months", "Rent collected", "Other income", "Operating costs", "Operating margin", "Major projects", "Mortgage paid", "Cash after debt", "Payouts to you", "Money you put in"]];
      snap.forEach(function (y) { rows.push([y.year, y.months, y.rent, y.otherIncome, y.opCosts, y.margin, y.projects, y.mortgage, y.afterDebt, y.ownerPayouts, y.ownerFunding]); });
    } else if (activeTab === "ledger") {
      rows = [["Date", "Category", "Schedule E line", "Unit", "Description", "Cash in", "Cash out", "Source"]];
      data.ledger.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); }).forEach(function (e) {
        rows.push([e.date, e.category, C.entryLine(e) || "none", e.unit, e.description, C.num(e.cashIn), C.num(e.cashOut), e.source]);
      });
    } else {
      var r = C.budget(data.budget);
      rows = [["Budget " + data.budget.year, "Per month", "Per year", "Schedule E line"]];
      data.budget.units.forEach(function (u) { rows.push(["Scheduled rent: " + (u.label || "Unit"), C.num(u.rent), (C.num(u.rent) || 0) * 12, "3"]); });
      [["Scheduled rent", r.scheduled, "3"], ["Vacancy and collection loss", -r.vacancy, ""], ["Effective rent", r.effective, "3"]]
        .concat(r.costLines.map(function (l) { return [l[0], -l[1], l[2]]; }))
        .concat([["Operating costs", -r.opCosts, ""], ["Operating margin before debt", r.margin, ""], ["Mortgage", -r.debt, "12 (interest only)"],
          ["Capital reserve", -r.reserve, "none"], ["Cash after debt and reserve", r.afterDebt, ""]])
        .forEach(function (l) { rows.push([l[0], Math.round(l[1] / 12 * 100) / 100, Math.round(l[1] * 100) / 100, l[2]]); });
    }
    F.saveCSV(rows, name + "-" + activeTab + ".csv");
  });

  function renderAll() {
    renderProperty(); renderBudget(); renderHistory(); renderSnapshot(); renderLedger();
  }
  renderAll();
  showTab("budget");
  setStatus();

  // ---- Paid access (see access.js) -------------------------------------------
  // Without an active key, the sample stays open to try, but starting your own
  // budget and downloading or loading a file need access.
  var GATED = ["#downloadFile", "#loadFile", "#startBlank", "#exportCSV"];
  GATED.forEach(function (s) { var b = $(s); b.dataset.title = b.getAttribute("title") || ""; });
  function applyAccess(on) {
    GATED.forEach(function (s) {
      var b = $(s); b.disabled = !on;
      if (on) { if (b.dataset.title) b.title = b.dataset.title; else b.removeAttribute("title"); }
      else b.title = "Needs access. See the box above.";
    });
  }
  if (window.FireAccess) {
    var acc = window.FireAccess.mount({ bar: $("#accessBar"), cfg: window.FIRE_ACCESS_CONFIG || {}, onChange: applyAccess });
    if (acc.configured) $("#accessPrivacy").hidden = false;
  }
})();
