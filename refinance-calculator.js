/* FIRE on Rent: refinance break-even page. All math runs in this browser tab.
   "Download my file" puts your numbers in a file on your device; nothing is sent
   anywhere and nothing is kept by the site. "Use my calculator plan" only reads
   the plan the FIRE on Rent calculator keeps in this browser. */
(function () {
  "use strict";
  var T = window.Toolkit, R = window.RefiCalc, F = window.FireFile, C = window.FireCalc;
  var $ = T.$, h = T.h, money = T.money;
  var PLAN_KEY = "beyond4.v1";   // where the FIRE on Rent calculator keeps its plan in this browser
  var FILE_OPTS = { tool: R.TOOL, toolLabel: "the refinance calculator", schemaVersion: R.SCHEMA_VERSION, migrations: R.MIGRATIONS };
  var x = R.sample(), dirty = false, isSample = true, plan = null;
  T.guardUnsaved(function () { return dirty; });

  function edited() { dirty = true; isSample = false; status(); render(); }
  function status(msg, tone) {
    T.status($("#fileStatus"), msg || (dirty ? "You have changes that aren't in a file yet. Download your file if you want to keep them."
      : isSample ? "Showing a made-up example. Replace the numbers with your own." : "Your file on your device has everything shown here."),
      tone || (dirty ? "warn" : ""));
  }

  function build() {
    var a = T.clear($("#currentInputs")), b = T.clear($("#newInputs")), c = T.clear($("#assumeInputs")), d = T.clear($("#retireInputs"));
    var nm = h("input", { type: "text", maxlength: 80, value: x.name || "", "aria-label": "Nickname" });
    nm.addEventListener("input", function () { x.name = nm.value; dirty = true; isSample = false; status(); });
    a.appendChild(h("label", null, ["Nickname ", h("small", { text: "for your own reference" }), nm]));
    a.appendChild(T.field(x, "balance", "Loan balance", { onChange: edited }));
    a.appendChild(T.field(x, "ratePct", "Interest rate %", { kind: "number", min: 0, max: 20, step: 0.01, onChange: edited }));
    a.appendChild(T.field(x, "yearsLeft", "Years left on the loan", { kind: "number", min: 0, max: 40, step: 0.5, onChange: edited }));
    a.appendChild(T.field(x, "payment", "Monthly payment (principal + interest)", { hint: "blank = figured from the years left", onChange: edited }));
    b.appendChild(T.field(x, "newRatePct", "New interest rate %", { kind: "number", min: 0, max: 20, step: 0.01, onChange: edited }));
    b.appendChild(T.field(x, "newTermYears", "New loan term in years", { kind: "number", min: 1, max: 40, step: 1, onChange: edited }));
    b.appendChild(T.field(x, "costs", "Closing costs", { hint: "fees and points, from your loan estimate", onChange: edited }));
    var mode = h("select", { "aria-label": "How you pay the closing costs" }, [h("option", { value: "cash", text: "Paid in cash at closing" }), h("option", { value: "roll", text: "Added to the new loan" })]);
    mode.value = x.costsMode;
    mode.addEventListener("change", function () { x.costsMode = mode.value; edited(); });
    b.appendChild(h("label", null, ["How you pay them", mode]));
    b.appendChild(T.field(x, "cashOut", "Cash out", { hint: "extra you borrow and take as cash; 0 for none", onChange: edited }));
    c.appendChild(T.field(x, "returnPct", "Investment return % per year", { kind: "number", min: 0, max: 20, step: 0.1, hint: "what the money saved, or taken out, earns", onChange: edited }));
    c.appendChild(T.field(x, "taxPct", "Your tax rate on rental income %", { kind: "number", min: 0, max: 60, step: 1, hint: "rental mortgage interest is deductible; 0 to ignore", onChange: edited }));
    c.appendChild(T.field(x, "keepYears", "How long you'll keep the loan, in years", { kind: "number", min: 0, max: 40, step: 0.5, hint: "blank = until both loans are paid off", onChange: edited }));
    d.appendChild(T.field(x, "retireYears", "Years until you plan to retire", { kind: "number", min: 0, max: 50, step: 0.5, onChange: edited }));
    d.appendChild(T.field(x, "yearlySavings", "What you save a year now", { hint: "optional, to put the difference in months of saving", onChange: edited }));
  }

  function span(months) {
    if (months == null) return "–";
    if (months === 0) return "right away";
    var y = Math.floor(months / 12), m = months % 12;
    return (y ? y + " yr" : "") + (y && m ? " " : "") + (m ? m + " mo" : "");
  }
  function monthLabel(m) { return m === 0 ? "day one" : "month " + m + " (" + span(m) + ")"; }
  function cents(v) { return money(v, { cents: true }); }

  function chart(c) {
    var box = T.clear($("#chart"));
    var pts = [{ month: 0, diff: c.startDiff }].concat(c.months);
    if (pts.length < 2) return;
    var W = 640, H = 240, L = 72, Rt = 12, Tp = 12, Bt = 28;
    var vals = pts.map(function (p) { return p.diff; });
    var min = Math.min(0, Math.min.apply(null, vals)), max = Math.max(0, Math.max.apply(null, vals));
    if (max === min) max = min + 1;
    var last = pts[pts.length - 1].month;
    var xs = function (m) { return L + (W - L - Rt) * (m / (last || 1)); };
    var ys = function (v) { return Tp + (H - Tp - Bt) * (1 - (v - min) / (max - min)); };
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "How far the refinance is ahead or behind keeping the loan, month by month");
    function el(tag, at, text) { var e = document.createElementNS(ns, tag); Object.keys(at).forEach(function (k) { e.setAttribute(k, at[k]); }); if (text) e.textContent = text; svg.appendChild(e); return e; }
    [min, 0, max].filter(function (v, i, arr) { return arr.indexOf(v) === i; }).forEach(function (v) {
      var y = ys(v);
      el("line", { x1: L, x2: W - Rt, y1: y, y2: y, class: "ax" });
      el("text", { x: L - 6, y: y + 4, "text-anchor": "end", class: "tick" }, money(v));
    });
    var yrs = Math.ceil(last / 12), every = Math.max(1, Math.ceil(yrs / 10));
    for (var yr = 0; yr <= yrs; yr += every) el("text", { x: xs(Math.min(last, yr * 12)), y: H - 8, "text-anchor": "middle", class: "tick" }, "Yr " + yr);
    el("path", { d: pts.map(function (p, i) { return (i ? "L" : "M") + xs(p.month).toFixed(1) + " " + ys(p.diff).toFixed(1); }).join(" "), class: "l-a" });
    if (c.breakEvenMonth) el("line", { x1: xs(c.breakEvenMonth), x2: xs(c.breakEvenMonth), y1: Tp, y2: H - Bt, class: "l-b" });
    box.appendChild(svg);
  }

  function hold(msg) {
    var a = $("#answer"); a.className = "big-answer warn"; a.textContent = msg;
    ["#kChange", "#kBreakEven", "#kSimple", "#tPayA", "#tPayB", "#tOffA", "#tOffB", "#tIntA", "#tIntB", "#tIntHA", "#tIntHB", "#tBalA", "#tBalB",
      "#tInvA", "#tInvB", "#tNetA", "#tNetB", "#rPayA", "#rPayB", "#rBalA", "#rBalB", "#rPvA", "#rPvB", "#rInvA", "#rInvB", "#rNetA", "#rNetB"]
      .forEach(function (s) { $(s).textContent = "–"; });
    $("#beNote").textContent = ""; T.clear($("#chart")); T.clear($("#yearRows"));
    var ra = $("#retireAnswer"); ra.className = "big-answer warn"; ra.textContent = "The retirement check waits until the loans above add up.";
    $("#planTableBox").hidden = true; $("#planNote").textContent = "";
  }

  function render() {
    var c = R.compare(x);
    $("#payNow").textContent = c.current && c.current.payment ? cents(c.current.payment) + " a month" : "–";
    $("#newBal").textContent = c.next && c.next.balance ? money(c.next.balance) : "–";
    $("#payNew").textContent = c.next && c.next.payment ? cents(c.next.payment) + " a month" : "–";
    if (c.problem) {
      var p = c.current || {};
      hold({
        noLoan: "Enter the balance of the loan you have now to compare.",
        missing: "Enter the years left on the loan, or its monthly payment, to compare.",
        interest: "The payment you typed (" + cents(p.payment) + ") doesn't cover the interest (" + cents(p.interest) + " a month), so the loan would never be paid off. Check the payment, balance and rate.",
        "short": "The payment you typed (" + cents(p.payment) + ") won't pay the loan off in the years left. It would take about " + cents(p.needed) + ". Fix the payment or the years left, or clear the years left to let the payment set the payoff date.",
        newMissing: "Enter the new interest rate and term to compare."
      }[c.problem] || "Check the loan numbers.");
      return;
    }
    var a = T.clear($("#answer")); a.className = "big-answer";
    var keepTxt = c.horizonIsFull ? "by the time both loans are paid off" : "after the " + span(c.horizonMonths) + " you plan to keep it";
    if (c.breakEvenMonth == null) {
      a.className = "big-answer warn";
      a.appendChild(h("strong", { text: "The refinance doesn't pay for itself. " }));
      a.appendChild(document.createTextNode("Keeping the loan comes out " + money(-c.endDiff) + " ahead " + keepTxt + "."));
    } else if (c.behindAgainMonth != null) {
      a.className = "big-answer warn";
      a.appendChild(h("strong", { text: "Ahead for a while, then behind. " }));
      a.appendChild(document.createTextNode("The refinance is ahead from " + monthLabel(c.breakEvenMonth) + " but falls behind again in " + monthLabel(c.behindAgainMonth) +
        ", and ends " + money(Math.abs(c.endDiff)) + (c.endDiff >= 0 ? " ahead " : " behind ") + keepTxt + "."));
    } else {
      a.appendChild(h("strong", { text: "The refinance pays off " + (c.breakEvenMonth === 0 ? "from day one. " : "in " + monthLabel(c.breakEvenMonth) + ". ") }));
      a.appendChild(document.createTextNode("It ends " + money(c.endDiff) + " ahead " + keepTxt + "."));
    }
    var chg = c.monthlyChange;
    $("#kChange").textContent = Math.abs(chg) < 0.005 ? "$0.00" : (chg > 0 ? "−" : "+") + cents(Math.abs(chg));
    $("#kBreakEven").textContent = c.breakEvenMonth == null ? "Never" : c.breakEvenMonth === 0 ? "Day one" : span(c.breakEvenMonth);
    $("#kSimple").textContent = c.simplePayback == null ? "Never" : span(c.simplePayback);
    var costs = c.next.cashCosts + c.next.rolledCosts, notes = [];
    if (chg > 0) notes.push("The payment drops " + cents(chg) + " a month" + (costs > 0 ? ", so the savings cover the " + money(costs) + " in closing costs in " + span(c.simplePayback) + "." : "."));
    else if (chg < 0) notes.push("The payment goes up " + cents(-chg) + " a month, so the savings never cover the closing costs on their own.");
    notes.push("The truly-ahead month also counts the balance you'd owe and what the money would have earned, which is why it can come later than the simple payback.");
    if (c.extraMonths > 0) notes.push("The new loan runs " + span(c.extraMonths) + " longer than the one you have.");
    else if (c.extraMonths < 0) notes.push("The new loan is paid off " + span(-c.extraMonths) + " sooner than the one you have.");
    if (c.next.rolledCosts > 0) notes.push("Adding the closing costs to the loan means paying interest on them too.");
    $("#beNote").textContent = notes.join(" ");

    $("#tPayA").textContent = cents(c.current.payment); $("#tPayB").textContent = cents(c.next.payment);
    $("#tOffA").textContent = span(c.payoffMonthsA); $("#tOffB").textContent = span(c.payoffMonthsB);
    $("#tIntA").textContent = money(c.interestFullA); $("#tIntB").textContent = money(c.interestFullB);
    $("#tIntHLabel").textContent = c.horizonIsFull ? "Interest until both are paid off" : "Interest in the " + span(c.horizonMonths) + " you keep it";
    $("#tIntHA").textContent = money(c.interestHorizonA); $("#tIntHB").textContent = money(c.interestHorizonB);
    $("#tBalLabel").textContent = c.horizonIsFull ? "Still owed at the end" : "Still owed after " + span(c.horizonMonths);
    $("#tBalA").textContent = money(c.end.balA); $("#tBalB").textContent = money(c.end.balB);
    $("#tInvA").textContent = money(c.end.invA); $("#tInvB").textContent = money(c.end.invB);
    $("#tNetA").textContent = money(c.end.nwA); $("#tNetB").textContent = money(c.end.nwB);

    var tb = T.clear($("#yearRows"));
    c.years.forEach(function (e) {
      tb.appendChild(h("tr", null, [h("td", { text: e.month % 12 ? span(e.month) : "Year " + e.month / 12 }),
        h("td", { text: money(e.balA) }), h("td", { text: money(e.invA) }), h("td", { text: money(e.nwA) }),
        h("td", { text: money(e.balB) }), h("td", { text: money(e.invB) }), h("td", { text: money(e.nwB) }),
        h("td", { text: money(e.diff, { signed: true }) })]));
    });
    chart(c);
    renderRetire(c);
    renderPlan();
  }

  function renderRetire(c) {
    var ra = T.clear($("#retireAnswer")), r = c.retire;
    var cells = ["#rPayA", "#rPayB", "#rBalA", "#rBalB", "#rPvA", "#rPvB", "#rInvA", "#rInvB", "#rNetA", "#rNetB"];
    if (!r) {
      ra.className = "big-answer warn"; ra.textContent = "Enter the years until you plan to retire to see where each loan leaves you that day.";
      cells.forEach(function (s) { $(s).textContent = "–"; });
      return;
    }
    ra.className = "big-answer";
    var when = r.month === 0 ? "if you retired today" : "when you retire in " + span(r.month);
    if (Math.abs(r.diff) < 500) {
      ra.appendChild(h("strong", { text: "About even for retirement. " }));
      ra.appendChild(document.createTextNode("The two loans leave you within " + money(Math.abs(r.diff)) + " of each other " + when + "."));
    } else {
      ra.appendChild(h("strong", { text: "The refinance leaves you " + money(Math.abs(r.diff)) + (r.diff > 0 ? " better off " : " worse off ") }));
      ra.appendChild(document.createTextNode(when + ", counting the payments each loan still needs."));
      if (r.savingsMonths != null) ra.appendChild(document.createTextNode(" That's about " + Math.round(Math.abs(r.savingsMonths)) +
        " months of what you save now, so it could move your retirement " + (r.diff > 0 ? "earlier" : "later") + " by roughly that much."));
    }
    $("#rPayA").textContent = r.paymentA ? cents(r.paymentA) : "paid off"; $("#rPayB").textContent = r.paymentB ? cents(r.paymentB) : "paid off";
    $("#rBalA").textContent = money(r.balA); $("#rBalB").textContent = money(r.balB);
    $("#rPvA").textContent = money(r.pvA); $("#rPvB").textContent = money(r.pvB);
    $("#rInvA").textContent = money(r.invA); $("#rInvB").textContent = money(r.invB);
    $("#rNetA").textContent = money(r.netA); $("#rNetB").textContent = money(r.netB);
  }

  // ---- The calculator plan in this browser (read only) ----------------------
  function readPlan() {
    var raw = null;
    try { raw = window.localStorage.getItem(PLAN_KEY); } catch (e) { return { error: "This browser won't let the page read saved plans." }; }
    if (!raw) return { error: "There's no calculator plan saved in this browser. Set one up in the FIRE on Rent calculator first, on this device and browser." };
    var p; try { p = JSON.parse(raw); } catch (e) { return { error: "The calculator plan in this browser couldn't be read." }; }
    if (!p || typeof p !== "object" || !Array.isArray(p.properties) || !p.properties.length) return { error: "Your calculator plan has no properties yet." };
    return { plan: p };
  }
  function propLabel(p, i) { return (p.name || "Property " + (i + 1)) + (Number(p.loanBalance) > 0 ? " (" + money(Number(p.loanBalance)) + " loan)" : " (no loan)"); }

  function renderPlan() {
    var box = $("#planTableBox"), note = $("#planNote");
    if (!plan) { box.hidden = true; note.textContent = ""; return; }
    var i = Number($("#propPick").value), prop = plan.properties[i];
    var sc = R.planScenarios(plan, i, x);
    if (!sc) { box.hidden = true; note.textContent = ""; return; }
    var ka = C.analyze(sc.keep), kb = C.analyze(sc.refi);
    if (ka.invalid || kb.invalid) { box.hidden = true; note.textContent = "Your calculator plan needs your age and the age to plan to before it can give a retirement age."; return; }
    var probs = (ka.loanProblems || []).concat(kb.loanProblems || []).filter(function (q) { return q.index !== i; });
    if (probs.length) { box.hidden = true; note.textContent = "Another loan in your calculator plan (" + probs[0].name + ") doesn't add up, so the calculator holds back its results. Fix it there first."; return; }
    box.hidden = false;
    function age(r) { return r.fiAge == null ? "Not by " + plan.planAge : String(r.fiAge); }
    function off(r) { var p = r.payoffs[i]; return p && p.payoffAge != null ? String(p.payoffAge) : "–"; }
    $("#pAgeA").textContent = age(ka); $("#pAgeB").textContent = age(kb);
    $("#pFiA").textContent = money(ka.today.fiNumber); $("#pFiB").textContent = money(kb.today.fiNumber);
    $("#pOffA").textContent = off(ka); $("#pOffB").textContent = off(kb);
    var parts = [];
    if (ka.fiAge != null && kb.fiAge != null) {
      var d = kb.fiAge - ka.fiAge;
      parts.push(d === 0 ? "Your retirement age doesn't change: the plan counts whole years, so a small gain or loss can fall inside the same year."
        : "The refinance moves your retirement age " + Math.abs(d) + (Math.abs(d) === 1 ? " year " : " years ") + (d < 0 ? "earlier." : "later."));
    }
    var same = Math.abs(Number(prop.loanBalance) - Number(x.balance)) < 1 && Math.abs(Number(prop.loanRate) - Number(x.ratePct)) < 0.001;
    if (!same) parts.push("Step 1's loan isn't the one in your plan for this property, so both columns use step 1's loan. Press Fill step 1 from this property to use the plan's.");
    parts.push("The refinance column adds the change in the monthly payment to what you save each year until you retire, puts any cash out in your investments, and takes cash closing costs out of them. The plan uses its own return of " + (Number(plan.returnRate) || 0) + "%.");
    note.textContent = parts.join(" ");
  }

  $("#usePlan").addEventListener("click", function () {
    var res = readPlan();
    if (res.error) { plan = null; $("#propPickBox").hidden = true; $("#fillFromPlan").hidden = true; T.status($("#planStatus"), res.error, "warn"); renderPlan(); return; }
    plan = res.plan;
    var sel = T.clear($("#propPick")), firstLoan = -1;
    plan.properties.forEach(function (p, i) { sel.appendChild(h("option", { value: String(i), text: propLabel(p, i) })); if (firstLoan < 0 && Number(p.loanBalance) > 0) firstLoan = i; });
    sel.value = String(Math.max(0, firstLoan));
    $("#propPickBox").hidden = false; $("#fillFromPlan").hidden = false;
    T.status($("#planStatus"), "Read your calculator plan from this browser. Nothing in it was changed.", "ok");
    renderPlan();
  });
  $("#propPick").addEventListener("change", renderPlan);
  $("#fillFromPlan").addEventListener("click", function () {
    if (!plan) return;
    var p = plan.properties[Number($("#propPick").value)];
    x.name = p.name || x.name; x.balance = Number(p.loanBalance) || "";
    x.ratePct = p.loanRate === "" || p.loanRate == null ? "" : Number(p.loanRate);
    x.yearsLeft = Number(p.loanYears) > 0 ? Number(p.loanYears) : "";
    x.payment = Number(p.loanPayment) > 0 ? Number(p.loanPayment) : "";
    if (plan.returnRate !== "" && plan.returnRate != null) x.returnPct = Number(plan.returnRate);
    dirty = true; isSample = false; build(); render(); status();
  });

  $("#downloadFile").addEventListener("click", function () {
    F.save({ tool: R.TOOL, schemaVersion: R.SCHEMA_VERSION, data: x, name: x.name || "refinance" });
    dirty = false; isSample = false; status("Downloaded your file. Load it next time to pick up where you left off.", "ok");
  });
  $("#loadFile").addEventListener("click", function () { $("#filePicker").value = ""; $("#filePicker").click(); });
  $("#filePicker").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    F.open(f, FILE_OPTS).then(function (res) {
      x = R.normalize(res.data); dirty = false; isSample = false; build(); render(); status("Loaded " + f.name + " from your device.", "ok");
    }).catch(function (e) { status(e.message, "err"); });
  });
  $("#loadSample").addEventListener("click", function () { x = R.sample(); dirty = false; isSample = true; build(); render(); status(); });
  $("#startBlank").addEventListener("click", function () { x = R.blank(); dirty = false; isSample = false; build(); render(); status("Started blank. Enter your loan and the refinance to compare."); });
  build(); render(); status();
})();
