/* FIRE on Rent: pay off the mortgage or invest page. All math runs in this
   browser tab. "Download my file" puts your numbers in a file on your device;
   nothing is sent anywhere and nothing is kept by the site. */
(function () {
  "use strict";
  var T = window.Toolkit, M = window.MortgageCalc, F = window.FireFile;
  var $ = T.$, h = T.h, money = T.money;
  var FILE_OPTS = { tool: M.TOOL, toolLabel: "the pay off or invest tool", schemaVersion: M.SCHEMA_VERSION, migrations: M.MIGRATIONS };
  var x = M.sample(), dirty = false, isSample = true;
  T.guardUnsaved(function () { return dirty; });

  function edited() { dirty = true; isSample = false; status(); render(); }
  function status(msg, tone) {
    T.status($("#fileStatus"), msg || (dirty ? "You have changes that aren't in a file yet. Download your file if you want to keep them."
      : isSample ? "Showing the made-up example from the article. Replace the numbers with your own." : "Your file on your device has everything shown here."),
      tone || (dirty ? "warn" : ""));
  }

  function build() {
    var a = T.clear($("#loanInputs")), b = T.clear($("#moneyInputs")), c = T.clear($("#assumeInputs"));
    var nm = h("input", { type: "text", maxlength: 80, value: x.name || "", "aria-label": "Nickname" });
    nm.addEventListener("input", function () { x.name = nm.value; dirty = true; isSample = false; status(); });
    a.appendChild(h("label", null, ["Nickname ", h("small", { text: "for your own reference" }), nm]));
    a.appendChild(T.field(x, "balance", "Loan balance", { onChange: edited }));
    a.appendChild(T.field(x, "ratePct", "Interest rate %", { kind: "number", min: 0, max: 20, step: 0.01, onChange: edited }));
    a.appendChild(T.field(x, "yearsLeft", "Years left on the loan", { kind: "number", min: 0.5, max: 40, step: 0.5, onChange: edited }));
    var mode = h("select", { "aria-label": "How the money comes" }, [h("option", { value: "lump", text: "A lump sum now" }), h("option", { value: "monthly", text: "Extra each month" })]);
    mode.value = x.mode;
    mode.addEventListener("change", function () { x.mode = mode.value; edited(); });
    b.appendChild(h("label", null, ["The money you have", mode]));
    b.appendChild(T.field(x, "amount", "Amount", { hint: "the lump sum, or the extra per month", onChange: edited }));
    b.appendChild(T.field(x, "horizonYears", "Compare after how many years", { kind: "number", min: 1, max: 40, step: 1, hint: "blank = when the loan would end", onChange: edited }));
    c.appendChild(T.field(x, "returnPct", "Investment return % per year", { kind: "number", min: 0, max: 20, step: 0.1, hint: "before taxes, compounded monthly", onChange: edited }));
    c.appendChild(T.field(x, "taxPct", "Your tax rate on rental income %", { kind: "number", min: 0, max: 60, step: 1, hint: "rental mortgage interest is usually deductible; 0 to ignore", onChange: edited }));
    c.appendChild(T.field(x, "growthTaxPct", "Tax on investment growth %", { kind: "number", min: 0, max: 60, step: 1, hint: "rough drag on returns; 0 to ignore", onChange: edited }));
  }

  function yearsLabel(months) {
    if (months == null) return "not within the comparison";
    if (months === 0) return "right away";
    var y = Math.floor(months / 12), m = months % 12;
    return (y ? y + " yr" : "") + (y && m ? " " : "") + (m ? m + " mo" : "");
  }

  function chart(c) {
    var box = T.clear($("#chart"));
    var A = c.prepay.years, B = c.invest.years;
    if (!A.length) return;
    var W = 640, H = 240, L = 64, R = 12, Tp = 12, Bt = 28;
    var all = A.concat(B).map(function (p) { return p.netWorth; });
    var min = Math.min(0, Math.min.apply(null, all)), max = Math.max.apply(null, all) || 1;
    var xs = function (i) { return L + (W - L - R) * (A.length === 1 ? 1 : i / (A.length - 1)); };
    var ys = function (v) { return Tp + (H - Tp - Bt) * (1 - (v - min) / (max - min || 1)); };
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Net worth from this money on each path, by year");
    function el(tag, at, text) { var e = document.createElementNS(ns, tag); Object.keys(at).forEach(function (k) { e.setAttribute(k, at[k]); }); if (text) e.textContent = text; svg.appendChild(e); return e; }
    [0, .5, 1].forEach(function (f) {
      var v = min + (max - min) * f, y = ys(v);
      el("line", { x1: L, x2: W - R, y1: y, y2: y, class: "ax" });
      el("text", { x: L - 6, y: y + 4, "text-anchor": "end", class: "tick" }, money(v));
    });
    A.forEach(function (p, i) { if (A.length <= 12 || i % Math.ceil(A.length / 10) === 0 || i === A.length - 1) el("text", { x: xs(i), y: H - 8, "text-anchor": "middle", class: "tick" }, "Yr " + p.year); });
    function pathOf(arr) { return arr.map(function (p, i) { return (i ? "L" : "M") + xs(i).toFixed(1) + " " + ys(p.netWorth).toFixed(1); }).join(" "); }
    el("path", { d: pathOf(A), class: "l-a" });
    el("path", { d: pathOf(B), class: "l-b" });
    box.appendChild(svg);
  }

  function render() {
    var c = M.compare(x);
    $("#payment").textContent = c.prepay.payment ? money(c.prepay.payment, { cents: true }) + " a month" : "–";
    var a = T.clear($("#answer"));
    var yrs = Math.round(c.prepay.months / 12 * 10) / 10;
    if (!c.prepay.payment || !(Number(x.amount) > 0)) {
      a.className = "big-answer warn";
      a.textContent = "Enter the loan and the money you have to compare the two paths.";
    } else {
      var diff = c.difference, close = Math.abs(diff) < Math.max(500, Math.abs(c.invest.netWorth) * 0.01);
      a.className = "big-answer";
      if (close) { a.appendChild(h("strong", { text: "About even. " })); a.appendChild(document.createTextNode("After " + yrs + " years, both paths leave you within " + money(Math.abs(diff)) + " of each other.")); }
      else {
        a.appendChild(h("strong", { text: (diff > 0 ? "Investing" : "Paying down the loan") + " comes out " + money(Math.abs(diff)) + " ahead " }));
        a.appendChild(document.createTextNode("after " + yrs + " years, at a steady " + (Number(x.returnPct) || 0) + "% return."));
      }
    }
    $("#beReturn").textContent = c.breakEvenReturn == null ? "–" : c.breakEvenReturn.toFixed(2) + "%";
    $("#aNet").textContent = money(c.prepay.netWorth); $("#bNet").textContent = money(c.invest.netWorth);
    $("#aPayoff").textContent = yearsLabel(c.prepay.payoffMonth); $("#bPayoff").textContent = yearsLabel(c.invest.payoffMonth);
    $("#aInterest").textContent = money(c.prepay.interestPaid); $("#bInterest").textContent = money(c.invest.interestPaid);
    $("#aInv").textContent = money(c.prepay.invested); $("#bInv").textContent = money(c.invest.invested);
    $("#aBal").textContent = money(c.prepay.balance); $("#bBal").textContent = money(c.invest.balance);
    $("#rates").textContent = "After taxes, the loan costs about " + c.afterTaxLoanRate.toFixed(2) + "% a year and your investments earn about " +
      c.afterTaxReturn.toFixed(2) + "%. The path with the higher number usually wins, but real returns don't arrive in a steady line.";
    var tb = T.clear($("#yearRows"));
    c.prepay.years.forEach(function (p, i) {
      var q = c.invest.years[i];
      tb.appendChild(h("tr", null, [h("td", { text: "Year " + p.year }), h("td", { text: money(p.balance) }), h("td", { text: money(p.invested) }), h("td", { text: money(p.netWorth) }),
        h("td", { text: money(q.balance) }), h("td", { text: money(q.invested) }), h("td", { text: money(q.netWorth) })]));
    });
    chart(c);
  }

  $("#downloadFile").addEventListener("click", function () {
    F.save({ tool: M.TOOL, schemaVersion: M.SCHEMA_VERSION, data: x, name: x.name || "pay-off-or-invest" });
    dirty = false; isSample = false; status("Downloaded your file. Load it next time to pick up where you left off.", "ok");
  });
  $("#loadFile").addEventListener("click", function () { $("#filePicker").value = ""; $("#filePicker").click(); });
  $("#filePicker").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    F.open(f, FILE_OPTS).then(function (res) {
      x = M.normalize(res.data); dirty = false; isSample = false; build(); render(); status("Loaded " + f.name + " from your device.", "ok");
    }).catch(function (e) { status(e.message, "err"); });
  });
  $("#loadSample").addEventListener("click", function () { x = M.sample(); dirty = false; isSample = true; build(); render(); status(); });
  $("#startBlank").addEventListener("click", function () { x = M.blank(); dirty = false; isSample = false; build(); render(); status("Started blank. Enter your loan to compare."); });
  build(); render(); status();
})();
