/* FIRE on Rent: small helpers shared by the tool pages.
   No network calls, no storage. Everything stays in the visitor's browser. */
(function (global) {
  "use strict";

  function num(v) {
    if (v === "" || v == null) return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    var s = String(v).trim(), neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }   // (123.45) means -123.45
    s = s.replace(/[$,\s]/g, "");
    if (/-$/.test(s)) { neg = !neg; s = s.slice(0, -1); }        // 123.45- means -123.45
    if (s === "" || s === "-" || s === ".") return null;
    var n = Number(s);
    return isFinite(n) ? (neg ? -n : n) : null;
  }
  function money(v, opts) {
    if (v == null || !isFinite(v)) return "–";
    var cents = opts && opts.cents;
    var a = Math.abs(v);
    var body = cents ? a.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : Math.round(a).toLocaleString("en-US");
    if (!cents && Math.round(a) === 0) return "$0";
    var s = (v < 0 ? "-$" : "$") + body;
    return opts && opts.signed && v > 0 ? "+" + s : s;
  }
  function pct(v, places) {
    if (v == null || !isFinite(v)) return "–";
    return (v * 100).toFixed(places == null ? 1 : places).replace(/\.0+$/, "") + "%";
  }

  var api = { num: num, money: money, pct: pct };

  if (typeof document !== "undefined") {
    api.$ = function (s, el) { return (el || document).querySelector(s); };
    api.h = function h(tag, attrs, kids) {
      var e = document.createElement(tag);
      if (attrs) Object.keys(attrs).forEach(function (k) {
        if (k === "text") e.textContent = attrs[k];
        else if (k === "class") e.className = attrs[k];
        else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
      });
      (kids || []).forEach(function (k) { if (k != null) e.appendChild(typeof k === "string" ? document.createTextNode(k) : k); });
      return e;
    };
    api.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
    api.fmtInput = function (v) {
      var n = num(v);
      return n == null ? "" : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
    };
    // Put commas in a money box while the visitor types (1,000,000), keeping the cursor
    // in the same place among the digits. Same rules as the FIRE on Rent calculator.
    api.liveCommas = function (el, signed) {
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
    };
    // A number box bound to obj[key]. kind: "money" (commas) or "number".
    // Stores a number, or "" when blank. Money boxes add their commas as you type when
    // opts.live is set or the page sets Toolkit.liveMoney = true; otherwise when you leave the box.
    api.field = function (obj, key, label, opts) {
      opts = opts || {};
      var h = api.h;
      var isMoney = opts.kind !== "number";
      var inp = h("input", isMoney
        ? { type: "text", inputmode: "decimal", class: "money", value: api.fmtInput(obj[key]) }
        : { type: "number", step: opts.step || "any", min: opts.min, max: opts.max, value: obj[key] == null ? "" : obj[key] });
      inp.dataset.k = key;
      inp.addEventListener("input", function () {
        if (isMoney && (opts.live || api.liveMoney)) api.liveCommas(inp, opts.signed);
        var n = isMoney ? num(inp.value) : (inp.value === "" ? null : Number(inp.value));
        obj[key] = n == null || !isFinite(n) ? "" : n;
        if (opts.onChange) opts.onChange(key);
      });
      if (isMoney) inp.addEventListener("blur", function () { inp.value = api.fmtInput(obj[key]); });
      var lab = h("label", null, [label]);
      if (opts.hint) lab.appendChild(h("small", { text: opts.hint }));
      lab.appendChild(inp);
      return lab;
    };
    api.status = function (el, msg, tone) {
      el.className = "file-status" + (tone ? " " + tone : "");
      el.textContent = msg || "";
    };
    // Read a picked file as text, locally.
    api.readText = function (file, maxBytes) {
      return new Promise(function (resolve, reject) {
        if (!file) return reject(new Error("No file picked."));
        if (file.size > (maxBytes || 5 * 1024 * 1024)) return reject(new Error("That file is too large."));
        var r = new FileReader();
        r.onload = function () { resolve(String(r.result)); };
        r.onerror = function () { reject(new Error("The file couldn't be read.")); };
        r.readAsText(file);
      });
    };
    // Warn before leaving with changes that aren't in a file.
    api.guardUnsaved = function (isDirty) {
      global.addEventListener("beforeunload", function (e) {
        if (!isDirty()) return;
        e.preventDefault(); e.returnValue = "";
      });
    };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.Toolkit = api;
})(typeof window !== "undefined" ? window : globalThis);
