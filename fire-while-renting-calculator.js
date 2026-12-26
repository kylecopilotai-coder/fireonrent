/* FIRE on Rent: FIRE while renting calculator page. All math runs in this
   browser tab. "Download my file" puts your numbers in a file on your device;
   nothing is sent anywhere and nothing is kept by the site. */
(function () {
  "use strict";
  var T = window.Toolkit, R = window.RenterCalc, F = window.FireFile;
  var $ = T.$, h = T.h, money = T.money;
  T.liveMoney = true;   // commas appear in money boxes as you type
  var FILE_OPTS = { tool: R.TOOL, toolLabel: "the FIRE while renting calculator", schemaVersion: R.SCHEMA_VERSION, migrations: R.MIGRATIONS };
  var x = R.sample(), dirty = false, isSample = true;
  T.guardUnsaved(function () { return dirty; });

  function edited() { dirty = true; isSample = false; status(); render(); }
  function status(msg, tone) {
    T.status($("#fileStatus"), msg || (dirty ? "You have changes that aren't in a file yet. Download your file if you want to keep them."
      : isSample ? "Showing a made-up example from the FIRE while renting guide. Replace the numbers with your own." : "Your file on your device has everything shown here."),
      tone || (dirty ? "warn" : ""));
  }

  function build() {
    var a = T.clear($("#youInputs")), b = T.clear($("#rentInputs")), c = T.clear($("#moveInputs")), d = T.clear($("#buyInputs"));
    a.appendChild(T.field(x, "age", "Your age", { kind: "number", min: 15, max: 100, step: 1, onChange: edited }));
    a.appendChild(T.field(x, "planAge", "Plan to age", { kind: "number", min: 50, max: 110, step: 1, hint: "how long your money has to last", onChange: edited }));
    a.appendChild(T.field(x, "portfolio", "Invested savings now", { onChange: edited }));
    a.appendChild(T.field(x, "savings", "What you save a year", { hint: "rises with inflation until you retire", onChange: edited }));
    a.appendChild(T.field(x, "returnPct", "Investment return % per year", { kind: "number", min: 0, max: 15, step: 0.1, hint: "before inflation; pick a cautious one", onChange: edited }));
    a.appendChild(T.field(x, "inflationPct", "Inflation % per year", { kind: "number", min: 0, max: 10, step: 0.1, onChange: edited }));
    a.appendChild(T.field(x, "swrPct", "Withdrawal rate %", { kind: "number", min: 1, max: 10, step: 0.1, hint: "4% means a FIRE number of 25 times spending", onChange: edited }));
    b.appendChild(T.field(x, "rentMonthly", "Monthly rent", { onChange: edited }));
    b.appendChild(T.field(x, "otherSpending", "Everything else you spend a year", { hint: "food, car, health, fun; not rent", onChange: edited }));
    b.appendChild(T.field(x, "excessPct", "Rent rises faster than inflation by, % a year", { kind: "number", min: 0, max: 10, step: 0.1, hint: "1 is a simple cushion; 0 means rent keeps pace", onChange: edited }));
    c.appendChild(T.field(x, "newRentMonthly", "Monthly rent at the new place", { hint: "what a similar place there rents for today", onChange: edited }));
    c.appendChild(T.field(x, "moveAge", "Age you'd move", { kind: "number", min: 15, max: 110, step: 1, hint: "blank = when you retire", onChange: edited }));
    d.appendChild(T.field(x, "homePrice", "Price of a similar home to buy", { onChange: edited }));
    d.appendChild(T.field(x, "ownerCosts", "Owner costs per year", { hint: "property tax, insurance and upkeep", onChange: edited }));
  }

  function ageText(s) { return s.fiAge == null ? "Not by " + x.planAge : s.fiAge === Number(x.age) ? "Now" : String(s.fiAge); }
  function yrs(k) { return k + (k === 1 ? " year" : " years"); }
  function pctPts(v) { return (Number(v) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%"; }

  var CELLS = ["#sAgeA", "#sAgeB", "#sAgeC", "#sSavA", "#sSavB", "#sSavC", "#sRentA", "#sRentB", "#sRentC", "#sSpendA", "#sSpendB", "#sSpendC", "#sFiA", "#sFiB", "#sFiC"];

  function hold(msg) {
    var a = $("#answer"); a.className = "big-answer warn"; a.textContent = msg;
    ["#kFi", "#kFlat", "#kRise"].concat(CELLS).forEach(function (s) { $(s).textContent = "–"; });
    $("#kFiNote").textContent = ""; $("#cushionNote").textContent = ""; $("#moveNote").textContent = "";
    T.clear($("#chart")); T.clear($("#rentRows"));
  }

  function chart(res) {
    var box = T.clear($("#chart"));
    var series = [{ rows: res.flat.rows, cls: "l-a" }, { rows: res.rising.rows, cls: "l-b" }];
    if (res.move) series.push({ rows: res.move.rows, cls: "l-c" });
    var all = []; series.forEach(function (s) { s.rows.forEach(function (r) { all.push(r.portfolioStart); }); });
    var top = Math.max.apply(null, all.concat([1])), step = Math.pow(10, Math.floor(Math.log10(top)));
    var max = [1, 2, 2.5, 5, 10].map(function (m) { return m * step; }).filter(function (v) { return v >= top; })[0], first = series[0].rows[0].age, last = series[0].rows[series[0].rows.length - 1].age;
    var W = 640, H = 240, L = 72, Rt = 12, Tp = 12, Bt = 28;
    var xs = function (a) { return L + (W - L - Rt) * ((a - first) / ((last - first) || 1)); };
    var ys = function (v) { return Tp + (H - Tp - Bt) * (1 - v / max); };
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Savings by age, in today's dollars, with rent keeping pace and with rent rising faster");
    function el(tag, at, text) { var e = document.createElementNS(ns, tag); Object.keys(at).forEach(function (k) { e.setAttribute(k, at[k]); }); if (text) e.textContent = text; svg.appendChild(e); return e; }
    [0, max / 2, max].forEach(function (v) {
      el("line", { x1: L, x2: W - Rt, y1: ys(v), y2: ys(v), class: "ax" });
      el("text", { x: L - 6, y: ys(v) + 4, "text-anchor": "end", class: "tick" }, money(v));
    });
    var span = last - first, every = span > 50 ? 10 : 5;
    for (var a = Math.ceil(first / every) * every; a <= last; a += every) el("text", { x: xs(a), y: H - 8, "text-anchor": "middle", class: "tick" }, String(a));
    series.forEach(function (s) {
      el("path", { d: s.rows.map(function (r, i) { return (i ? "L" : "M") + xs(r.age).toFixed(1) + " " + ys(r.portfolioStart).toFixed(1); }).join(" "), class: s.cls });
    });
    box.appendChild(svg);
  }

  function setScenario(suffix, s) {
    $("#sAge" + suffix).textContent = ageText(s);
    var ok = s.fiAge != null;
    $("#sSav" + suffix).textContent = ok ? money(s.savingsAtRetire) : "–";
    $("#sRent" + suffix).textContent = ok ? money(s.firstYearRent) : "–";
    $("#sSpend" + suffix).textContent = ok ? money(s.firstYearSpending) : "–";
    $("#sFi" + suffix).textContent = ok ? money(s.fiNumberAtRetire) : "–";
  }

  function render() {
    var res = R.analyze(x);
    var spend = (Number(x.rentMonthly) || 0) * 12 + (Number(x.otherSpending) || 0);
    $("#spendNow").textContent = money(spend);
    var rise = Number(x.excessPct) || 0, riseLbl = rise > 0 ? "Rent rises " + pctPts(rise) + " faster" : "Rent rises faster (0%)";
    $("#kRiseLabel").textContent = riseLbl; $("#thRise").textContent = rise > 0 ? "Rises " + pctPts(rise) + " faster" : "Rises faster (0%)"; $("#legB").textContent = riseLbl; $("#rtRise").textContent = riseLbl;
    var hasMove = !!res.move;
    ["#thMove", "#sAgeC", "#sSavC", "#sRentC", "#sSpendC", "#sFiC", "#legC"].forEach(function (s) { $(s).hidden = !hasMove; });
    renderBuy(res);
    if (res.problem) {
      hold({
        ages: "Enter your age and the age to plan to (later than your age) to see when you could retire.",
        rent: "Enter your monthly rent to see when you could retire.",
        moveAge: "The age you'd move should be between your age and the age you plan to. Leave it blank to move when you retire."
      }[res.problem]);
      return;
    }
    var a = T.clear($("#answer")); a.className = "big-answer";
    var f = res.flat, r = res.rising;
    if (f.fiAge == null) {
      a.className = "big-answer warn";
      a.appendChild(h("strong", { text: "Your savings wouldn't last to " + x.planAge + " even with rent keeping pace. " }));
      a.appendChild(document.createTextNode("Try saving more, a later plan, or lower spending, like a cheaper move."));
    } else if (rise <= 0) {
      a.appendChild(h("strong", { text: f.fiAge === Number(x.age) ? "You could retire now. " : "You could retire at " + f.fiAge + ". " }));
      a.appendChild(document.createTextNode("That's with rent keeping pace with inflation. Set rent to rise a little faster to see how much rent risk your plan carries."));
    } else if (r.fiAge == null) {
      a.className = "big-answer warn";
      a.appendChild(h("strong", { text: "Rent keeping pace: " + f.fiAge + ". Rent rising " + pctPts(rise) + " faster: not by " + x.planAge + ". " }));
      a.appendChild(document.createTextNode("At that pace rent outgrows your savings, so plan a cushion or a cheaper move."));
    } else if (res.yearsLater === 0) {
      a.appendChild(h("strong", { text: "You could retire at " + f.fiAge + " either way. " }));
      a.appendChild(document.createTextNode("Rent rising " + pctPts(rise) + " a year faster than inflation doesn't move your retirement age, so your plan carries little rent risk."));
    } else {
      a.appendChild(h("strong", { text: "Rent rising " + pctPts(rise) + " faster pushes retirement from " + f.fiAge + " to " + r.fiAge + ". " }));
      a.appendChild(document.createTextNode("The " + yrs(res.yearsLater) + " between them is how much rent risk your plan carries."));
    }
    $("#kFi").textContent = money(res.fiNumberNow);
    $("#kFiNote").textContent = money(res.spendNow) + " ÷ " + pctPts(res.swr * 100);
    $("#kFlat").textContent = ageText(f);
    $("#kRise").textContent = ageText(r);
    setScenario("A", f); setScenario("B", r);
    if (res.move) setScenario("C", res.move);

    var cn = $("#cushionNote");
    if (res.cushion && res.cushion.short > 0 && f.fiAge > Number(x.age)) {
      cn.textContent = "To retire at " + res.cushion.age + " anyway with rent rising faster, you'd need about " + money(res.cushion.short) +
        " more invested by then, in today's dollars. You'd have about " + money(res.cushion.have) + " at " + res.cushion.age +
        " on that path, and it would take about " + money(res.cushion.needed) + " to cover your spending, with the higher rent, to " + x.planAge + ".";
    } else cn.textContent = "";

    var mn = $("#moveNote");
    if (res.moveCut) {
      var mc = res.moveCut, when = mc.atRetire ? "when you retire" : "at " + mc.moveAge;
      var txt = mc.yearly > 0
        ? "Moving to " + money(Number(x.newRentMonthly)) + " a month cuts today's spending by " + money(mc.yearly) + " a year, which lowers the FIRE number by " + money(mc.fiNumber) + "."
        : "The new place costs " + money(-mc.yearly) + " a year more than your rent now.";
      if (res.move.fiAge != null) txt += " Moving " + when + ", you could retire at " + res.move.fiAge + (rise > 0 ? " with rent rising faster." : ".");
      txt += " Be honest about whether you'll really go.";
      mn.textContent = txt;
    } else mn.textContent = "";

    var tb = T.clear($("#rentRows"));
    res.rentTable.forEach(function (row) {
      tb.appendChild(h("tr", null, [h("td", { text: row.years === 0 ? "Today" : String(row.years) }), h("td", { text: String(row.age) }),
        h("td", { text: money(row.flat) }), h("td", { text: money(row.rising) }), h("td", { text: row.extra > 0.5 ? "+" + money(row.extra) : "$0" })]));
    });
    chart(res);
  }

  function renderBuy(res) {
    var b = R.rentOrBuy(x), ans = T.clear($("#buyAnswer")), box = $("#buyTableBox"), note = $("#buyNote");
    if (!b || !(Number(x.rentMonthly) > 0)) {
      ans.className = "big-answer"; box.hidden = true; note.textContent = "";
      ans.textContent = "Enter your rent above and the price of a similar home to buy to see the rent-to-price test.";
      return;
    }
    ans.className = "big-answer";
    ans.appendChild(document.createTextNode("Your rent-to-price ratio is "));
    ans.appendChild(h("strong", { text: T.pct(b.ratio, 1) }));
    ans.appendChild(document.createTextNode(" (a year's rent ÷ the price). " + {
      rent: "That's around 5% or lower, where renting tends to come out ahead.",
      buy: "That's around 10% or higher, where buying nearly always comes out ahead.",
      middle: "That's between the two marks, so it could go either way. The closer to 5%, the better renting holds up."
    }[b.zone]));
    box.hidden = !b.ownerCostsGiven;
    if (!b.ownerCostsGiven) { note.textContent = "Add the owner costs to compare what each would need to retire."; return; }
    var w = Number(x.swrPct) > 0 ? Number(x.swrPct) / 100 : 0.04;
    $("#bInvLabel").textContent = "Invested savings needed (" + (Math.round(10 / w) / 10) + "×)";
    $("#bHouseA").textContent = money(b.renter.housing) + " rent"; $("#bHouseB").textContent = money(b.owner.housing);
    $("#bOtherA").textContent = money(b.renter.other); $("#bOtherB").textContent = money(b.owner.other);
    $("#bSpendA").textContent = money(b.renter.spending); $("#bSpendB").textContent = money(b.owner.spending);
    $("#bInvA").textContent = money(b.renter.invested); $("#bInvB").textContent = money(b.owner.invested);
    $("#bEqA").textContent = money(0); $("#bEqB").textContent = money(b.owner.equity);
    $("#bTotA").textContent = money(b.renter.total); $("#bTotB").textContent = money(b.owner.total);
    var inv = b.moreInvested, tot = b.lessTotal, lead;
    if (inv > 0 && tot > 0) lead = "Renting needs " + money(inv) + " more invested, but " + money(tot) + " less in total, because a house doesn't pay for groceries. ";
    else if (inv > 0) lead = "Renting needs " + money(inv) + " more invested and " + money(-tot) + " more in total, counting the home's value. ";
    else lead = "Renting needs " + money(-inv) + " less invested and " + money(tot) + " less in total. ";
    note.textContent = lead +
      "Which reaches FIRE first depends on what each does with the money along the way: a renter who invests what a buyer would put into a down payment, closing costs and repairs can come out ahead.";
  }

  $("#downloadFile").addEventListener("click", function () {
    F.save({ tool: R.TOOL, schemaVersion: R.SCHEMA_VERSION, data: x, name: "fire-while-renting" });
    dirty = false; isSample = false; status("Downloaded your file. Load it next time to pick up where you left off.", "ok");
  });
  $("#loadFile").addEventListener("click", function () { $("#filePicker").value = ""; $("#filePicker").click(); });
  $("#filePicker").addEventListener("change", function () {
    var file = this.files && this.files[0]; if (!file) return;
    F.open(file, FILE_OPTS).then(function (res) {
      x = R.normalize(res.data); dirty = false; isSample = false; build(); render(); status("Loaded " + file.name + " from your device.", "ok");
    }).catch(function (e) { status(e.message, "err"); });
  });
  $("#loadSample").addEventListener("click", function () { x = R.sample(); dirty = false; isSample = true; build(); render(); status(); });
  $("#startBlank").addEventListener("click", function () { x = R.blank(); dirty = false; isSample = false; build(); render(); status("Started blank. Enter your age, savings and rent to see when you could retire."); });
  build(); render(); status();
})();
