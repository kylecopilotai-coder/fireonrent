/* FIRE on Rent: year-end tax summary page. Reads a rental budget file on this
   device and adds up its owner ledger by Schedule E line. Nothing is uploaded,
   nothing is stored. */
(function () {
  "use strict";
  var T = window.Toolkit, C = window.BudgetCalc, F = window.FireFile, S = window.TaxSummary;
  var $ = T.$, h = T.h, money = T.money;
  var data = null, year = null, isSample = false;
  var FILE_OPTS = { tool: C.TOOL, toolLabel: "the rental budget", schemaVersion: C.SCHEMA_VERSION, migrations: C.MIGRATIONS };

  function show(d, sample, msg) {
    data = C.normalize(d); isSample = sample;
    var ys = S.years(data);
    var sel = T.clear($("#taxYear"));
    ys.forEach(function (y) { sel.appendChild(h("option", { value: y, text: y })); });
    year = ys.length ? (ys.indexOf(String(new Date().getFullYear() - 1)) >= 0 && !sample ? String(new Date().getFullYear() - 1) : ys[0]) : null;
    if (year) sel.value = year;
    $("#propTitle").textContent = data.property.name || "Your property";
    $("#results").hidden = false;
    $("#emptyState").hidden = true;
    T.status($("#fileStatus"), msg, sample ? "" : "ok");
    render();
  }

  function render() {
    var body = T.clear($("#lineRows")), lo = T.clear($("#leftOutRows")), ck = T.clear($("#checks")), det = T.clear($("#detail"));
    if (!year) {
      $("#sumIncome").textContent = $("#sumExpenses").textContent = $("#sumNet").textContent = "–";
      ck.appendChild(h("li", { text: "This file has no owner ledger entries yet. Add them on the Owner ledger tab of the rental budget page, download the file, and load it here." }));
      $("#yearLabel").textContent = "";
      return;
    }
    var s = S.summary(data, year);
    $("#yearLabel").textContent = year;
    $("#sumIncome").textContent = money(s.income, { cents: true });
    $("#sumExpenses").textContent = money(s.expenses, { cents: true });
    $("#sumNet").textContent = money(s.net, { cents: true });
    $("#sumNet").classList.toggle("neg", s.net < 0);
    s.lines.forEach(function (l) {
      var empty = !l.amount && !l.entries.length;
      body.appendChild(h("tr", { class: empty ? "count" : (l.line === "3" ? "sub" : "") }, [
        h("td", { text: "Line " + l.line + ": " + l.label }),
        h("td", { text: l.line === "18" ? "not figured here" : empty ? "–" : money(l.amount, { cents: true }) }),
        h("td", { text: l.entries.length ? String(l.entries.length) : "" })
      ]));
    });
    if (!s.leftOut.length) lo.appendChild(h("li", { text: "Nothing left out for " + year + "." }));
    s.leftOut.forEach(function (o) {
      var bits = [];
      if (o.cashIn) bits.push(money(o.cashIn, { cents: true }) + " in");
      if (o.cashOut) bits.push(money(o.cashOut, { cents: true }) + " out");
      lo.appendChild(h("li", { class: "transfer" }, [h("span", { text: o.category + (o.note ? ". " + o.note : "") }), h("span", { text: bits.join(", ") })]));
    });
    s.checks.forEach(function (c) { ck.appendChild(h("li", { text: c })); });
    s.lines.forEach(function (l) {
      if (!l.entries.length) return;
      det.appendChild(h("tr", { class: "sub" }, [h("td", { colspan: 4, class: "left", text: "Line " + l.line + ": " + l.label }), h("td", { text: money(l.amount, { cents: true }) })]));
      l.entries.forEach(function (e) {
        det.appendChild(h("tr", { class: "indent" }, [h("td", { text: e.date }), h("td", { class: "left", text: e.category }),
          h("td", { class: "left", text: e.unit }), h("td", { class: "wrap", text: e.description }), h("td", { text: money(e.amount, { cents: true }) })]));
      });
    });
    if (!det.firstChild) det.appendChild(h("tr", null, [h("td", { colspan: 5, class: "left muted", text: "No entries on Schedule E lines for " + year + "." })]));
  }

  $("#taxYear").addEventListener("change", function () { year = this.value; render(); });
  $("#loadFile").addEventListener("click", function () { $("#filePicker").value = ""; $("#filePicker").click(); });
  $("#filePicker").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    F.open(f, FILE_OPTS).then(function (res) {
      show(res.data, false, "Read " + f.name + " on your device." + (res.upgraded ? " It was made with an older version of the budget page and was read without changing your file." : ""));
    }).catch(function (e) { T.status($("#fileStatus"), e.message, "err"); });
  });
  $("#loadSample").addEventListener("click", function () {
    show(C.sampleData(), true, "Showing the sample budget file for a made-up property.");
  });
  $("#exportCSV").addEventListener("click", function () {
    if (!data || !year) { T.status($("#fileStatus"), "Load a budget file first.", "warn"); return; }
    F.saveCSV(S.csvRows(S.summary(data, year), data.property.name), (data.property.name || "rental").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-schedule-e-" + year + ".csv");
  });
  $("#printBtn").addEventListener("click", function () { window.print(); });
})();
