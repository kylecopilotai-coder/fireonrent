/* FIRE on Rent: rent haircut calculator page. All math runs here in the
   browser. Nothing is sent anywhere and nothing is kept. */
(function () {
  "use strict";
  var T = window.Toolkit, H = window.HaircutCalc;
  var $ = T.$, h = T.h, money = T.money;
  var x = H.sample();

  function build() {
    var a = T.clear($("#rentInputs")), b = T.clear($("#costInputs")), c = T.clear($("#fixedInputs"));
    a.appendChild(T.field(x, "rent", "Monthly rent, all units", { onChange: render }));
    a.appendChild(T.field(x, "monthsEmpty", "Months empty per year", { kind: "number", min: 0, max: 12, step: 0.1, hint: "0.5 = one month every two years", onChange: render }));
    a.appendChild(T.field(x, "mortgage", "Mortgage payment per month", { hint: "principal and interest, without escrow; 0 if none", onChange: render }));
    a.appendChild(T.field(x, "swr", "Withdrawal rate %", { kind: "number", min: 1, max: 10, step: 0.1, hint: "to turn yearly income into portfolio dollars", onChange: render }));
    b.appendChild(T.field(x, "mgmtPct", "Management %", { kind: "number", min: 0, max: 30, step: 0.5, hint: "of rent collected; 0 if you self-manage", onChange: render }));
    b.appendChild(T.field(x, "leasingMonths", "Leasing fee per new tenant", { kind: "number", min: 0, max: 3, step: 0.25, hint: "in months of rent", onChange: render }));
    b.appendChild(T.field(x, "stayYears", "Average tenant stay, years", { kind: "number", min: 0.5, max: 20, step: 0.5, onChange: render }));
    b.appendChild(T.field(x, "repairsPct", "Routine repairs %", { kind: "number", min: 0, max: 30, step: 0.5, hint: "of gross rent; older buildings often run well above 5%", onChange: render }));
    c.appendChild(T.field(x, "propertyTax", "Property tax per year", { onChange: render }));
    c.appendChild(T.field(x, "insurance", "Insurance per year", { onChange: render }));
    c.appendChild(T.field(x, "utilities", "Utilities you pay per year", { onChange: render }));
    c.appendChild(T.field(x, "other", "Other yearly costs", { hint: "lawn and snow, HOA, licenses, bank fees", onChange: render }));
    buildReplacements();
  }

  function buildReplacements() {
    var box = T.clear($("#replRows"));
    x.replacements.forEach(function (r, i) {
      var name = h("input", { type: "text", maxlength: 60, value: r.name || "", "aria-label": "Item" });
      name.addEventListener("input", function () { r.name = name.value; });
      box.appendChild(h("div", { class: "row-item" }, [
        h("label", null, ["Item", name]),
        T.field(r, "cost", "Cost to replace", { onChange: render }),
        T.field(r, "life", "Lasts, years", { kind: "number", min: 1, max: 60, step: 1, onChange: render }),
        h("button", { type: "button", class: "icon danger", "aria-label": "Remove " + (r.name || "item"), text: "Remove",
          onclick: function () { x.replacements.splice(i, 1); buildReplacements(); render(); } })
      ]));
    });
  }

  function render() {
    var r = H.haircut(x);
    var list = T.clear($("#waterfall"));
    function line(label, amt, share, cls) {
      var bar = h("div", { class: "bar" }, [h("i")]);
      bar.firstChild.style.width = Math.max(0, Math.min(100, (share || 0) * 100)) + "%";
      list.appendChild(h("div", { class: "bar-line " + (cls || "") }, [
        h("span", { text: label }), h("span", { text: money(amt) + (share != null ? " · " + T.pct(share) : "") }), cls === "total" ? null : bar]));
    }
    line("Gross rent per year", r.gross, r.gross > 0 ? 1 : 0, "");
    r.lines.forEach(function (l) { if (l.amount) line(l.label, -l.amount, l.share, "cost"); });
    line("What the property leaves you, before any mortgage", r.net, r.gross > 0 ? r.net / r.gross : null, "total");

    var ans = $("#answer");
    T.clear(ans);
    ans.className = "big-answer" + (r.net < 0 ? " warn" : "");
    if (r.gross <= 0) { ans.appendChild(h("span", { text: "Enter the monthly rent to see your haircut." })); }
    else {
      ans.appendChild(h("span", { text: "Costs take " }));
      ans.appendChild(h("strong", { text: T.pct(r.haircut, 0) }));
      ans.appendChild(h("span", { text: " of the rent. For every $100 of rent, you keep about " }));
      ans.appendChild(h("strong", { text: money(r.keepPer100) }));
      ans.appendChild(h("span", { text: " before any mortgage." }));
    }
    $("#netYear").textContent = money(r.net);
    $("#netMonth").textContent = money(r.net / 12);
    $("#afterDebt").textContent = r.debt ? money(r.afterDebt / 12) : "no mortgage";
    $("#afterDebt").classList.toggle("neg", r.debt > 0 && r.afterDebt < 0);
    $("#eqGross").textContent = money(r.grossEquivalent);
    $("#eqNet").textContent = money(r.netEquivalent);
    $("#eqAfter").textContent = r.debt ? money(r.afterDebtEquivalent) : money(r.netEquivalent);
    $("#eqNote").textContent = "At a " + (Number(x.swr) || 4) + "% withdrawal rate, every $100 a month of property costs is about " +
      money(r.per100Costs) + " of portfolio. The mortgage line is a while-it-lasts number: the payment ends when the loan is paid off.";
  }

  $("#addRepl").addEventListener("click", function () { x.replacements.push({ name: "", cost: "", life: "" }); buildReplacements(); render(); });
  $("#resetSample").addEventListener("click", function () { x = H.sample(); build(); render(); });
  $("#clearAll").addEventListener("click", function () {
    x = { rent: "", monthsEmpty: 0.5, mgmtPct: 0, leasingMonths: 0.5, stayYears: 2, repairsPct: 5, replacements: [{ name: "Roof", cost: "", life: 25 }],
      propertyTax: "", insurance: "", utilities: "", other: "", mortgage: "", swr: 4 };
    build(); render();
  });
  build(); render();
})();
