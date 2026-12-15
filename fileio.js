/* FIRE on Rent: "Download my file" / "Load my file".
   Everything happens in the visitor's browser. Downloading puts a small JSON file
   on their own device; loading reads it back locally. Nothing is uploaded anywhere.

   File layout (plain JSON, extension .fireonrent):
     { "app": "fireonrent", "tool": "<tool id>", "schemaVersion": 1,
       "createdAt": "<ISO time>", "data": { ...the tool's own fields... } }

   When a tool changes its layout, bump its schemaVersion and add one upgrade
   step (v1 -> v2, v2 -> v3 ...). Opening an older file runs every step in order,
   so old files keep working. Fields a step doesn't know about are left alone. */
(function (global) {
  "use strict";

  var APP = "fireonrent";
  var MAX_BYTES = 2 * 1024 * 1024; // a budget file is a few KB; refuse anything absurd

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function fileName(base) {
    var d = new Date();
    var stamp = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    var safe = String(base || "my-plan").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "my-plan";
    return safe + "-" + stamp + ".fireonrent";
  }

  // Build the text of a download file (kept separate from the download so it can be tested).
  function pack(tool, schemaVersion, data) {
    return JSON.stringify({ app: APP, tool: tool, schemaVersion: schemaVersion,
      createdAt: new Date().toISOString(), data: data }, null, 2);
  }

  function download(text, name, mime) {
    var blob = new Blob([text], { type: mime || "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function save(opts) {
    download(pack(opts.tool, opts.schemaVersion, opts.data), fileName(opts.name));
  }

  // Check a file's text and bring it up to the current version.
  // opts: { tool, toolLabel, schemaVersion, migrations: { 1: fn(data) -> data for v2, ... } }
  // Returns { data, fromVersion, upgraded }. Throws Error with a plain message on a bad file.
  function unpack(text, opts) {
    var f;
    try { f = JSON.parse(text); } catch (e) { throw new Error("This isn't a FIRE on Rent file. It couldn't be read."); }
    if (!f || typeof f !== "object" || f.app !== APP || !f.data || typeof f.data !== "object") {
      throw new Error("This isn't a FIRE on Rent file.");
    }
    if (f.tool !== opts.tool) {
      throw new Error("This file was made with a different FIRE on Rent tool" +
        (typeof f.tool === "string" ? " (" + f.tool.slice(0, 40) + ")" : "") + ". Load it on that tool's page.");
    }
    var v = Number(f.schemaVersion);
    if (!isFinite(v) || v < 1 || Math.floor(v) !== v) throw new Error("This file has no version number, so it can't be opened safely.");
    if (v > opts.schemaVersion) {
      throw new Error("This file was made with a newer version of " + (opts.toolLabel || "this tool") +
        " (file version " + v + ", this page reads up to " + opts.schemaVersion +
        "). Reload the page to get the latest version, then load it again. Your file hasn't been changed.");
    }
    var data = clone(f.data), from = v;
    while (v < opts.schemaVersion) {
      var step = opts.migrations && opts.migrations[v];
      if (typeof step !== "function") throw new Error("This page can't upgrade a version " + v + " file.");
      data = step(data);
      v++;
    }
    return { data: data, fromVersion: from, upgraded: from !== opts.schemaVersion, createdAt: f.createdAt };
  }

  function open(file, opts) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error("No file picked."));
      if (file.size > MAX_BYTES) return reject(new Error("That file is too large to be a FIRE on Rent file."));
      var r = new FileReader();
      r.onload = function () { try { resolve(unpack(String(r.result), opts)); } catch (e) { reject(e); } };
      r.onerror = function () { reject(new Error("The file couldn't be read.")); };
      r.readAsText(file);
    });
  }

  // CSV export so nobody is locked in.
  function csvCell(v) {
    var s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s;   // stop spreadsheet formula injection
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows) { return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n"); }
  function saveCSV(rows, name) { download("﻿" + toCSV(rows), name, "text/csv;charset=utf-8"); }

  var api = { pack: pack, unpack: unpack, save: save, open: open, toCSV: toCSV, saveCSV: saveCSV, fileName: fileName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.FireFile = api;
})(typeof window !== "undefined" ? window : globalThis);
