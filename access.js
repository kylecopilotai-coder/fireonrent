/* FIRE on Rent: paid access for the rental budget page.

   How it works, with no accounts and no server of our own:
   - People buy access through Polar (polar.sh), which handles checkout, sales tax
     and receipts, and gives each buyer an access key.
   - This page sends only that key to Polar's public key-check endpoint. A key is
     active while the buyer's plan is paid; Polar turns it off when the plan ends.
   - Budget numbers are never sent anywhere. Nothing about the buyer is kept by this site.
   - The key stays in this browser only if the visitor ticks "Keep my key on this device".

   Until access-config.js has an organization ID and benefit ID, the page stays open. */
(function (global) {
  "use strict";

  var STORE_KEY = "fireonrent.budget.accessKey";
  var API = { live: "https://api.polar.sh", sandbox: "https://sandbox-api.polar.sh" };
  var PATH = "/v1/customer-portal/license-keys/validate";

  function cfgOK(cfg) { return !!(cfg && cfg.organizationId && cfg.benefitId); }
  function apiBase(cfg) { return cfg.apiBase || (cfg.sandbox ? API.sandbox : API.live); }
  function cleanKey(k) { return String(k == null ? "" : k).trim().replace(/\s+/g, "").slice(0, 200); }
  function httpsOnly(u) { return typeof u === "string" && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : ""; }

  // Ask Polar whether a key is active for this product.
  // Resolves to { ok: true } or { ok: false, reason: "empty" | "not_active" | "unavailable" }.
  // "unavailable" means Polar couldn't be reached or answered with an error of its own.
  function checkKey(key, cfg, fetchImpl) {
    key = cleanKey(key);
    if (!key) return Promise.resolve({ ok: false, reason: "empty" });
    var f = fetchImpl || (typeof fetch === "function" ? fetch.bind(global) : null);
    if (!f) return Promise.resolve({ ok: false, reason: "unavailable" });
    return f(apiBase(cfg) + PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ key: key, organization_id: cfg.organizationId, benefit_id: cfg.benefitId }),
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer"
    }).then(function (res) {
      if (res.status === 404 || res.status === 422 || res.status === 400) return { ok: false, reason: "not_active" };
      if (!res.ok) return { ok: false, reason: "unavailable" };
      return res.json().then(function (j) {
        var good = j && j.status === "granted" && j.organization_id === cfg.organizationId && j.benefit_id === cfg.benefitId &&
          !(j.expires_at && Date.parse(j.expires_at) < Date.now());
        return good ? { ok: true } : { ok: false, reason: "not_active" };
      }, function () { return { ok: false, reason: "unavailable" }; });
    }, function () { return { ok: false, reason: "unavailable" }; });
  }

  // ---- Browser storage (only when the visitor asks for it) -------------------
  function stored() { try { return global.localStorage.getItem(STORE_KEY) || ""; } catch (e) { return ""; } }
  function store(k) { try { global.localStorage.setItem(STORE_KEY, k); } catch (e) { /* storage blocked: fine */ } }
  function forget() { try { global.localStorage.removeItem(STORE_KEY); } catch (e) { /* nothing to remove */ } }

  // ---- Page gate ------------------------------------------------------------
  // opts: { bar: element, cfg, onChange(unlocked), fetchImpl }
  function mount(opts) {
    var cfg = opts.cfg || {}, bar = opts.bar, doc = bar.ownerDocument;
    var state = { unlocked: false, configured: cfgOK(cfg), checking: false };

    function el(tag, attrs, kids) {
      var e = doc.createElement(tag);
      Object.keys(attrs || {}).forEach(function (k) {
        if (k === "text") e.textContent = attrs[k];
        else if (k === "class") e.className = attrs[k];
        else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
      });
      (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? doc.createTextNode(c) : c); });
      return e;
    }
    function set(unlocked) { state.unlocked = unlocked; render(); if (opts.onChange) opts.onChange(unlocked); }

    if (!state.configured) { bar.hidden = true; set(true); return state; }

    var msg = "", tone = "", keyOpen = false;
    var yearly = httpsOnly(cfg.checkoutYearly), monthly = httpsOnly(cfg.checkoutMonthly), portal = httpsOnly(cfg.portalUrl);

    function unlock(key, remember) {
      state.checking = true; msg = "Checking your key…"; tone = ""; render();
      return checkKey(key, cfg, opts.fetchImpl).then(function (r) {
        state.checking = false;
        if (r.ok) {
          if (remember) store(cleanKey(key));
          msg = "Your access is active."; tone = "ok"; keyOpen = false; set(true);
        } else if (r.reason === "unavailable") {
          // Don't lock a paying customer out of their own file because the checker is down.
          msg = "We couldn't reach the key checker just now, so the page is open for this visit. If this keeps happening, email us.";
          tone = "warn"; keyOpen = false; set(true);
        } else {
          if (remember || stored() === cleanKey(key)) forget();
          msg = r.reason === "empty" ? "Paste your access key first." :
            "That key isn't active. Check that it's copied in full. If your plan ended, you can renew it on your Polar account page.";
          tone = "err"; keyOpen = true; set(false);
        }
        return r;
      });
    }

    function render() {
      if (!state.configured) return;
      bar.hidden = false; bar.innerHTML = "";
      bar.className = "card access-bar" + (state.unlocked ? " on" : "");
      if (state.unlocked) {
        bar.appendChild(el("p", { class: "access-line" }, [
          el("strong", { text: tone === "warn" ? "Open for this visit." : "Access active." }), " ",
          portal ? el("a", { href: portal, target: "_blank", rel: "noopener noreferrer", text: "Manage or cancel your plan" }) : null,
          stored() ? el("button", { type: "button", class: "linkish", id: "forgetKey", text: "Forget my key on this device", onclick: function () {
            forget(); msg = "Your key was removed from this browser. You'll need it next visit."; tone = "ok"; render();
          } }) : null
        ]));
      } else {
        var prices = [cfg.priceYearly, monthly ? cfg.priceMonthly : ""].filter(Boolean).join(" or ");
        bar.appendChild(el("h2", { text: "Use it with your own numbers" }));
        bar.appendChild(el("p", { text: "You're looking at sample numbers for a made-up property. Try anything you like. To start your own budget and to download and load your own file, get access" +
          (prices ? " for " + prices : "") + ". The FIRE calculator stays free." }));
        var actions = el("div", { class: "access-actions" }, [
          yearly ? el("a", { class: "button primary", href: yearly, target: "_blank", rel: "noopener", text: monthly ? "Get yearly access" : "Get access" }) : null,
          monthly ? el("a", { class: "button", href: monthly, target: "_blank", rel: "noopener", text: "Get monthly access" }) : null,
          el("button", { type: "button", id: "haveKey", "aria-expanded": keyOpen ? "true" : "false", text: "I have an access key",
            onclick: function () { keyOpen = !keyOpen; render(); if (keyOpen) { var i = doc.getElementById("accessKey"); if (i) i.focus(); } } })
        ]);
        bar.appendChild(actions);
        if (keyOpen) {
          var input = el("input", { type: "text", id: "accessKey", autocomplete: "off", spellcheck: "false", maxlength: 200,
            "aria-label": "Access key", placeholder: "Paste your access key" });
          var remember = el("input", { type: "checkbox", id: "rememberKey" });
          var go = el("button", { type: "button", class: "primary", id: "unlockBtn", text: "Unlock", disabled: state.checking,
            onclick: function () { unlock(input.value, remember.checked); } });
          input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); go.click(); } });
          bar.appendChild(el("div", { class: "key-form" }, [input, go,
            el("label", { class: "check" }, [remember, " Keep my key on this device"])]));
          bar.appendChild(el("p", { class: "hint small", text: "Your key is in your email from Polar and on your Polar account page" +
            ". Only the key is checked with Polar. Your numbers never leave this page." }));
        }
      }
      if (msg) bar.appendChild(el("p", { class: "access-msg " + tone, role: "status", text: msg }));
    }

    // Coming back from checkout: point people to their key.
    if (/[?&]purchased=1\b/.test(global.location ? global.location.search : "")) {
      msg = "Thanks for buying access! Your key is in your email from Polar" + (portal ? " and on your Polar account page" : "") + ". Paste it below to unlock.";
      tone = "ok"; keyOpen = true;
    }

    set(false);
    var k = stored();
    if (k) unlock(k, true);
    return state;
  }

  var api = { checkKey: checkKey, mount: mount, cleanKey: cleanKey, configured: cfgOK, STORE_KEY: STORE_KEY };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.FireAccess = api;
})(typeof window !== "undefined" ? window : globalThis);
