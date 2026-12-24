/* FIRE on Rent: statement check page. Matches a manager's or bank's statement
   to the owner ledger in a rental budget file. Both files are read on this
   device; nothing is uploaded and nothing is kept. */
(function () {
  "use strict";
  var T = window.Toolkit, C = window.BudgetCalc, F = window.FireFile, M = window.StatementCheck;
  var $ = T.$, h = T.h, money = T.money;
  var FILE_OPTS = { tool: C.TOOL, toolLabel: "the rental budget", schemaVersion: C.SCHEMA_VERSION, migrations: C.MIGRATIONS };
  var budget = null, budgetName = "", rows = null, map = null, result = null, added = 0, picks = {};
  T.guardUnsaved(function () { return added > 0; });

  function m2(v) { return money(v, { cents: true }); }

  // ---- Budget file -----------------------------------------------------------
  function setBudget(d, label, msg) {
    budget = C.normalize(d); budgetName = label; added = 0;
    $("#propTitle").textContent = budget.property.name || "Your property";
    T.status($("#budgetStatus"), msg, "ok");
    buildSources();
    run();
  }
  $("#loadBudget").addEventListener("click", function () { $("#budgetPicker").value = ""; $("#budgetPicker").click(); });
  $("#budgetPicker").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    F.open(f, FILE_OPTS).then(function (res) { setBudget(res.data, f.name, "Read " + f.name + " on your device. Its ledger has " + (res.data.ledger || []).length + " entries."); })
      .catch(function (e) { T.status($("#budgetStatus"), e.message, "err"); });
  });

  // ---- Statement -------------------------------------------------------------
  var stmtLabel = "";
  // How many rows were read, not counting a header row of column names.
  function stmtReadStatus() {
    var n = rows.length - (map.hasHeader ? 1 : 0);
    T.status($("#stmtStatus"), "Read " + stmtLabel + " on your device: " + n + (n === 1 ? " row" : " rows") +
      (map.hasHeader ? " below the column names" : "") + ". Check the columns below.", "ok");
  }
  function setStatement(text, label) {
    rows = M.parseCSV(text);
    if (!rows.length) { T.status($("#stmtStatus"), "That statement has no rows that could be read.", "err"); rows = null; return; }
    var g = M.guessColumns(rows[0]);
    map = { date: g.date, description: g.description, amount: g.amount, moneyIn: g.moneyIn, moneyOut: g.moneyOut, hasHeader: g.hasHeader,
      dateOrder: "mdy", flip: false };
    stmtLabel = label;
    buildMapping();
    stmtReadStatus();
    run();
  }
  $("#loadStmt").addEventListener("click", function () { $("#stmtPicker").value = ""; $("#stmtPicker").click(); });
  $("#stmtPicker").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    T.readText(f, 5 * 1024 * 1024).then(function (txt) { setStatement(txt, f.name); })
      .catch(function (e) { T.status($("#stmtStatus"), e.message, "err"); });
  });
  $("#usePasted").addEventListener("click", function () {
    var txt = $("#pasteBox").value;
    if (!txt.trim()) { T.status($("#stmtStatus"), "Paste the statement's rows into the box first.", "warn"); return; }
    setStatement(txt, "the pasted rows");
  });
  $("#trySample").addEventListener("click", function () {
    setBudget(C.sampleData(), "sample", "Showing the sample budget file for a made-up property.");
    $("#pasteBox").value = M.sampleStatement();
    setStatement(M.sampleStatement(), "the sample manager statement");
    $("#sourceSel").value = "Manager statement";
    run();
  });

  function colSelect(key, label, allowNone) {
    var sel = h("select", { "aria-label": label });
    if (allowNone) sel.appendChild(h("option", { value: "-1", text: "(none)" }));
    var head = rows[0];
    head.forEach(function (c, i) {
      var name = map.hasHeader ? (c || "Column " + (i + 1)) : "Column " + (i + 1) + (c ? " (" + c.slice(0, 18) + ")" : "");
      sel.appendChild(h("option", { value: String(i), text: name }));
    });
    sel.value = String(map[key]);
    sel.addEventListener("change", function () { map[key] = Number(sel.value); run(); });
    return h("label", null, [label, sel]);
  }
  function buildMapping() {
    var box = T.clear($("#mapping"));
    $("#mapCard").hidden = false;
    var hdr = h("input", { type: "checkbox" }); hdr.checked = map.hasHeader;
    hdr.addEventListener("change", function () { map.hasHeader = hdr.checked; buildMapping(); stmtReadStatus(); run(); });
    box.appendChild(colSelect("date", "Date column", false));
    box.appendChild(colSelect("description", "Description column", true));
    box.appendChild(colSelect("amount", "Amount column (one column, + and -)", true));
    box.appendChild(colSelect("moneyIn", "Or: money in column", true));
    box.appendChild(colSelect("moneyOut", "And: money out column", true));
    var order = h("select", { "aria-label": "Date style" }, [h("option", { value: "mdy", text: "Month first (01/31/2026)" }), h("option", { value: "dmy", text: "Day first (31/01/2026)" })]);
    order.value = map.dateOrder;
    order.addEventListener("change", function () { map.dateOrder = order.value; run(); });
    box.appendChild(h("label", null, ["Date style", order]));
    var flip = h("input", { type: "checkbox" }); flip.checked = map.flip;
    flip.addEventListener("change", function () { map.flip = flip.checked; run(); });
    box.appendChild(h("label", { class: "inline" }, [hdr, "First row is column names"]));
    box.appendChild(h("label", { class: "inline" }, [flip, "Flip signs (money out shows as plus)"]));
  }
  function buildSources() {
    var sel = $("#sourceSel"), keep = sel.value;
    T.clear(sel);
    sel.appendChild(h("option", { value: "", text: "Any ledger entry" }));
    var seen = {};
    ["Manager statement", "Bank"].concat((budget ? budget.ledger : []).map(function (e) { return e.source; })).forEach(function (s) {
      if (!s || seen[s]) return; seen[s] = 1;
      sel.appendChild(h("option", { value: s, text: 'Entries marked "' + s + '"' }));
    });
    sel.value = seen[keep] ? keep : "";
  }
  $("#sourceSel").addEventListener("change", run);
  $("#daysBox").addEventListener("input", run);

  // ---- Results ---------------------------------------------------------------
  function run() {
    var res = $("#results");
    if (!budget || !rows || !map) { res.hidden = true; return; }
    var conv = M.toLines(rows, map);
    var days = Math.max(0, Math.min(31, Number($("#daysBox").value) || 0));
    result = M.match(conv.lines, budget.ledger, { days: days, source: $("#sourceSel").value });
    res.hidden = false;
    $("#kMatched").textContent = String(result.matched.length);
    $("#kStmtOnly").textContent = String(result.statementOnly.length);
    $("#kLedgerOnly").textContent = String(result.ledgerOnly.length);
    $("#kNear").textContent = String(result.near.length);
    var a = $("#answer"); T.clear(a);
    if (!conv.lines.length) {
      a.className = "big-answer warn";
      a.textContent = "No statement lines could be read. Check the date and amount columns above.";
    } else if (!result.statementOnly.length && !result.ledgerOnly.length && !result.near.length) {
      a.className = "big-answer";
      a.appendChild(h("strong", { text: "Everything matches. " }));
      a.appendChild(document.createTextNode("All " + result.matched.length + " statement lines are in your ledger, from " + result.range.from + " to " + result.range.to + "."));
    } else {
      a.className = "big-answer warn";
      var n = result.statementOnly.length + result.ledgerOnly.length + result.near.length;
      a.appendChild(h("strong", { text: n + (n === 1 ? " line needs" : " lines need") + " a look. " }));
      a.appendChild(document.createTextNode(result.matched.length + " of " + conv.lines.length + " statement lines match your ledger, from " + result.range.from + " to " + result.range.to + "."));
    }
    $("#skipped").textContent = conv.skipped ? conv.skipped + " row(s) had no readable date or amount and were skipped (often headings, totals or balance lines)." : "";
    renderStmtOnly(); renderNear(); renderLedgerOnly(); renderMatched();
    $("#downloadBudget").disabled = added === 0;
    $("#addedNote").textContent = added ? added + " new " + (added === 1 ? "entry is" : "entries are") + " in your ledger but not in a file yet. Download the updated budget file to keep them." : "";
  }

  function catSelect(line) {
    var sel = h("select", { "aria-label": "Category" });
    var guess = M.guessCategory(line);
    // A whole loan payment gets no automatic category: interest and principal go on different lines.
    if (!guess) sel.appendChild(h("option", { value: "", text: "Pick one (loan payment: split it)" }));
    C.LEDGER_CATEGORIES.forEach(function (c) { sel.appendChild(h("option", { value: c, text: c })); });
    sel.value = picks[line.id] || guess;
    sel.addEventListener("change", function () { picks[line.id] = sel.value; });
    return sel;
  }
  function addLine(line, cat) {
    var src = $("#sourceSel").value || "Statement";
    var e = M.toEntry(line, cat, src);
    if (!e) return false;
    budget.ledger.push(e);
    added++;
    return true;
  }
  function renderStmtOnly() {
    var tb = T.clear($("#stmtOnlyRows"));
    $("#addAll").hidden = !result.statementOnly.length;
    if (!result.statementOnly.length) { tb.appendChild(h("tr", null, [h("td", { colspan: 5, class: "left muted", text: "None. Every statement line is in your ledger or listed as a close call." })])); return; }
    result.statementOnly.forEach(function (l) {
      var sel = catSelect(l);
      var btn = h("button", { type: "button", class: "icon", text: "Add to ledger", onclick: function () { if (addLine(l, sel.value)) run(); } });
      btn.disabled = !sel.value;
      sel.addEventListener("change", function () { btn.disabled = !sel.value; });
      tb.appendChild(h("tr", { class: "match-miss" }, [h("td", { text: l.date }), h("td", { class: "wrap", text: l.description }), h("td", { text: m2(l.amount) }),
        h("td", { class: "left" }, [sel]),
        h("td", null, [btn])]));
    });
  }
  $("#addAll").addEventListener("click", function () {
    var sels = Array.prototype.slice.call(document.querySelectorAll("#stmtOnlyRows select"));
    // Lines still waiting for a category (loan payments) stay in the list.
    result.statementOnly.forEach(function (l, i) { if (sels[i] && !sels[i].value) return; addLine(l, sels[i] ? sels[i].value : M.guessCategory(l)); });
    run();
  });
  function renderNear() {
    var tb = T.clear($("#nearRows"));
    $("#nearCard").hidden = !result.near.length;
    result.near.forEach(function (p) {
      tb.appendChild(h("tr", { class: "match-near" }, [h("td", { text: p.line.date }), h("td", { class: "wrap", text: p.line.description }), h("td", { text: m2(p.line.amount) }),
        h("td", { text: p.entry.date }), h("td", { class: "wrap", text: p.entry.category + (p.entry.description ? ": " + p.entry.description : "") }),
        h("td", { text: m2((C.num(p.entry.cashIn) || 0) - (C.num(p.entry.cashOut) || 0)) })]));
    });
  }
  function renderLedgerOnly() {
    var tb = T.clear($("#ledgerOnlyRows"));
    if (!result.ledgerOnly.length) { tb.appendChild(h("tr", null, [h("td", { colspan: 4, class: "left muted", text: "None in the statement's dates." })])); return; }
    result.ledgerOnly.forEach(function (x) {
      var e = x.entry;
      tb.appendChild(h("tr", { class: "match-miss" }, [h("td", { text: e.date }), h("td", { class: "wrap", text: e.category + (e.description ? ": " + e.description : "") }),
        h("td", { text: m2((C.num(e.cashIn) || 0) - (C.num(e.cashOut) || 0)) }), h("td", { class: "left", text: e.source || "" })]));
    });
  }
  function renderMatched() {
    var tb = T.clear($("#matchedRows"));
    result.matched.forEach(function (p) {
      tb.appendChild(h("tr", { class: "match-ok" }, [h("td", { text: p.line.date }), h("td", { class: "wrap", text: p.line.description }), h("td", { text: m2(p.line.amount) }),
        h("td", { class: "wrap", text: p.entry.date + " · " + p.entry.category + (p.daysApart ? " (" + p.daysApart + " day" + (p.daysApart === 1 ? "" : "s") + " apart)" : "") })]));
    });
  }

  $("#downloadBudget").addEventListener("click", function () {
    if (!budget) return;
    budget.taxTags = C.taxTags();
    F.save({ tool: C.TOOL, schemaVersion: C.SCHEMA_VERSION, data: budget, name: budget.property.name || "rental-budget" });
    added = 0;
    run();
    T.status($("#budgetStatus"), "Downloaded the updated budget file. Open it on the rental budget page or load it here next time.", "ok");
  });
  $("#exportCSV").addEventListener("click", function () {
    if (!result) return;
    var out = [["Result", "Statement date", "Statement description", "Statement amount", "Ledger date", "Ledger category", "Ledger description", "Ledger amount"]];
    function la(e) { return ((C.num(e.cashIn) || 0) - (C.num(e.cashOut) || 0)).toFixed(2); }
    result.matched.forEach(function (p) { out.push(["Matched", p.line.date, p.line.description, p.line.amount.toFixed(2), p.entry.date, p.entry.category, p.entry.description || "", la(p.entry)]); });
    result.near.forEach(function (p) { out.push(["Close call", p.line.date, p.line.description, p.line.amount.toFixed(2), p.entry.date, p.entry.category, p.entry.description || "", la(p.entry)]); });
    result.statementOnly.forEach(function (l) { out.push(["On statement, not in ledger", l.date, l.description, l.amount.toFixed(2), "", "", "", ""]); });
    result.ledgerOnly.forEach(function (x) { out.push(["In ledger, not on statement", "", "", "", x.entry.date, x.entry.category, x.entry.description || "", la(x.entry)]); });
    F.saveCSV(out, "statement-check.csv");
  });
})();
