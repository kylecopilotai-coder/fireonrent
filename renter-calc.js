/* FIRE on Rent: FIRE while renting calculator. Pure math, no page code.
   Everything is in today's dollars. The investment return is turned into a
   return after inflation, the same way the FIRE on Rent calculator works, so a
   plan with rent keeping pace with inflation gives the same retirement age there.

   Rent can rise faster than inflation: "excessPct" is how much faster, a year,
   in today's dollars (1 means rent grows 1% a year more than prices). Before you
   retire, extra rent comes out of what you save, since pay usually rises with
   inflation, not with your rent. A cheaper move lowers rent from the move on
   (and adds the saving to what you save, if you move before retiring). */
(function (global) {
  "use strict";
  var TOOL = "renter-fire", SCHEMA_VERSION = 1, MIGRATIONS = {};

  function given(v) { return v !== "" && v != null && isFinite(Number(v)); }
  function n(v) { return given(v) ? Math.max(0, Number(v)) : 0; }

  // Made-up example that matches the FIRE while renting guide: $2,000 rent,
  // $36,000 of other spending, a similar home worth $450,000, a $1,400 rental
  // somewhere cheaper.
  function sample() {
    return { age: 35, planAge: 95, portfolio: 150000, savings: 30000,
      rentMonthly: 2000, otherSpending: 36000, excessPct: 1,
      returnPct: 6, inflationPct: 2.5, swrPct: 4,
      newRentMonthly: 1400, moveAge: "",
      homePrice: 450000, ownerCosts: 11500 };
  }
  function blank() {
    return { age: "", planAge: 95, portfolio: "", savings: "",
      rentMonthly: "", otherSpending: "", excessPct: 1,
      returnPct: 6, inflationPct: 2.5, swrPct: 4,
      newRentMonthly: "", moveAge: "",
      homePrice: "", ownerCosts: "" };
  }
  function normalize(d) {
    var out = blank();
    Object.keys(out).forEach(function (k) {
      if (d && Object.prototype.hasOwnProperty.call(d, k)) out[k] = given(d[k]) ? Number(d[k]) : "";
    });
    return out;
  }

  function realReturn(x) { return (1 + n(x.returnPct) / 100) / (1 + n(x.inflationPct) / 100) - 1; }
  function swr(x) { return n(x.swrPct) > 0 ? n(x.swrPct) / 100 : 0.04; }
  function hasMove(x) { return given(x.newRentMonthly) && n(x.newRentMonthly) !== n(x.rentMonthly); }

  // The page holds results until these are filled in.
  function problem(x) {
    if (!given(x.age) || !given(x.planAge) || n(x.age) <= 0 || n(x.planAge) <= n(x.age)) return "ages";
    if (!given(x.rentMonthly)) return "rent";
    if (hasMove(x) && given(x.moveAge) && (n(x.moveAge) < n(x.age) || n(x.moveAge) > n(x.planAge))) return "moveAge";
    return null;
  }

  /* One plan, retiring at retireAge (no saving from that age on).
     opts.excess: rent growth above inflation, in % a year (0 = keeps pace).
     opts.move: true to move to the cheaper rent, at x.moveAge or, if that's blank, at retirement. */
  function run(x, opts, retireAge) {
    var age0 = n(x.age), end = n(x.planAge), rr = realReturn(x), infl = 1 + n(x.inflationPct) / 100;
    var g = 1 + (opts.excess || 0) / 100;
    var rent0 = n(x.rentMonthly) * 12, other = n(x.otherSpending);
    var moveAge = opts.move ? (given(x.moveAge) ? n(x.moveAge) : retireAge) : null;
    var newRent = n(x.newRentMonthly) * 12;
    var P = n(x.portfolio), rows = [], depletedAge = null;
    for (var age = age0, t = 0; age <= end; age++, t++) {
      var moved = moveAge !== null && age >= moveAge;
      var rent = (moved ? newRent : rent0) * Math.pow(g, t);
      var spending = other + rent;
      var retired = age >= retireAge;
      var start = P, saved = 0, withdrawal = 0;
      if (!retired) {
        // Saved at the end of the year, so a year's inflation has passed (as in the FIRE on Rent calculator).
        saved = (n(x.savings) - (rent - rent0)) / infl;
        P = P * (1 + rr) + saved;
      } else {
        withdrawal = spending;
        P = (P - spending) * (1 + rr);
      }
      if (P < 0 && depletedAge === null) depletedAge = age;
      if (P < 0) P = 0;
      rows.push({ age: age, t: t, rent: rent, spending: spending, retired: retired, saved: saved,
        withdrawal: withdrawal, portfolioStart: start, portfolioEnd: P, moved: moved });
    }
    return { rows: rows, depletedAge: depletedAge };
  }

  // Savings needed at the start of retireAge to cover this plan's spending to the end.
  function neededAt(x, opts, retireAge) {
    var r = run(x, opts, retireAge), rr = realReturn(x), need = 0;
    r.rows.forEach(function (row) {
      if (row.retired) need += row.spending / Math.pow(1 + rr, row.age - retireAge);
    });
    return need;
  }

  function scenario(x, opts) {
    var age0 = n(x.age), end = n(x.planAge), fiAge = null, plan = null;
    for (var a = age0; a <= end; a++) {
      var r = run(x, opts, a);
      if (r.depletedAge === null) { fiAge = a; plan = r; break; }
    }
    if (!plan) plan = run(x, opts, end + 1);
    var out = { fiAge: fiAge, rows: plan.rows };
    if (fiAge !== null) {
      var row = plan.rows[fiAge - age0];
      out.savingsAtRetire = row.portfolioStart;
      out.firstYearSpending = row.spending;
      out.firstYearRent = row.rent;
      out.fiNumberAtRetire = row.spending / swr(x);
    }
    return out;
  }

  // Rent by year, in today's dollars, at these years from now.
  function rentPath(x, years) {
    var rent0 = n(x.rentMonthly) * 12, g = 1 + n(x.excessPct) / 100;
    return years.filter(function (y) { return n(x.age) + y <= n(x.planAge); }).map(function (y) {
      var rising = rent0 * Math.pow(g, y);
      return { years: y, age: n(x.age) + y, flat: rent0, rising: rising, extra: rising - rent0 };
    });
  }

  // Big ERN's rent-to-price test and the guide's renter vs paid-off owner table.
  function rentOrBuy(x) {
    if (!(n(x.homePrice) > 0)) return null;
    var rent = n(x.rentMonthly) * 12, other = n(x.otherSpending), w = swr(x);
    var ratio = rent / n(x.homePrice);
    // "Around 5% or lower" and "around 10% or higher", as the guide puts it.
    var zone = ratio <= 0.055 ? "rent" : ratio >= 0.095 ? "buy" : "middle";
    var renter = { housing: rent, other: other, spending: rent + other };
    renter.invested = renter.spending / w; renter.equity = 0; renter.total = renter.invested;
    var owner = { housing: n(x.ownerCosts), other: other, spending: n(x.ownerCosts) + other };
    owner.invested = owner.spending / w; owner.equity = n(x.homePrice); owner.total = owner.invested + owner.equity;
    return { ratio: ratio, zone: zone, renter: renter, owner: owner,
      moreInvested: renter.invested - owner.invested, lessTotal: owner.total - renter.total,
      ownerCostsGiven: given(x.ownerCosts) };
  }

  function analyze(x) {
    var p = problem(x);
    if (p) return { problem: p };
    var w = swr(x), spendNow = n(x.rentMonthly) * 12 + n(x.otherSpending);
    var flat = scenario(x, { excess: 0 });
    var rising = scenario(x, { excess: n(x.excessPct) });
    var move = hasMove(x) ? scenario(x, { excess: n(x.excessPct), move: true }) : null;
    var res = {
      problem: null, realReturn: realReturn(x), swr: w,
      spendNow: spendNow, fiNumberNow: spendNow / w,
      flat: flat, rising: rising, move: move,
      yearsLater: flat.fiAge !== null && rising.fiAge !== null ? rising.fiAge - flat.fiAge : null,
      rentTable: rentPath(x, [0, 10, 20, 30, 40]),
      buy: rentOrBuy(x)
    };
    // To keep the keeps-pace retirement age with rent rising faster: savings still missing at that age.
    if (flat.fiAge !== null && n(x.excessPct) > 0) {
      var at = flat.fiAge, rrun = run(x, { excess: n(x.excessPct) }, at);
      var have = rrun.rows[at - n(x.age)].portfolioStart;
      res.cushion = { age: at, needed: neededAt(x, { excess: n(x.excessPct) }, at), have: have };
      res.cushion.short = Math.max(0, res.cushion.needed - have);
    }
    if (move) {
      var cut = (n(x.rentMonthly) - n(x.newRentMonthly)) * 12;
      res.moveCut = { yearly: cut, fiNumber: cut / w, atRetire: !given(x.moveAge), moveAge: given(x.moveAge) ? n(x.moveAge) : null };
    }
    return res;
  }

  var api = { TOOL: TOOL, SCHEMA_VERSION: SCHEMA_VERSION, MIGRATIONS: MIGRATIONS, sample: sample, blank: blank,
    normalize: normalize, analyze: analyze, run: run, neededAt: neededAt, rentOrBuy: rentOrBuy, realReturn: realReturn };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RenterCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
