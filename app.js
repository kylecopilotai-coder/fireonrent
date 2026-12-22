/* Page logic: form <-> state, results, charts, saving, ads. */
(function () {
  "use strict";

  // ---- Ads: turn on after AdSense approval ---------------------------------
  var ADS = {
    enabled: false,
    client: "ca-pub-2861376443119136",          // your AdSense publisher id
    slots: { top: "", side: "", inline: "" }      // ad unit slot ids from AdSense
  };

  var MAX_PROPERTIES = 20;
  var STORE_KEY = "beyond4.v1";
  var YEAR = new Date().getFullYear();

  var INCOME_TYPES = {
    ss:      { label: "Social Security", cola: 2.5, taxable: 85, start: 67, end: "" },
    pension: { label: "Pension",          cola: 0,   taxable: 100, start: 60, end: "" },
    annuity: { label: "Annuity",          cola: 0,   taxable: 50,  start: 65, end: "" },
    royalty: { label: "Royalties",        cola: 0,   taxable: 100, start: "", end: "" },
    gig:     { label: "Gig / side work",  cola: 2.5, taxable: 100, start: "", end: 65 },
    other:   { label: "Other income",     cola: 0,   taxable: 100, start: "", end: "" }
  };

  function blankProperty(n) {
    return { name: "Property " + n, units: 1, rent: 1800, vacancy: 5, mgmt: 8, maint: 5, capex: 5,
      propTax: 3000, insurance: 1500, otherExp: 0, loanBalance: 0, loanRate: 6.5, loanYears: 0, loanPayment: "",
      price: 0, yearBought: YEAR };
  }
  function blankIncome(type) {
    var d = INCOME_TYPES[type];
    return { type: type, name: d.label, amount: 0, startAge: d.start, endAge: d.end, cola: d.cola, taxable: d.taxable };
  }
  function baseState() {
    return { age: 45, planAge: 95, startYear: YEAR, spending: 60000, portfolio: 0, savings: 0,
      returnRate: 6, inflation: 2.5, swr: 4, rentGrowth: 2.5, expenseGrowth: 3,
      tax: { status: "married", state: "TX", stateRate: "", withdrawalTaxable: 60 },
      spendingInflation: "yes", homeMortgage: 0, homeYears: 0, spendingChanges: [],
      properties: [], incomes: [] };
  }
  function exampleState() {
    var s = baseState();
    Object.assign(s, { age: 48, spending: 72000, portfolio: 420000, savings: 30000, homeMortgage: 1450, homeYears: 9 });
    s.spendingChanges = [{ age: 55, amount: -8000, note: "Kids done with college" }, { age: 65, amount: -3000, note: "Medicare replaces private health insurance" }];
    s.properties = [
      Object.assign(blankProperty(1), { name: "Duplex on Oak St", units: 2, rent: 1650, propTax: 4200,
        insurance: 1900, loanBalance: 185000, loanRate: 4.25, loanYears: 14, price: 310000, yearBought: 2015 }),
      Object.assign(blankProperty(2), { name: "Single-family on Elm", units: 1, rent: 2100, mgmt: 0,
        propTax: 3600, insurance: 1400, loanBalance: 0, loanYears: 0, price: 240000, yearBought: 2011 }),
      Object.assign(blankProperty(3), { name: "Fourplex", units: 4, rent: 1250, propTax: 6800,
        insurance: 3200, otherExp: 2400, loanBalance: 410000, loanRate: 6.75, loanYears: 27, price: 520000, yearBought: 2023 })
    ];
    s.incomes = [
      Object.assign(blankIncome("ss"), { name: "Social Security (both)", amount: 38000, startAge: 67 }),
      Object.assign(blankIncome("royalty"), { name: "E-book royalties", amount: 3000 }),
      Object.assign(blankIncome("gig"), { name: "Weekend consulting", amount: 12000, startAge: "", endAge: 58 })
    ];
    return s;
  }

  var state;
  try { state = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (e) { state = null; }
  if (!state || !state.tax) state = exampleState();
  else state = Object.assign(baseState(), state); // fill in fields added in later versions
  // Older saved plans and the example have no loan payment. Fill it in from the balance, rate
  // and years left, so that changing Years left later moves the payoff instead of the payment.
  function fillLoanPayment(p) {
    if ((p.loanPayment === "" || p.loanPayment == null) && Number(p.loanBalance) > 0 && Number(p.loanYears) > 0) {
      var pay = FireCalc.loanPayment(p.loanBalance, p.loanRate, p.loanYears);
      if (pay > 0) { p.loanPayment = Math.round(pay * 100) / 100; p._autoPay = true; return true; }
    }
    return false;
  }
  (state.properties || []).forEach(fillLoanPayment);
  state.startYear = YEAR;

  // ---- Helpers --------------------------------------------------------------
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function money(v) {
    if (v == null || isNaN(v)) return "–";
    var sign = v < 0 ? "-" : "", a = Math.abs(v);
    if (a >= 1e6) return sign + "$" + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + "M";
    if (a >= 1e4) return sign + "$" + Math.round(a / 1e3) + "k";
    return sign + "$" + Math.round(a).toLocaleString("en-US");
  }
  function moneyFull(v) { return (v < 0 ? "-$" : "$") + Math.round(Math.abs(v)).toLocaleString("en-US"); }
  function getPath(obj, path) { return path.split(".").reduce(function (o, k) { return o == null ? o : o[k]; }, obj); }
  function setPath(obj, path, val) {
    var keys = path.split("."), last = keys.pop();
    keys.reduce(function (o, k) { return o[k]; }, obj)[last] = val;
  }
  // Money fields are text inputs so they can show commas (1,000,900).
  function fmtNum(v) {
    if (v === "" || v == null || isNaN(Number(v))) return "";
    return Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  function liveFormat(el) {
    var signed = el.hasAttribute("data-signed");
    var keep = signed ? /[0-9.\-]/ : /[0-9.]/;
    var pos = el.selectionStart == null ? el.value.length : el.selectionStart;
    var before = el.value.slice(0, pos).split("").filter(function (c) { return keep.test(c); }).length;
    var raw = el.value.split("").filter(function (c) { return keep.test(c); }).join("");
    var neg = signed && raw.charAt(0) === "-";
    raw = raw.replace(/-/g, "");
    var parts = raw.split(".");
    var out = (neg ? "-" : "") + (parts[0] ? Number(parts[0]).toLocaleString("en-US") : (parts.length > 1 ? "0" : "")) +
      (parts.length > 1 ? "." + parts.slice(1).join("").slice(0, 2) : "");
    if (out === el.value) return;
    el.value = out;
    var n = 0, i = 0;
    while (i < out.length && n < before) { if (keep.test(out.charAt(i))) n++; i++; }
    try { el.setSelectionRange(i, i); } catch (e) {}
  }
  function readVal(el) {
    if (el.tagName === "SELECT") return el.value;
    if (el.classList.contains("money")) {
      liveFormat(el);
      var raw = el.value.replace(/,/g, "");
      return raw === "" || raw === "-" || raw === "." ? "" : Number(raw);
    }
    if (el.type === "text") return el.value;
    if (el.value === "") return "";
    // Clamp the value used in the math, but leave the box alone while the user is still typing
    // (typing "45" passes through "4", which is below an 18 minimum). The box is corrected on change.
    var v = Number(el.value);
    if (el.min !== "" && v < Number(el.min)) v = Number(el.min);   // no negative costs
    if (el.max !== "" && v > Number(el.max)) v = Number(el.max);
    return v;
  }
  // When the user leaves a number box (or presses Enter), snap an out-of-range value to the limit.
  document.addEventListener("change", function (e) {
    var el = e.target;
    if (el.tagName !== "INPUT" || el.type !== "number" || el.value === "") return;
    var v = Number(el.value), c = v;
    if (el.min !== "" && c < Number(el.min)) c = Number(el.min);
    if (el.max !== "" && c > Number(el.max)) c = Number(el.max);
    if (c !== v) { el.value = c; el.dispatchEvent(new Event("input", { bubbles: true })); }
  }, true);
  function moneyInput(attr, v, signed) {
    return '<input type="text" inputmode="' + (signed ? "text" : "numeric") + '" class="money" ' + attr + (signed ? " data-signed" : "") +
      ' value="' + esc(fmtNum(v)) + '">';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---- Static fields --------------------------------------------------------
  var stateSel = $("#stateSelect");
  Object.keys(TAX_DATA.states).sort(function (a, b) {
    return TAX_DATA.states[a][0].localeCompare(TAX_DATA.states[b][0]);
  }).forEach(function (code) {
    var s = TAX_DATA.states[code], o = document.createElement("option");
    o.value = code; o.textContent = s[0] + " (~" + (s[1] * 100).toFixed(1) + "%)";
    stateSel.appendChild(o);
  });

  function fillStatic() {
    $$("[data-k]").forEach(function (el) {
      var v = getPath(state, el.dataset.k);
      el.value = el.classList.contains("money") ? fmtNum(v) : (v == null ? "" : v);
    });
    var s = TAX_DATA.states[state.tax.state];
    $("#stateRate").placeholder = s ? (s[1] * 100).toFixed(2) : "";
  }
  $$("[data-k]").forEach(function (el) {
    el.addEventListener("input", function () {
      setPath(state, el.dataset.k, readVal(el));
      if (el.dataset.k === "tax.state") fillStatic();
      changed();
    });
  });

  // ---- Properties -----------------------------------------------------------
  var PROP_FIELDS = [
    ["name", "Name", "text"], ["units", "Units", "number", 1], ["rent", "Rent per unit / month", "money"],
    ["vacancy", "Vacancy %", "number", 0.5], ["mgmt", "Management % of rent", "number", 0.5],
    ["maint", "Maintenance % of rent", "number", 0.5], ["capex", "Capital repairs % of rent", "number", 0.5],
    ["propTax", "Property tax / year", "money"], ["insurance", "Insurance / year", "money"],
    ["otherExp", "Other costs / year (HOA, utilities)", "money"],
    ["loanBalance", "Mortgage balance", "money"], ["loanRate", "Interest rate %", "number", 0.125],
    ["loanYears", "Years left on loan", "number", 1], ["loanPayment", "Monthly payment (principal + interest)", "money"],
    ["price", "Purchase price (for depreciation)", "money"], ["yearBought", "Year bought", "number", 1]
  ];
  var PROP_GROUPS = [["Income", 0, 3], ["Expenses", 3, 10], ["Mortgage", 10, 14], ["Tax", 14, 16]];

  function renderProperties() {
    var box = $("#properties");
    box.innerHTML = "";
    state.properties.forEach(function (p, i) {
      var card = document.createElement("div");
      card.className = "item";
      var html = '<div class="item-head"><button type="button" class="toggle" aria-expanded="' + (p._open ? "true" : "false") + '">' +
        '<strong>' + esc(p.name || "Property " + (i + 1)) + '</strong><span class="item-sum" data-sum="' + i + '"></span></button>' +
        '<button type="button" class="icon" data-act="dup" title="Duplicate">Copy</button>' +
        '<button type="button" class="icon danger" data-act="del" title="Remove">Remove</button></div><div class="item-body"' + (p._open ? "" : " hidden") + ">";
      PROP_GROUPS.forEach(function (g) {
        html += '<fieldset><legend>' + g[0] + '</legend><div class="grid">';
        PROP_FIELDS.slice(g[1], g[2]).forEach(function (f) {
          var v = p[f[0]] == null ? "" : p[f[0]];
          html += "<label>" + f[1] + (f[2] === "money" ? moneyInput('data-pk="' + f[0] + '"', v) :
            '<input type="' + f[2] + '" data-pk="' + f[0] + '" value="' + esc(v) + '"' + (f[2] === "number" ? ' min="0"' : "") +
            (/^(vacancy|mgmt|maint|capex)$/.test(f[0]) ? ' max="100"' : "") + (f[3] ? ' step="' + f[3] + '"' : "") + ">") + "</label>";
        });
        html += "</div></fieldset>";
      });
      card.innerHTML = html + '<p class="loan-warn" data-warn="' + i + '" hidden></p></div>';
      $(".toggle", card).addEventListener("click", function () {
        p._open = !p._open;
        $(".item-body", card).hidden = !p._open;
        this.setAttribute("aria-expanded", p._open);
      });
      $('[data-act="del"]', card).addEventListener("click", function () {
        state.properties.splice(i, 1); renderProperties(); changed();
      });
      $('[data-act="dup"]', card).addEventListener("click", function () {
        if (state.properties.length >= MAX_PROPERTIES) return;
        var c = JSON.parse(JSON.stringify(p)); c.name = (p.name || "Property") + " (copy)";
        state.properties.splice(i + 1, 0, c); renderProperties(); changed();
      });
      $$("input", card).forEach(function (el) {
        el.addEventListener("input", function () {
          p[el.dataset.pk] = readVal(el);
          if (el.dataset.pk === "loanPayment") p._autoPay = false; // typed by the visitor: keep it
          if (el.dataset.pk === "name") $("strong", card).textContent = el.value || "Property " + (i + 1);
          changed();
        });
        // Fill the payment once the loan is set up; while the payment is still one we filled in,
        // a new balance or rate refigures it. Years left never does: it moves the payoff instead.
        if (/^(loanBalance|loanRate|loanYears)$/.test(el.dataset.pk)) el.addEventListener("change", function () {
          var empty = p.loanPayment === "" || p.loanPayment == null;
          if (!empty && !(p._autoPay && el.dataset.pk !== "loanYears")) return;
          var pay = FireCalc.loanPayment(p.loanBalance, p.loanRate, p.loanYears);
          if (!(pay > 0)) return;
          p.loanPayment = Math.round(pay * 100) / 100; p._autoPay = true;
          var box2 = $('[data-pk="loanPayment"]', card); if (box2) box2.value = fmtNum(p.loanPayment);
          changed();
        });
      });
      box.appendChild(card);
    });
    $("#propCount").textContent = state.properties.length + " of " + MAX_PROPERTIES;
    $("#addProperty").disabled = state.properties.length >= MAX_PROPERTIES;
  }
  $("#addProperty").addEventListener("click", function () {
    if (state.properties.length >= MAX_PROPERTIES) return;
    var p = blankProperty(state.properties.length + 1); p._open = true;
    state.properties.push(p); renderProperties(); changed();
  });

  // ---- Other income ---------------------------------------------------------
  var INC_FIELDS = [
    ["name", "Name", "text"], ["amount", "Amount per year", "money"],
    ["startAge", "Starts at age", "number", 1], ["endAge", "Ends at age", "number", 1],
    ["cola", "Yearly increase %", "number", 0.1], ["taxable", "Taxable %", "number", 5]
  ];
  function renderIncomes() {
    var box = $("#incomes");
    box.innerHTML = "";
    state.incomes.forEach(function (inc, i) {
      var card = document.createElement("div");
      card.className = "item income";
      var opts = Object.keys(INCOME_TYPES).map(function (k) {
        return '<option value="' + k + '"' + (k === inc.type ? " selected" : "") + ">" + INCOME_TYPES[k].label + "</option>";
      }).join("");
      var html = '<div class="item-head"><select data-ik="type" aria-label="Income type">' + opts + "</select>" +
        '<button type="button" class="icon danger" data-act="del">Remove</button></div><div class="grid six">';
      INC_FIELDS.forEach(function (f) {
        var v = inc[f[0]] == null ? "" : inc[f[0]];
        var ph = f[0] === "startAge" ? "now" : f[0] === "endAge" ? "never" : "";
        html += "<label>" + f[1] + (f[2] === "money" ? moneyInput('data-ik="' + f[0] + '"', v) :
          '<input type="' + f[2] + '" data-ik="' + f[0] + '" value="' + esc(v) + '" placeholder="' + ph + '"' +
          (f[0] === "taxable" ? ' min="0" max="100"' : /Age$/.test(f[0]) ? ' min="0"' : "") + (f[3] ? ' step="' + f[3] + '"' : "") + ">") + "</label>";
      });
      html += '</div><p class="hint small">' + incomeHint(inc.type) + "</p>";
      card.innerHTML = html;
      $('[data-act="del"]', card).addEventListener("click", function () {
        state.incomes.splice(i, 1); renderIncomes(); changed();
      });
      $$("[data-ik]", card).forEach(function (el) {
        el.addEventListener(el.tagName === "SELECT" ? "change" : "input", function () {
          if (el.dataset.ik === "type") {
            var keepAmount = inc.amount;
            state.incomes[i] = Object.assign(blankIncome(el.value), { amount: keepAmount });
            renderIncomes();
          } else {
            inc[el.dataset.ik] = readVal(el);
          }
          changed();
        });
      });
      box.appendChild(card);
    });
  }
  function incomeHint(type) {
    return {
      ss: "Enter your estimate from ssa.gov in today's dollars. Up to 85% is federally taxable; many states don't tax it.",
      pension: "If it has a cost-of-living raise, enter that as the yearly increase.",
      annuity: "Enter the yearly payment. Taxable % is usually the earnings part (lower for annuities bought with after-tax money).",
      royalty: "Book, music, patent or mineral royalties. Use 0% yearly increase if you expect them to stay flat.",
      gig: "Part-time or freelance work. We add self-employment tax (about 14%) on top of income tax.",
      other: "Any other income that doesn't come out of your savings."
    }[type] || "";
  }
  $("#addIncome").addEventListener("click", function () {
    state.incomes.push(blankIncome("ss")); renderIncomes(); changed();
  });

  // ---- Spending changes ----------------------------------------------------------
  function renderSpendChanges() {
    var box = $("#spendChanges");
    box.innerHTML = "";
    state.spendingChanges.forEach(function (c, i) {
      var row = document.createElement("div");
      row.className = "item spend-row";
      row.innerHTML = '<div class="grid three"><label>From age<input type="number" min="0" data-ck="age" value="' + esc(c.age == null ? "" : c.age) + '"></label>' +
        "<label>Change per year <small>today's $, use - for less</small>" + moneyInput('data-ck="amount"', c.amount, true) + "</label>" +
        '<label>What changes<input type="text" data-ck="note" value="' + esc(c.note || "") + '" placeholder="e.g. car loan paid off"></label></div>' +
        '<button type="button" class="icon danger" data-act="del">Remove</button>';
      $('[data-act="del"]', row).addEventListener("click", function () {
        state.spendingChanges.splice(i, 1); renderSpendChanges(); changed();
      });
      $$("[data-ck]", row).forEach(function (el) {
        el.addEventListener("input", function () { c[el.dataset.ck] = readVal(el); changed(); });
      });
      box.appendChild(row);
    });
  }
  $("#addSpendChange").addEventListener("click", function () {
    state.spendingChanges.push({ age: Number(state.age) + 10, amount: -5000, note: "" }); renderSpendChanges(); changed();
  });

  // ---- Toolbar --------------------------------------------------------------
  $("#loadExample").addEventListener("click", function () { state = exampleState(); state.properties.forEach(fillLoanPayment); renderAll(); });
  $("#resetAll").addEventListener("click", function () {
    state = baseState(); state.properties = [Object.assign(blankProperty(1), { _open: true })]; renderAll();
  });

  // ---- Results --------------------------------------------------------------
  var timer = null;
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
      compute();
    }, 150);
  }

  // Results are held back while the inputs can't give a true answer, instead of showing a guess.
  function holdResults(msg) {
    $("#fiAge").textContent = "–";
    $("#fiYear").textContent = "";
    ["#fiNumber", "#classicNumber", "#tSpend", "#tRent", "#tOther", "#tTax", "#tGap"].forEach(function (s) { $(s).textContent = "–"; });
    $("#insight").textContent = msg;
    $("#insight").classList.add("hold");
    document.body.classList.add("results-held");
    ["#incomeChart", "#portfolioChart", "#milestones", "#yearTable"].forEach(function (s) { var e = $(s); if (e) e.innerHTML = ""; });
  }
  function showLoanWarnings(R) {
    $$("[data-warn]").forEach(function (el) { el.hidden = true; el.textContent = ""; });
    (R.loanProblems || []).forEach(function (q) {
      var el = $('[data-warn="' + q.index + '"]');
      if (!el) return;
      el.hidden = false;
      el.textContent = q.kind === "term"
        ? "Years left is less than half a month, so no payment schedule fits. Enter the years left on the loan, or clear the box to have the payoff worked out from the payment."
        : q.kind === "missing"
        ? "This loan has a balance but no monthly payment or years left, so the plan can't tell what it costs. Enter the payment, the years left, or both."
        : q.kind === "interest"
        ? "A payment of " + moneyFull(q.payment) + " a month doesn't cover the " + moneyFull(q.interest) +
          " of interest the loan charges each month, so it would never be paid off. Check the balance, rate and payment."
        : "At " + moneyFull(q.payment) + " a month, about " + moneyFull(q.owed) + " would still be owed when the " + q.years +
          " years left run out. Paying it off in that time takes about " + moneyFull(q.needed) +
          " a month. Check the balance, rate, payment and years left, or clear Years left to have the payoff worked out from the payment.";
      var sum = $('[data-sum="' + q.index + '"]');
      if (sum) sum.textContent = "Check this loan";
    });
  }

  function compute() {
    var R = FireCalc.analyze(state);
    $("#insight").classList.remove("hold");
    document.body.classList.remove("results-held");
    showLoanWarnings(R);
    if (R.invalid === "ages") {
      holdResults("Enter your age and the age to plan to, with the plan age later than your age, to see your results.");
      return;
    }
    if (R.loanProblems.length) {
      holdResults("Check the loan on " + R.loanProblems.map(function (q) { return q.name; }).join(", ") +
        ": its payment, balance or years left don't add up. Your results will show once the loan's numbers line up.");
      return;
    }
    var T = R.today;
    $("#fiAge").textContent = R.fiAge === null ? "Not by " + state.planAge : (R.fiAge === Number(state.age) ? "Now" : R.fiAge);
    $("#fiYear").textContent = R.fiAge === null ? "Try saving more or spending less" :
      (R.fiAge === Number(state.age) ? "Your income and savings already cover you" : "in " + (YEAR + R.fiAge - state.age));
    $("#fiNumber").textContent = moneyFull(T.fiNumber);
    $("#classicNumber").textContent = moneyFull(T.classicNumber);
    $("#tSpend").textContent = moneyFull(T.spending);
    $("#tRent").textContent = moneyFull(T.rentCash);
    $("#tOther").textContent = moneyFull(T.otherCash);
    $("#tTax").textContent = "-" + moneyFull(T.taxes);
    $("#tGap").textContent = moneyFull(T.gap);

    var parts = [];
    var saved = T.classicNumber - T.fiNumber;
    if (saved > 1000) parts.push("Your income streams cut the savings you need by <b>" + moneyFull(saved) + "</b> compared with the 25x rule.");
    if (R.afterPayoff && R.afterPayoff.age > state.age) {
      var pa = R.afterPayoff.age - 1;
      parts.push(R.afterPayoff.gapReal < 1
        ? "Once your last mortgage is paid off (age " + pa + "), your income covers everything without touching savings."
        : "Once your last mortgage is paid off (age " + pa + "), the gap drops to <b>" + moneyFull(R.afterPayoff.gapReal) +
          "/yr</b>, a FI number of just <b>" + moneyFull(R.afterPayoff.fiNumberReal) + "</b>.");
    }
    if (T.gap < 1) parts.push("Your rentals and other income already cover your spending and estimated taxes.");
    $("#insight").innerHTML = parts.join(" ");

    state.properties.forEach(function (p, i) {
      var one = FireCalc.runPlan(Object.assign({}, state, { properties: [p], incomes: [] }), Number(state.age));
      var cf = one.rows[0].rentCash / 12, pay = one.payoffs[0].payoffAge;
      var el = $('[data-sum="' + i + '"]');
      if (el) el.textContent = moneyFull(cf) + "/mo cash flow" + (pay != null ? " · paid off at " + pay : "");
    });

    drawIncomeChart(R);
    drawPortfolioChart(R);
    renderMilestones(R);
    renderTable(R);
  }

  function renderMilestones(R) {
    var items = [];
    R.payoffs.forEach(function (p) {
      if (p.payoffAge != null) items.push([p.payoffAge, esc(p.name) + " mortgage paid off" + (p.home ? " (last payment)" : "")]);
    });
    state.spendingChanges.forEach(function (c) {
      if (c.age !== "" && c.age > state.age && c.amount) items.push([Number(c.age), "Spending " + (c.amount < 0 ? "drops " : "rises ") +
        moneyFull(Math.abs(c.amount)) + "/yr" + (c.note ? ": " + esc(c.note) : "")]);
    });
    state.incomes.forEach(function (inc) {
      if (inc.startAge !== "" && inc.startAge > state.age) items.push([Number(inc.startAge), esc(inc.name || INCOME_TYPES[inc.type].label) + " starts"]);
      if (inc.endAge !== "" && inc.endAge >= state.age) items.push([Number(inc.endAge), esc(inc.name || INCOME_TYPES[inc.type].label) + " ends (last year)"]);
    });
    if (R.fiAge !== null) items.push([R.fiAge, "<b>You can retire</b>"]);
    items.sort(function (a, b) { return a[0] - b[0]; });
    $("#milestones").innerHTML = items.map(function (m) {
      return "<li><span>Age " + m[0] + " · " + (YEAR + m[0] - state.age) + "</span>" + m[1] + "</li>";
    }).join("");
  }

  function renderTable(R) {
    var head = "<thead><tr><th>Age</th><th>Year</th><th>Spending</th><th>Rental cash flow</th><th>Other income</th><th>Taxes</th><th>From savings</th><th>Savings (end of year)</th></tr></thead>";
    var body = R.plan.rows.map(function (r) {
      var d = function (v) { return moneyFull(v / r.f); };
      return '<tr class="' + (r.retired ? "ret" : "") + '"><td>' + r.age + "</td><td>" + r.year + "</td><td>" + d(r.spending) +
        "</td><td>" + d(r.rentCash) + "</td><td>" + d(r.otherCash) + "</td><td>" + d(r.taxes + r.seTax) +
        "</td><td>" + (r.retired ? d(r.withdrawal) : "–") + "</td><td>" + d(r.portfolioEnd) + "</td></tr>";
    }).join("");
    $("#yearTable").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  // ---- Charts (plain SVG, no libraries) ---------------------------------------
  var SVGNS = "http://www.w3.org/2000/svg";
  function svg(w, h) {
    var s = document.createElementNS(SVGNS, "svg");
    s.setAttribute("viewBox", "0 0 " + w + " " + h);
    s.setAttribute("role", "img");
    return s;
  }
  function el(name, attrs, parent) {
    var e = document.createElementNS(SVGNS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function niceMax(v) {
    if (v <= 0) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }
  function axes(s, W, H, pad, max, ages, xOf) {
    for (var i = 0; i <= 4; i++) {
      var v = max * i / 4, y = H - pad.b - (H - pad.t - pad.b) * i / 4;
      el("line", { x1: pad.l, x2: W - pad.r, y1: y, y2: y, class: "grid" }, s);
      el("text", { x: pad.l - 8, y: y + 4, class: "tick", "text-anchor": "end" }, s).textContent = money(v);
    }
    ages.forEach(function (a, i) {
      if (a % 5 === 0) el("text", { x: xOf(i), y: H - pad.b + 18, class: "tick", "text-anchor": "middle" }, s).textContent = a;
    });
  }

  function drawIncomeChart(R) {
    var box = $("#incomeChart");
    var rows = R.plan.rows.filter(function (r) { return r.retired; });
    if (!rows.length) {
      rows = R.plan.rows; // never reaches FI: show the full gap picture
    }
    var W = 900, H = 320, pad = { l: 64, r: 16, t: 12, b: 28 };
    var s = svg(W, H);
    var data = rows.map(function (r) {
      var rent = Math.max(0, r.rentCash) / r.f, other = r.otherCash / r.f;
      var draw = (r.retired ? r.withdrawal : r.gap) / r.f;
      return { age: r.age, rent: rent, other: other, draw: draw, spend: r.spending / r.f };
    });
    var max = niceMax(Math.max.apply(null, data.map(function (d) { return Math.max(d.rent + d.other + d.draw, d.spend); })));
    var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b, bw = plotW / data.length;
    var yOf = function (v) { return pad.t + plotH - v / max * plotH; };
    var xOf = function (i) { return pad.l + bw * i + bw / 2; };
    axes(s, W, H, pad, max, data.map(function (d) { return d.age; }), xOf);
    data.forEach(function (d, i) {
      var x = pad.l + bw * i + bw * 0.12, w = bw * 0.76, y = pad.t + plotH;
      [["rent", "c-rent"], ["other", "c-other"], ["draw", "c-draw"]].forEach(function (k) {
        var h = d[k[0]] / max * plotH;
        if (h > 0.2) { y -= h; el("rect", { x: x, y: y, width: w, height: h, class: k[1] }, s); }
      });
      var t = el("rect", { x: pad.l + bw * i, y: pad.t, width: bw, height: plotH, class: "hit" }, s);
      el("title", {}, t).textContent = "Age " + d.age + "\nRentals " + moneyFull(d.rent) + "\nOther " + moneyFull(d.other) +
        "\nFrom savings " + moneyFull(d.draw) + "\nSpending " + moneyFull(d.spend);
    });
    var path = data.map(function (d, i) { return (i ? "L" : "M") + (pad.l + bw * i) + " " + yOf(d.spend) + " h" + bw; }).join(" ");
    el("path", { d: path, class: "spend-line" }, s);
    box.innerHTML = ""; box.appendChild(s);
  }

  function drawPortfolioChart(R) {
    var box = $("#portfolioChart");
    var rows = R.plan.rows;
    var W = 900, H = 260, pad = { l: 64, r: 16, t: 12, b: 28 };
    var s = svg(W, H);
    var vals = rows.map(function (r) { return r.portfolioEnd / r.f; });
    var max = niceMax(Math.max.apply(null, vals.concat([1])));
    var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
    var xOf = function (i) { return pad.l + (rows.length > 1 ? plotW * i / (rows.length - 1) : 0); };
    var yOf = function (v) { return pad.t + plotH - v / max * plotH; };
    axes(s, W, H, pad, max, rows.map(function (r) { return r.age; }), xOf);
    var line = vals.map(function (v, i) { return (i ? "L" : "M") + xOf(i) + " " + yOf(v); }).join(" ");
    el("path", { d: line + " L" + xOf(vals.length - 1) + " " + yOf(0) + " L" + xOf(0) + " " + yOf(0) + " Z", class: "area" }, s);
    el("path", { d: line, class: "pline" }, s);
    if (R.fiAge !== null) {
      var i = rows.findIndex(function (r) { return r.age === R.fiAge; });
      el("line", { x1: xOf(i), x2: xOf(i), y1: pad.t, y2: pad.t + plotH, class: "fi-mark" }, s);
      el("text", { x: xOf(i) + 6, y: pad.t + 14, class: "fi-label" }, s).textContent = "Retire at " + R.fiAge;
    }
    box.innerHTML = ""; box.appendChild(s);
  }

  // ---- Ads ------------------------------------------------------------------
  function setupAds() {
    $$(".ad-slot").forEach(function (slot) {
      var id = ADS.slots[slot.dataset.slot];
      if (!ADS.enabled || !id) { slot.remove(); return; }
      slot.innerHTML = '<span class="ad-label">Advertisement</span><ins class="adsbygoogle" style="display:block" data-ad-client="' +
        ADS.client + '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
    });
  }

  function renderAll() {
    fillStatic(); renderSpendChanges(); renderProperties(); renderIncomes(); changed();
  }
  setupAds();
  renderAll();
})();
