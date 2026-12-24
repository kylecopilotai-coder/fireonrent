/* FIRE on Rent: multi-property FIRE plan page. Budget files are read in this
   browser tab; the plan runs here with the calculator's engine. Nothing is sent
   anywhere and nothing is kept by the site. */
(function () {
  "use strict";
  var T = window.Toolkit, P = window.MultiPlan, F = window.FireFile, C = window.BudgetCalc, TAX = window.TAX_DATA;
  var $ = T.$, h = T.h, money = T.money;
  var FILE_OPTS = { tool: P.TOOL, toolLabel: "the multi-property plan", schemaVersion: P.SCHEMA_VERSION, migrations: P.MIGRATIONS };
  var BUDGET_OPTS = { tool: C.TOOL, toolLabel: "the rental budget", schemaVersion: C.SCHEMA_VERSION, migrations: C.MIGRATIONS };
  var x = P.sample(), dirty = false, isSample = true;
  T.guardUnsaved(function () { return dirty; });

  function edited() { dirty = true; isSample = false; status(); render(); }
  function status(msg, tone) {
    T.status($("#fileStatus"), msg || (dirty ? "You have changes that aren't in a file yet. Download your plan if you want to keep them."
      : isSample ? "Showing a made-up example with two rentals. Add your own budget files or start blank." : "Your plan file on your device has everything shown here."),
      tone || (dirty ? "warn" : ""));
  }

  function propCard(p, i) {
    var figs = h("p", { class: "prop-figs" });
    var nm = h("input", { type: "text", value: p.name, "aria-label": "Property name", maxlength: 80 });
    nm.addEventListener("input", function () { p.name = nm.value; dirty = true; isSample = false; status(); renderResults(); });
    var rm = h("button", { type: "button", class: "icon danger", text: "Remove" });
    rm.addEventListener("click", function () { x.properties.splice(i, 1); edited(); build(); });
    var grid = h("div", { class: "grid" });
    var f = function (k, label, o) { o = o || {}; o.onChange = function () { edited(); }; grid.appendChild(T.field(p, k, label, o)); };
    f("rentMonthly", "Rent, all units, per month");
    f("vacancyPct", "Vacancy %", { kind: "number", min: 0, max: 100, step: 0.5 });
    f("mgmtPct", "Management %", { kind: "number", min: 0, max: 50, step: 0.5 });
    f("propertyTax", "Property tax per year");
    f("insurance", "Insurance per year");
    f("otherCosts", "Other costs per year", { hint: "repairs, utilities, grounds, admin" });
    f("reserve", "Capital reserve per year");
    f("mortgageMonthly", "Mortgage payment per month", { hint: "principal and interest only, without escrow for tax and insurance" });
    f("yearsLeft", "Years left on the loan", { kind: "number", min: 0, max: 40, step: 0.5, hint: "needed when there's a mortgage payment" });
    f("ratePct", "Loan interest rate %", { kind: "number", min: 0, max: 20, step: 0.01 });
    var src = p.fromFile ? h("p", { class: "hint small", text: "From a rental budget file" + (p.budgetYear ? ", " + p.budgetYear + " budget" : "") + ". Changes here stay in this plan; your budget file isn't changed." }) : null;
    var card = h("div", { class: "prop-card" }, [h("header", null, [nm, rm]), figs, src, grid]);
    card._figs = figs; card._p = p;
    return card;
  }
  function updateFigs() {
    Array.prototype.forEach.call(document.querySelectorAll("#props .prop-card"), function (card) {
      var y = P.propertyYear(card._p);
      T.clear(card._figs);
      [["Rent", y.gross], ["After costs", y.noi], ["Loan", y.debt], ["Left over", y.cash]].forEach(function (a) {
        card._figs.appendChild(h("span", null, [a[0] + " ", h("b", { text: money(a[1]) }), "/yr"]));
      });
    });
  }

  function stateSelect() {
    var sel = h("select", { "aria-label": "State" });
    Object.keys(TAX.states).sort(function (a, b) { return TAX.states[a][0].localeCompare(TAX.states[b][0]); }).forEach(function (code) {
      var o = h("option", { value: code, text: TAX.states[code][0] }); if (code === x.plan.tax.state) o.selected = true; sel.appendChild(o);
    });
    sel.addEventListener("change", function () { x.plan.tax.state = sel.value; edited(); });
    return h("label", null, ["State you'll live in", sel]);
  }
  function statusSelect() {
    var sel = h("select", { "aria-label": "Filing status" });
    [["married", "Married filing jointly"], ["single", "Single"]].forEach(function (a) {
      var o = h("option", { value: a[0], text: a[1] }); if (a[0] === x.plan.tax.status) o.selected = true; sel.appendChild(o);
    });
    sel.addEventListener("change", function () { x.plan.tax.status = sel.value; edited(); });
    return h("label", null, ["Tax filing status", sel]);
  }

  function build() {
    var props = T.clear($("#props"));
    x.properties.forEach(function (p, i) { props.appendChild(propCard(p, i)); });
    $("#noProps").hidden = x.properties.length > 0;
    $("#addBudgets").disabled = $("#addManual").disabled = x.properties.length >= P.MAX_PROPS;
    var pl = x.plan, a = T.clear($("#planInputs")), t = T.clear($("#taxInputs")), g = T.clear($("#assumeInputs"));
    var f = function (box, k, label, o) { o = o || {}; o.onChange = function () { edited(); }; box.appendChild(T.field(pl, k, label, o)); };
    f(a, "age", "Your age", { kind: "number", min: 18, max: 90, step: 1 });
    f(a, "planAge", "Plan to age", { kind: "number", min: 60, max: 110, step: 1 });
    f(a, "spending", "Yearly spending in retirement", { hint: "today's dollars, before tax" });
    f(a, "portfolio", "Savings and investments now");
    f(a, "savings", "You add per year until you retire");
    t.appendChild(statusSelect()); t.appendChild(stateSelect());
    f(g, "returnRate", "Investment return %", { kind: "number", min: 0, max: 15, step: 0.1 });
    f(g, "inflation", "Inflation %", { kind: "number", min: 0, max: 10, step: 0.1 });
    f(g, "swr", "Withdrawal rate %", { kind: "number", min: 2, max: 8, step: 0.1 });
    f(g, "rentGrowth", "Rent growth %", { kind: "number", min: -5, max: 10, step: 0.1 });
    f(g, "expenseGrowth", "Cost growth %", { kind: "number", min: -5, max: 10, step: 0.1 });
  }

  function renderResults() {
    var r = P.analyze(x), pl = x.plan;
    var a = T.clear($("#answer"));
    if (r.invalid) {
      // Hold back the results until the plan can be worked out, rather than show a guess.
      a.className = "big-answer warn";
      a.textContent = r.invalid === "ages"
        ? "Enter your age and the age to plan to, with the plan age later than your age, to see your results."
        : "Enter the years left on the loan for " + r.missing.join(", ") + " to see your results. Without it the plan can't tell when the payment ends.";
      ["#fiNumber", "#classicNumber", "#cashNow"].forEach(function (s) { $(s).textContent = "–"; });
      $("#cashShare").textContent = ""; $("#afterPayoff").textContent = "";
      T.clear($("#propRows")); T.clear($("#propTotal"));
      updateFigs();
      return;
    }
    var R = r.result;
    if (!(Number(pl.spending) > 0)) {
      a.className = "big-answer warn"; a.textContent = "Enter your yearly spending in retirement to see when you could retire.";
    } else if (R.fiAge == null) {
      a.className = "big-answer warn";
      a.appendChild(h("strong", { text: "Not by age " + pl.planAge + " with these numbers. " }));
      a.appendChild(document.createTextNode("Try saving more, spending less, or adding a property, and watch the age move."));
    } else if (R.fiAge <= Number(pl.age)) {
      a.className = "big-answer";
      a.appendChild(h("strong", { text: "You could retire now. " }));
      a.appendChild(document.createTextNode("Your rentals and savings cover your spending through age " + pl.planAge + " on these assumptions."));
    } else {
      a.className = "big-answer";
      a.appendChild(h("strong", { text: "You could retire at " + R.fiAge + ", " }));
      a.appendChild(document.createTextNode("in " + (R.fiAge - Number(pl.age)) + " years, with savings lasting to age " + pl.planAge + "."));
    }
    $("#fiNumber").textContent = money(Math.max(0, R.today.fiNumber));
    $("#classicNumber").textContent = money(R.today.classicNumber);
    $("#cashNow").textContent = money(r.totals.cash) + " a year";
    $("#cashShare").textContent = r.coverToday == null ? "" : "covers " + Math.round(r.coverToday * 100) + "% of your spending today";
    var ap = $("#afterPayoff");
    if (R.afterPayoff && Number(pl.spending) > 0) {
      ap.textContent = "Once every loan is paid off, after the last payment at age " + (R.afterPayoff.age - 1) + ", you'd need about " + money(Math.max(0, R.afterPayoff.fiNumberReal)) +
        " in today's dollars, since the rentals' full cash after costs, about " + Math.round(r.coverAfterPayoff * 100) + "% of today's spending, would be yours.";
    } else ap.textContent = "";
    var tb = T.clear($("#propRows"));
    r.rows.forEach(function (row) {
      tb.appendChild(h("tr", null, [h("td", { class: "left", text: row.name }), h("td", { text: money(row.year.noi) }), h("td", { text: money(row.year.debt) }),
        h("td", { text: money(row.year.cash) }), h("td", { text: !row.hasLoan ? "No loan" : row.payoffAge != null ? "Age " + row.payoffAge : "–" })]));
    });
    var tf = T.clear($("#propTotal"));
    if (r.rows.length > 1) tf.appendChild(h("tr", { class: "total" }, [h("td", { class: "left", text: "All rentals" }), h("td", { text: money(r.totals.noi) }),
      h("td", { text: money(r.totals.debt) }), h("td", { text: money(r.totals.cash) }), h("td")]));
    updateFigs();
  }
  function render() { renderResults(); }

  function addBudgetFiles(files) {
    var list = Array.prototype.slice.call(files || []), added = [], errors = [];
    var room = P.MAX_PROPS - x.properties.length;
    if (list.length > room) { errors.push("This plan holds up to " + P.MAX_PROPS + " properties."); list = list.slice(0, Math.max(0, room)); }
    return list.reduce(function (pr, file) {
      return pr.then(function () {
        return F.open(file, BUDGET_OPTS).then(function (res) {
          if (isSample) { x.properties = []; isSample = false; }
          x.properties.push(P.fromBudget(res.data)); added.push(file.name);
        }).catch(function (e) { errors.push(file.name + ": " + e.message); });
      });
    }, Promise.resolve()).then(function () {
      if (added.length) { dirty = true; build(); render(); }
      var msg = (added.length ? "Added " + added.length + (added.length === 1 ? " property" : " properties") + " from your device. Add the years left and rate on each loan." : "") +
        (errors.length ? (added.length ? " " : "") + errors.join(" ") : "");
      status(msg, errors.length ? (added.length ? "warn" : "err") : "ok");
    });
  }

  $("#downloadFile").addEventListener("click", function () {
    F.save({ tool: P.TOOL, schemaVersion: P.SCHEMA_VERSION, data: x, name: "fire-plan" });
    dirty = false; isSample = false; status("Downloaded your plan. Load it next time to pick up where you left off.", "ok");
  });
  $("#loadFile").addEventListener("click", function () { $("#filePicker").value = ""; $("#filePicker").click(); });
  $("#filePicker").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    F.open(f, FILE_OPTS).then(function (res) {
      x = P.normalize(res.data); dirty = false; isSample = false; build(); render(); status("Loaded " + f.name + " from your device.", "ok");
    }).catch(function (e) { status(e.message, "err"); });
  });
  $("#addBudgets").addEventListener("click", function () { $("#budgetPicker").value = ""; $("#budgetPicker").click(); });
  $("#budgetPicker").addEventListener("change", function () { addBudgetFiles(this.files); });
  $("#addManual").addEventListener("click", function () {
    if (isSample) { x.properties = []; isSample = false; }
    x.properties.push(P.blankProperty("Property " + (x.properties.length + 1))); edited(); build();
    var cards = document.querySelectorAll("#props .prop-card"); var last = cards[cards.length - 1];
    if (last && last.scrollIntoView) last.scrollIntoView({ block: "nearest" });
  });
  $("#loadSample").addEventListener("click", function () { x = P.sample(); dirty = false; isSample = true; build(); render(); status(); });
  $("#startBlank").addEventListener("click", function () { x = P.blank(); dirty = false; isSample = false; build(); render(); status("Started blank. Add your rental budget files or a property by hand."); });
  build(); render(); status();
})();
