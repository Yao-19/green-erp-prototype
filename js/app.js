/* ==========================================================================
   Green ERP — Sunlit Warm Workbench Controller
   Real UI/UX components integrated from:
   - FAJR (fangdesigner.com/fajr): Warm sunlit surfaces, rounded-cap donut, capsule meters
   - AIMRAN Library (library.aimran.es): Hover pill navbar, clean stat cards, gliding toolbar tooltip, animated status toggle, stacked toasts
   - Transitions.dev (transitions.dev): Number subtle change, sliding tabs, grid accordion, origin-aware menu dropdown
   ========================================================================== */
(function (global) {
  "use strict";

  var BASE = global.GREEN_ERP_DATA;
  var CALC = global.GreenErpCalc;
  var MAP = global.GreenErpMap;

  function deepClonePricing(p) {
    return {
      self: Object.assign({}, p.self),
      outsource_ltl: Object.assign({}, p.outsource_ltl),
      outsource_charter: Object.assign({}, p.outsource_charter)
    };
  }

  function cloneOrders(list) {
    return list.map(function (o, idx) {
      return Object.assign({ selected: true, seq: idx + 1 }, o);
    });
  }

  var params = new URLSearchParams(global.location.search);
  var stageParam = parseInt(params.get("stage"), 10);
  var initialStage = (!isNaN(stageParam) && stageParam >= 1 && stageParam <= 4) ? stageParam : 1;

  var state = {
    stage: initialStage,
    depot: BASE.depot || "五股倉",
    depotCoords: Object.assign({}, BASE.depotCoords || { lat: 25.0672, lng: 121.4526 }),
    weightStandard: BASE.defaultWeightStandard || "eu_road",
    carbonStandard: BASE.defaultCarbonStandard || "defra_2024",
    modeOverride: null,
    ltlOrderIds: [],
    preOptSnapshot: null,
    pricing: deepClonePricing(BASE.defaultPricing),
    orders: cloneOrders(BASE.orders),
    sourceLabel: "德麥 113 年財報基準",
    selectedOrderId: "F",
    stage3ChartTab: "unloading", // "unloading" | "margin"
    csvMenuOpen: false,
    mapOpen: false,
    mapTarget: "B", // "depot" | order.id
    mapFitNext: true,
    routeGeometry: null,
    distanceMode: "matrix", // "matrix" | "osrm" | "estimated" | "routing"
    tableExpanded: {
      stage1: false,
      stage3: false
    },
    accOpen: {
      dataSources: false,
      routeDetail: false,
      pricingEditor: false,
      legBreakdown: false,
      batchAudit: false
    },
    errorMsg: ""
  };

  // Track previous rendered KPI strings for Transitions.dev Number Subtle Change
  var prevNumMap = {};
  var prevValMap = {};

  // ========================================================================
  // Helpers & Icons
  // ========================================================================

  function fmt0(v) { return Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 }); }
  function fmt1(v) { return Number(v).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function fmt3(v) { return Number(v).toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 }); }
  function sfmt1(v) { var n = Number(v); return (n >= 0 ? "+" : "-") + fmt1(Math.abs(n)); }
  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function icon(name, size) {
    var s = size || 16;
    var p = {
      leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
      upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
      arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
      chevronDown: '<polyline points="6 9 12 15 18 9"/>',
      up: '<polyline points="18 15 12 9 6 15"/>',
      down: '<polyline points="6 9 12 15 18 9"/>',
      printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
      rotate: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
      alert: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
      mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
      search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
      external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
      sparkle: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>'
    };
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0">' + (p[name] || "") + "</svg>";
  }

  // AIMRAN Stacked Toasts (uv-toast-stack, max 3 visible with depth scale)
  function pushToast(msg) {
    var stack = document.getElementById("toastStack");
    if (!stack) return;
    var item = document.createElement("div");
    item.className = "toast-item";
    item.textContent = msg;
    stack.insertBefore(item, stack.firstChild);

    while (stack.children.length > 3) {
      stack.removeChild(stack.lastChild);
    }
    Array.prototype.forEach.call(stack.children, function (el, idx) {
      el.style.setProperty("--i", String(idx));
    });

    setTimeout(function () {
      item.classList.add("is-leaving");
      setTimeout(function () {
        if (item.parentNode === stack) stack.removeChild(item);
        Array.prototype.forEach.call(stack.children, function (el, idx) {
          el.style.setProperty("--i", String(idx));
        });
      }, 260);
    }, 2400);
  }

  // Transitions.dev Number Subtle Change (only animate changed digits)
  function renderAnimatedNum(key, text, rawNum) {
    var prevText = prevNumMap[key];
    var prevVal = prevValMap[key];
    prevNumMap[key] = text;
    prevValMap[key] = rawNum;

    if (!prevText || prevText === text) {
      return esc(text);
    }
    var dir = (typeof rawNum === "number" && typeof prevVal === "number" && rawNum < prevVal) ? -1 : 1;
    var maxLen = Math.max(prevText.length, text.length);
    var oldPad = prevText.padStart(maxLen, " ");
    var newPad = text.padStart(maxLen, " ");
    var out = "";

    for (var i = 0; i < maxLen; i++) {
      var oc = oldPad[i];
      var nc = newPad[i];
      if (oc === nc) {
        if (nc !== " ") out += esc(nc);
      } else {
        if (nc === " ") continue;
        out += '<span class="t-subtle-slot is-animating" style="--subtle-dir:' + dir + '">' +
          '<span class="t-subtle-old" aria-hidden="true">' + esc(oc === " " ? "" : oc) + "</span>" +
          '<span class="t-subtle-new">' + esc(nc) + "</span></span>";
      }
    }
    return out;
  }

  function getSortedOrders() {
    return state.orders.slice().sort(function (a, b) {
      return (a.seq || 0) - (b.seq || 0);
    });
  }

  function computeResult() {
    var selected = state.orders.filter(function (o) { return o.selected !== false; });
    if (selected.length === 0) {
      return { ok: false, reason: "empty", message: "尚未勾選任何訂單，請至少勾選 1 筆以啟動試算。" };
    }
    try {
      var res = CALC.allocateTrip({
        orders: state.orders,
        depot: state.depot,
        distanceMatrix: BASE.distanceMatrix,
        weightStandard: state.weightStandard,
        carbonStandard: state.carbonStandard,
        pricing: state.pricing,
        modeOverride: state.modeOverride,
        ltlOrderIds: state.ltlOrderIds
      });
      var exists = res.orders.some(function (o) { return o.id === state.selectedOrderId; });
      if (!exists) {
        var firstLoss = res.orders.find(function (o) { return o.isLoss; });
        state.selectedOrderId = firstLoss ? firstLoss.id : res.orders[res.orders.length - 1].id;
      }
      return { ok: true, data: res };
    } catch (err) {
      return { ok: false, reason: "error", message: err && err.message ? err.message : "試算失敗。" };
    }
  }

  // ========================================================================
  // CSV Import / Export
  // ========================================================================

  function downloadCsv(filename, content) {
    var blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function exportAllocationCsv(res) {
    var rows = ["訂單,目的地,順序,實重_kg,材積_CBM,計費重_kg,累計距_km,原毛利,分攤運費,真實淨利,碳排_kgCO2e,方案,重量標準,碳排標準"];
    res.orders.forEach(function (o) {
      rows.push([
        o.id, o.stop, o.seq, o.w_kg, o.vol.toFixed(1), o.cw_kg.toFixed(1),
        o.cum_km.toFixed(1), o.gross, o.allocatedCost.toFixed(1), o.netProfit.toFixed(1),
        o.co2e.toFixed(4), res.activeModeLabel, res.weightStandard.label, res.carbonStandard.key
      ].join(","));
    });
    downloadCsv("GreenERP_逐段動態拆帳與碳排.csv", rows.join("\n"));
    pushToast("已匯出逐段拆帳 CSV");
  }

  function exportWritebackCsv(res) {
    var rows = ["訂單,目的地,原毛利,分攤運費,真實淨利,狀態,碳排_kgCO2e,憑證編號"];
    res.orders.forEach(function (o) {
      rows.push([
        o.id, o.stop, o.gross, o.allocatedCost.toFixed(1), o.netProfit.toFixed(1),
        o.isLoss ? "隱藏虧損" : "正向獲利",
        o.co2e.toFixed(4), "GERP-" + BASE.stockCode + "-2026-ORDER-" + o.id
      ].join(","));
    });
    downloadCsv("GreenERP_毛利回寫與ISO14083憑證.csv", rows.join("\n"));
    pushToast("已匯出 ERP 回寫 CSV");
  }

  function handleCsvText(text, label) {
    try {
      var parsed = CALC.parseOrdersCsv(text);
      state.orders = parsed;
      state.sourceLabel = label || ("自訂 " + parsed.length + " 筆");
      state.errorMsg = "";
      state.modeOverride = null;
      state.csvMenuOpen = false;
      render();
      pushToast("已匯入並重算：" + state.sourceLabel);
    } catch (err) {
      state.errorMsg = err && err.message ? err.message : "CSV 格式不符。";
      state.csvMenuOpen = false;
      render();
    }
  }

  // ========================================================================
  // FAJR Thick Rounded-Cap Segmented Donut Chart (Stage 03)
  // ========================================================================

  function buildFajrDonutCard(res) {
    var palette = [
      "var(--series-1)", "var(--series-4)", "var(--series-3)",
      "var(--series-5)", "var(--series-2)", "var(--series-6)"
    ];
    var orders = res.orders;
    var total = res.totals.total_cost;
    var r = 74;
    var cx = 105;
    var cy = 105;
    var circ = 2 * Math.PI * r;
    var gap = orders.length > 1 ? 14 : 0;

    var offset = 0;
    var arcs = "";
    var legendHtml = "";

    // Sort legend descending by allocated cost so biggest cost drivers stand out immediately
    var colorById = {};
    orders.forEach(function (o, idx) {
      colorById[o.id] = o.isLoss ? (idx === orders.length - 1 ? "var(--crimson)" : "var(--amber)") : palette[idx % 4];
    });

    orders.forEach(function (o) {
      var share = total > 0 ? o.allocatedCost / total : 0;
      var rawLen = share * circ;
      var drawLen = Math.max(4, rawLen - gap);
      var strokeColor = colorById[o.id];
      arcs += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + strokeColor + '" stroke-width="22" stroke-linecap="round" ' +
        'stroke-dasharray="' + drawLen.toFixed(2) + " " + (circ - drawLen).toFixed(2) + '" ' +
        'stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + " " + cy + ')"/>';
      offset += rawLen;
    });

    orders.slice().sort(function (a, b) { return b.allocatedCost - a.allocatedCost; }).forEach(function (o) {
      var pct = (o.costShare * 100).toFixed(1);
      legendHtml += '<button type="button" class="donut-leg-item" data-jump-order="' + esc(o.id) + '">' +
        '<span class="donut-leg-left"><i class="donut-swatch" style="background:' + colorById[o.id] + '"></i>' + esc(o.id + " · " + o.stop) + "</span>" +
        '<span class="donut-leg-right">$' + fmt0(o.allocatedCost) + ' <span style="color:var(--ink-muted);font-weight:500;">(' + pct + "%)</span></span>" +
        "</button>";
    });

    return '<section class="card">' +
      '<div class="card-head" style="margin-bottom:10px;"><div><h2 class="card-title">整趟運費分攤占比</h2><div class="card-sub">一眼看清各單分擔比例（點圖例直達憑證）</div></div></div>' +
      '<div class="donut-wrap">' +
      '<div class="donut-svg-box">' +
      '<svg viewBox="0 0 210 210" role="img" aria-label="整趟運費分攤環狀圖">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--bg-subtle)" stroke-width="22"/>' +
      arcs + "</svg>" +
      '<div class="donut-center"><span class="donut-center-k">總分攤運費</span><span class="donut-center-v">$' + fmt0(total) + "</span></div>" +
      "</div>" +
      '<div class="donut-legend">' + legendHtml + "</div>" +
      "</div></section>";
  }

  // ========================================================================
  // Shared Transitions.dev Grid Accordion Builder
  // ========================================================================

  function renderAccordion(key, title, metaText, innerHtml, extraClass) {
    var isOpen = !!state.accOpen[key];
    return '<div class="t-acc' + (extraClass ? " " + extraClass : "") + '" data-acc="' + key + '" data-open="' + (isOpen ? "true" : "false") + '">' +
      '<button type="button" class="t-acc-trigger" data-acc-toggle="' + key + '" aria-expanded="' + (isOpen ? "true" : "false") + '">' +
      '<span class="t-acc-title">' + esc(title) + "</span>" +
      '<span class="t-acc-meta"><span>' + esc(metaText) + '</span><span class="t-acc-chevron">' + icon("chevronDown", 17) + "</span></span>" +
      "</button>" +
      '<div class="t-acc-panel"><div class="t-acc-inner"><div class="t-acc-content">' + innerHtml + "</div></div></div>" +
      "</div>";
  }

  // ========================================================================
  // 1. Header — AIMRAN Cursor-Following Pill Navbar (No Checkmarks!)
  // ========================================================================

  function renderHeader() {
    var navs = [
      { id: 1, code: "01", label: "訂單池" },
      { id: 2, code: "02", label: "運費比價" },
      { id: 3, code: "03", label: "拆帳與碳排" },
      { id: 4, code: "04", label: "毛利與憑證" }
    ];

    var itemsHtml = navs.map(function (n) {
      var act = state.stage === n.id;
      return '<button type="button" class="hp-item" data-stage="' + n.id + '"' + (act ? ' aria-current="page"' : "") + '>' +
        '<span class="hp-idx">' + n.code + "</span><span>" + n.label + "</span></button>";
    }).join("");

    return '<header class="app-header">' +
      '<div class="header-inner">' +
      '<button type="button" class="brand-btn" id="brandHomeBtn">' +
      '<span class="brand-mark">' + icon("leaf", 18) + "</span>" +
      '<span><span class="brand-name" style="display:block;">Green ERP</span><span class="brand-sub" style="display:block;">' + esc(BASE.company.replace("股份有限公司", "") + " · " + state.depot) + "</span></span>" +
      "</button>" +
      '<nav class="hp-nav" aria-label="系統模組導覽"><div class="hp-list" id="hpNavList">' +
      '<span class="hp-pill" id="hpPill" aria-hidden="true"></span>' +
      itemsHtml +
      '<span class="hp-line" id="hpLine" aria-hidden="true"></span>' +
      "</div></nav>" +
      "</div></header>";
  }

  // ========================================================================
  // Stage 01 — 訂單池與人工併單（Clean Stat Cards + Origin Dropdown + Status Switch）
  // ========================================================================

  function renderStage1(outcome) {
    var sorted = getSortedOrders();
    var stdKey = state.weightStandard;
    var isFull = state.tableExpanded.stage1;
    var selCount = state.orders.filter(function (o) { return o.selected !== false; }).length;

    var totalCw = outcome.ok ? outcome.data.totals.total_cw_kg : 0;
    var totalW = outcome.ok ? outcome.data.totals.total_w_kg : 0;
    var tourKm = outcome.ok ? outcome.data.route.tour_km : 0;
    var rtKm = outcome.ok ? outcome.data.route.roundtrip_km : 0;

    var stdTabs = [
      { k: "eu_road", lbl: "÷3000" },
      { k: "intl_road", lbl: "÷5000" },
      { k: "iata_air", lbl: "÷6000" }
    ].map(function (t) {
      return '<button type="button" class="t-tab' + (stdKey === t.k ? " is-active" : "") + '" data-weight-std="' + t.k + '" aria-pressed="' + (stdKey === t.k ? "true" : "false") + '">' + t.lbl + "</button>";
    }).join("");

    var alertHtml = "";
    if (state.errorMsg) {
      alertHtml = '<div class="alert-bar" role="alert"><span>' + icon("alert", 16) + " " + esc(state.errorMsg) + '</span><button type="button" class="btn" id="dismissErrBtn">恢復基準</button></div>';
    } else if (!outcome.ok && outcome.reason === "empty") {
      alertHtml = '<div class="alert-bar" role="alert"><span>' + esc(outcome.message) + '</span><button type="button" class="btn btn-primary" id="selectAllBtn">一鍵全選</button></div>';
    }

    var knownStops = Object.keys(BASE.distanceMatrix || {}).filter(function (k) { return k !== BASE.depot; });
    var datalistHtml = '<datalist id="knownStopsList">' +
      knownStops.map(function (st) { return '<option value="' + esc(st) + '"></option>'; }).join("") +
      "</datalist>";

    var rowsHtml = sorted.map(function (o, idx) {
      var cw = CALC.computeChargeableWeight(o.w_kg, o.vol, stdKey);
      var isVol = cw.dominantDim === "volumetric";
      var isSel = o.selected !== false;
      var dimBadge = isVol ? '<span class="badge badge-amber">材積重</span>' : '<span class="badge">實重</span>';
      var inMatrix = Boolean(BASE.distanceMatrix && BASE.distanceMatrix[o.stop]);
      var itemDesc = o.item
        ? (esc(o.item) + " × " + o.qty + " · 銷貨 $" + fmt0(o.salesAmount) + " × 32.36%")
        : (inMatrix ? esc(o.district || "內建 7×7 矩陣站點") : '<span style="color:var(--amber-ink);font-weight:600;">自訂地圖站點</span>');
      var isMapTarget = state.mapOpen && state.mapTarget === o.id;

      var extraCols = isFull
        ? "<td>" + o.vol.toFixed(1) + "</td>" +
          "<td>" + fmt1(cw.vol_w_kg) + "</td>" +
          '<td><input type="number" min="0" step="0.1" class="inline-input" data-order-override="leg_km_override" data-oid="' + esc(o.id) + '" value="' + (o.leg_km_override > 0 ? o.leg_km_override : "") + '" placeholder="自動" aria-label="段距覆寫" /></td>' +
          '<td><input type="number" min="0" step="10" class="inline-input" data-order-override="ltlQuoteOverride" data-oid="' + esc(o.id) + '" value="' + (typeof o.ltlQuoteOverride === "number" ? o.ltlQuoteOverride : "") + '" placeholder="公式" aria-label="零擔實報價" /></td>'
        : "";

      return '<tr class="' + (isSel ? "" : "is-off") + '">' +
        '<td class="col-center"><input type="checkbox" class="order-cb" data-toggle-order="' + esc(o.id) + '"' + (isSel ? " checked" : "") + ' aria-label="勾選訂單 ' + esc(o.id) + '" /></td>' +
        '<td class="col-center"><div class="seq-box">' +
        '<span class="seq-n">' + (idx + 1) + "</span>" +
        '<button type="button" class="btn btn-icon" data-move-order="' + esc(o.id) + '" data-dir="-1"' + (idx === 0 ? " disabled" : "") + ' aria-label="往前一站">' + icon("up", 13) + "</button>" +
        '<button type="button" class="btn btn-icon" data-move-order="' + esc(o.id) + '" data-dir="1"' + (idx === sorted.length - 1 ? " disabled" : "") + ' aria-label="往後一站">' + icon("down", 13) + "</button>" +
        "</div></td>" +
        '<td class="col-left"><div class="stop-edit-wrap"><span class="order-id-pill">' + esc(o.id) + '</span><input type="text" class="stop-input" list="knownStopsList" data-edit-stop="' + esc(o.id) + '" value="' + esc(o.stop) + '" aria-label="編輯訂單 ' + esc(o.id) + ' 目的地地點" title="點擊即可手動修改地點名稱" /><button type="button" class="pin-row-btn' + (isMapTarget ? " is-active" : "") + '" data-pick-map-target="' + esc(o.id) + '" aria-label="在地圖上點選訂單 ' + esc(o.id) + ' 地點" title="在地圖上改這站地點">' + icon("mapPin", 15) + '</button></div><span class="cell-sub" style="padding-left:31px;">' + itemDesc + "</span></td>" +
        '<td><span class="cell-main">' + fmt1(cw.cw_kg) + ' kg</span><span class="cell-sub">實重 ' + fmt0(o.w_kg) + " kg · " + dimBadge + "</span></td>" +
        '<td><input type="number" min="0.1" step="0.1" class="inline-clean-num" data-edit-field="direct_km" data-oid="' + esc(o.id) + '" value="' + o.direct_km.toFixed(1) + '" aria-label="編輯訂單 ' + esc(o.id) + ' 直送距離" title="點擊修改直送距離 (km)" /> km</td>' +
        '<td>$<input type="number" min="0" step="10" class="inline-clean-num" data-edit-field="gross" data-oid="' + esc(o.id) + '" value="' + Math.round(o.gross) + '" aria-label="編輯訂單 ' + esc(o.id) + ' 原毛利" title="點擊修改原毛利 (元)" /></td>' +
        extraCols +
        "</tr>";
    }).join("");

    var extraTh = isFull ? "<th>材積 (CBM)</th><th>材積重 (kg)</th><th>段距覆寫</th><th>零擔報價</th>" : "";

    // Address-Driven Map & Route Viewer Panel (Zero click-to-move, zero drag pins, zero preset chips)
    var mapPanelHtml = "";
    if (state.mapOpen) {
      var targetBtns = '<button type="button" class="map-target-btn' + (state.mapTarget === "depot" ? " is-active" : "") + '" data-set-map-target="depot">起點：' + esc(state.depot) + "</button>" +
        sorted.map(function (o, idx) {
          return '<button type="button" class="map-target-btn' + (state.mapTarget === o.id ? " is-active" : "") + '" data-set-map-target="' + esc(o.id) + '">' + (idx + 1) + " · " + esc(o.id + " " + o.stop.replace("車站", "")) + "</button>";
        }).join("");

      var activeTargetName = state.mapTarget === "depot"
        ? ("起點「" + state.depot + "」")
        : (function () {
            var hit = state.orders.find(function (x) { return x.id === state.mapTarget; });
            return hit ? ("訂單 " + hit.id + "「" + hit.stop + "」") : "選中站點";
          })();

      var distBadge = state.distanceMode === "osrm"
        ? '<span class="badge badge-forest"><span class="dot"></span>OSRM 真實道路路線</span>'
        : (state.distanceMode === "routing"
            ? '<span class="badge badge-amber">道路路線計算中…</span>'
            : (state.distanceMode === "estimated"
                ? '<span class="badge badge-amber">離線道路估距 (×1.30)</span>'
                : '<span class="badge badge-forest">Google Maps 實測矩陣</span>'));

      var gmapsUrl = MAP
        ? MAP.buildGoogleMapsUrl(state.depotCoords, sorted.filter(function (o) { return o.selected !== false; }))
        : "https://www.google.com/maps";

      mapPanelHtml = '<section class="map-panel" aria-label="地址搜尋與路線地圖">' +
        '<div class="map-top-row">' +
        '<div class="map-target-bar">' + targetBtns + "</div>" +
        '<form class="map-search-form" id="mapSearchForm">' +
        '<input type="text" id="mapSearchInput" class="map-search-input" placeholder="輸入 ' + esc(activeTargetName) + ' 的台灣地址或地標（如：新北市新莊區中正路）" />' +
        '<button type="submit" class="btn btn-primary">' + icon("search", 14) + " 定位路線</button>" +
        "</form>" +
        "</div>" +
        '<div id="interactiveMapCanvas" class="map-canvas"></div>' +
        '<div class="map-foot-row">' +
        '<span style="font-size:13px;color:var(--ink-secondary);">圖資：臺灣通用電子地圖（免 API Key）｜輸入地址後自動定位並依實際道路更新送貨距離</span>' +
        '<div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">' + distBadge +
        '<button type="button" class="btn" id="recalcRoadBtn" style="min-height:34px;padding:4px 11px;font-size:13px;">重算道路路線</button>' +
        '<a class="btn btn-forest" href="' + esc(gmapsUrl) + '" target="_blank" rel="noopener noreferrer" style="min-height:34px;padding:4px 12px;font-size:13px;text-decoration:none;">' + icon("external", 14) + " 在 Google Maps 開啟路線</a>" +
        "</div></div></section>";
    }

    // Transparent Data Sources Accordion (100% verifiable public data trail)
    var sourcesTableHtml = '<div class="table-wrap"><table class="data-table"><thead><tr><th class="col-left">數據項目</th><th class="col-left">公開依據與數值來源</th><th class="col-left">系統套用公式</th></tr></thead><tbody>' +
      (BASE.dataSources || []).map(function (s) {
        return '<tr><td class="col-left"><span class="cell-main">' + esc(s.category) + '</span></td><td class="col-left" style="font-size:var(--text-sm);">' + esc(s.detail) + '</td><td class="col-left" style="font-size:var(--text-sm);color:var(--ink-secondary);">' + esc(s.usage) + "</td></tr>";
      }).join("") +
      "</tbody></table></div>";

    return '<div class="stage-wrap">' +
      '<div class="page-bar">' +
      '<div class="page-bar-left"><h1 class="page-title">訂單池與人工併單</h1><span class="page-hint">輸入地址檢視地圖路線、調整順序與國際計費重標準</span></div>' +
      '<div class="page-bar-actions">' +
      '<button type="button" class="btn' + (state.mapOpen ? " btn-map-active" : "") + '" id="toggleMapBtn" aria-expanded="' + (state.mapOpen ? "true" : "false") + '">' + icon("mapPin", 15) + (state.mapOpen ? " 收合地圖" : " 地圖與路線") + "</button>" +
      // Origin-aware Menu Dropdown (Replaces duplicate import bar!)
      '<div class="menu-wrap" id="csvMenuWrap">' +
      '<button type="button" class="btn" id="csvMenuBtn" aria-expanded="' + (state.csvMenuOpen ? "true" : "false") + '">' + icon("upload", 15) + " 匯入 CSV</button>" +
      '<div class="menu-popover' + (state.csvMenuOpen ? " is-open" : "") + '" id="csvPopover" role="dialog" aria-label="CSV 匯入選單">' +
      '<div class="dropzone-mini" id="csvDropzone">' +
      icon("upload", 20) +
      '<div style="font-size:var(--text-sm);font-weight:700;">拖放 ERP 訂單 CSV 至此</div>' +
      '<label class="btn btn-primary" style="cursor:pointer;">選擇檔案<input type="file" id="csvFileInput" accept=".csv,text/csv" hidden /></label>' +
      "</div>" +
      '<div class="menu-actions-col">' +
      '<button type="button" class="menu-item-btn" id="downloadTplBtn"><span>下載標準 CSV 範本</span>' + icon("download", 14) + "</button>" +
      '<button type="button" class="menu-item-btn" id="restoreBaselineBtn"><span>載入德麥 113 年真實基準 6 筆</span>' + icon("rotate", 14) + "</button>" +
      '<button type="button" class="menu-item-btn is-muted" id="testBadCsvBtn"><span>測試異常格式檢核</span>' + icon("alert", 14) + "</button>" +
      "</div></div></div>" +
      '<button type="button" class="btn btn-primary" data-stage="2"' + (outcome.ok ? "" : " disabled") + ">運費比價 " + icon("arrowRight", 15) + "</button>" +
      "</div></div>" +
      alertHtml +
      // Zone 1: AIMRAN Clean Stat Cards (Strictly 3 KPIs + Inline Weight Standard Sliding Tabs!)
      '<section class="stat-grid-3">' +
      '<div class="stat-card">' +
      '<div class="stat-head"><span class="stat-label">已勾選併單</span><span class="badge">' + esc(state.sourceLabel) + "</span></div>" +
      '<div class="stat-value-row"><div class="stat-value">' + renderAnimatedNum("s1_cnt", selCount + " / " + state.orders.length, selCount) + '<span class="stat-unit">筆</span></div></div>' +
      '<div class="stat-foot"><span>總實重 ' + fmt0(totalW) + " kg</span></div>" +
      "</div>" +
      '<div class="stat-card">' +
      '<div class="stat-head"><span class="stat-label">總計費重量</span>' +
      '<div class="t-tabs is-compact" data-sliding-tabs="weightStd"><span class="t-tabs-pill"></span>' + stdTabs + "</div>" +
      "</div>" +
      '<div class="stat-value-row"><div class="stat-value">' + (outcome.ok ? renderAnimatedNum("s1_cw", fmt1(totalCw), totalCw) : "—") + '<span class="stat-unit">kg</span></div></div>' +
      '<div class="stat-foot"><span>' + esc(CALC.WEIGHT_STANDARDS[stdKey].label) + "</span></div>" +
      "</div>" +
      '<div class="stat-card">' +
      '<div class="stat-head"><span class="stat-label">巡迴里程</span>' +
      '<label class="depot-inline-wrap"><span style="font-size:12px;color:var(--ink-muted);font-weight:600;">起點</span><input type="text" id="depotInput" class="depot-input" value="' + esc(state.depot) + '" aria-label="編輯出發倉庫地點" title="點擊修改出發地點" /><button type="button" class="pin-row-btn' + (state.mapOpen && state.mapTarget === "depot" ? " is-active" : "") + '" data-pick-map-target="depot" aria-label="在地圖上移動出發起點" title="在地圖上改出發起點">' + icon("mapPin", 14) + "</button></label>" +
      "</div>" +
      '<div class="stat-value-row"><div class="stat-value">' + (outcome.ok ? renderAnimatedNum("s1_km", fmt1(tourKm), tourKm) : "—") + '<span class="stat-unit">km</span></div></div>' +
      '<div class="stat-foot"><span>含空車回程 ' + (outcome.ok ? fmt1(rtKm) + " km" : "—") + "</span></div>" +
      "</div>" +
      "</section>" +
      mapPanelHtml +
      datalistHtml +
      // Zone 2: Order Table with AIMRAN Animated Written Status Switch
      '<section class="card">' +
      '<div class="card-head">' +
      '<div><h2 class="card-title">待出貨訂單清單</h2><div class="card-sub">地點、直送距與原毛利皆可直接輸入修改；點各列圖釘可開啟地圖地址定位與路線</div></div>' +
      '<label class="status-switch" title="切換表格顯示欄位數量">' +
      '<input type="checkbox" data-toggle-table="stage1"' + (isFull ? " checked" : "") + " />" +
      '<span class="sw-text-stack"><span class="sw-text-off">精簡 6 欄</span><span class="sw-text-on">完整 10 欄</span></span>' +
      '<span class="sw-track"><span class="sw-thumb"></span></span>' +
      "</label>" +
      "</div>" +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th class="col-center">併單</th><th class="col-center">順序</th><th class="col-left">訂單與站點（可改地點）</th><th>計費重 (CW)</th><th>直送距</th><th>原毛利</th>' +
      extraTh +
      "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div>" +
      "</section>" +
      renderAccordion("dataSources", "真實數據來源與毛利推算依據", "德麥 113 年毛利率 32.36% × 真實批發品項 × 公開運費與碳排標準", sourcesTableHtml) +
      "</div>";
  }

  // ========================================================================
  // Stage 02 — 三方運費比價（3 Decision Cards + FAJR Capsule Bars + Grid Accordions）
  // ========================================================================

  function renderStage2(outcome) {
    if (!outcome.ok) return renderFallback(outcome);
    var res = outcome.data;
    var comp = res.comparison;
    var route = res.route;
    var cfg = state.pricing;

    var modes = [
      {
        key: "self",
        title: "自己送貨（含回程）",
        cost: comp.self.totalCost,
        formula: "出車 $" + fmt0(comp.self.dispatchFixedFee) + " + 往返 " + fmt1(comp.self.billedKm) + " km × $" + comp.self.perKmRate
      },
      {
        key: "outsource_charter",
        title: "外包整趟包車",
        cost: comp.outsource_charter.totalCost,
        formula: comp.outsource_charter.isOverride
          ? "車行實報價（順向 " + fmt1(route.tour_km) + " km）"
          : ("行情 $" + fmt0(comp.outsource_charter.pricing.baseFee) + " + " + fmt1(route.tour_km) + " km × $" + comp.outsource_charter.pricing.perKm)
      },
      {
        key: "outsource_ltl",
        title: "外包逐單零擔",
        cost: comp.outsource_ltl.totalCost,
        formula: res.totals.orderCount + " 筆依計費重與直送距獨立計費"
      }
    ];

    // Compute Smart Route + Hybrid Split Profit-Maximization Plan
    var opt = CALC.optimizeTripPlan({
      orders: state.orders,
      depot: state.depot,
      depotCoords: state.depotCoords,
      distanceMatrix: BASE.distanceMatrix,
      weightStandard: state.weightStandard,
      carbonStandard: state.carbonStandard,
      pricing: state.pricing,
      modeOverride: state.modeOverride,
      ltlOrderIds: state.ltlOrderIds
    });

    var optPlanLine = opt.best.ltlOrderIds.length > 0
      ? ("建議混合分流：自送順序「" + esc(state.depot) + " → " + esc(opt.best.orderedStops.join(" → ")) + "」；偏遠單「" + esc(opt.best.ltlStops.join("、")) + "」改派外包零擔")
      : (opt.best.mode === "outsource_ltl"
          ? "建議全數改派「外包逐單零擔」，總利潤最高"
          : ("建議最佳配送順序：「" + esc(state.depot) + " → " + esc(opt.best.orderedStops.join(" → ")) + " → 返倉」（往返 " + fmt1(opt.best.roundtripKm) + " km）"));

    var optLossSummary = opt.current.hiddenLossCount === 0 && opt.best.hiddenLossCount === 0
      ? "0 筆（全車正獲利）"
      : (opt.current.hiddenLossCount + " 筆 (-$" + fmt0(opt.current.hiddenLossSum) + ") → " + opt.best.hiddenLossCount + " 筆" + (opt.best.hiddenLossCount > 0 ? (" (-$" + fmt0(opt.best.hiddenLossSum) + ")") : "（虧損全消除）"));

    var optCardHtml = '<section class="opt-card" aria-label="智慧路線與分流利潤最大化建議">' +
      '<div class="opt-head">' +
      '<div>' +
      '<div class="opt-title">' + icon("sparkle", 18) + (opt.isAlreadyOptimal ? "目前已達智慧利潤最大化排程" : "智慧路程與分流最佳化（利潤最大化）") + "</div>" +
      '<div class="opt-desc">' + (opt.isAlreadyOptimal
        ? "系統已窮舉所有配送順序與自送／零擔混合分流組合，目前排程已是總淨利最高、虧損最少的最佳解。"
        : "系統自動比對全排列最短路徑（TSP）與「自送＋偏遠改派零擔」混合分流，找出能壓低運費、減少虧損且總淨利最高的配置。") + "</div>" +
      "</div>" +
      '<div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
      (state.preOptSnapshot ? '<button type="button" class="btn" id="undoOptBtn">' + icon("rotate", 14) + " 還原原排程</button>" : "") +
      (opt.isAlreadyOptimal
        ? '<span class="badge badge-forest"><span class="dot"></span>全域最佳解</span>'
        : '<button type="button" class="btn btn-forest" id="applyOptBtn">' + icon("sparkle", 15) + " 一鍵套用利潤最大化方案</button>") +
      "</div></div>" +
      '<div class="opt-metrics-3">' +
      '<div class="opt-metric"><div class="opt-metric-k">總運費變化</div><div class="opt-metric-v">$' + fmt1(opt.current.totalCost) + " → $" + fmt1(opt.best.totalCost) + (opt.costSaved > 0.5 ? (' <span class="txt-forest">(省 $' + fmt1(opt.costSaved) + ")</span>") : "") + "</div></div>" +
      '<div class="opt-metric"><div class="opt-metric-k">整趟總淨利</div><div class="opt-metric-v txt-forest">+$' + fmt1(opt.best.totalNet) + (opt.profitGain > 0.5 ? (" (+" + fmt1(opt.profitGain) + ")") : "") + "</div></div>" +
      '<div class="opt-metric"><div class="opt-metric-k">隱藏虧損改善</div><div class="opt-metric-v ' + (opt.best.hiddenLossCount === 0 ? "txt-forest" : "") + '">' + esc(optLossSummary) + "</div></div>" +
      "</div>" +
      '<div class="opt-route-line">' + optPlanLine + "</div>" +
      "</section>";

    var cardsHtml = modes.map(function (m) {
      var isAct = res.activeMode === m.key;
      var isBest = comp.cheapestMode === m.key;
      var diff = m.cost - comp.cheapestCost;
      var badge = isBest
        ? '<span class="badge badge-forest"><span class="dot"></span>最省推薦</span>'
        : (isAct ? '<span class="badge badge-amber">手動選用</span>' : "");
      var delta = isBest
        ? (m.key === "self" && comp.savingsVsCharter > 0
            ? ("較包車省 " + (comp.savingsPctVsCharter * 100).toFixed(1) + "% · 較零擔省 " + (comp.savingsPctVsLtl * 100).toFixed(1) + "%")
            : "本批最低總成本")
        : ("比最省多付 +$" + fmt0(diff));

      return '<button type="button" class="mode-card' + (isAct ? " is-active" : "") + '" data-select-mode="' + m.key + '" aria-pressed="' + (isAct ? "true" : "false") + '">' +
        '<div><div class="mode-top"><span class="mode-name">' + esc(m.title) + "</span>" + badge + "</div>" +
        '<div class="mode-price">NT$ ' + renderAnimatedNum("s2_" + m.key, fmt0(m.cost), m.cost) + "</div>" +
        '<div class="mode-delta">' + esc(delta) + "</div></div>" +
        '<div class="mode-formula">' + esc(m.formula) + "</div>" +
        "</button>";
    }).join("");

    // FAJR Capsule Bar Comparison (Clear 1-line meaning, zero repetition)
    var maxCost = modes.reduce(function (mx, m) { return Math.max(mx, m.cost); }, 1000);
    var capsuleHtml = modes.map(function (m) {
      var pct = Math.max(8, (m.cost / maxCost) * 100);
      var isAct = res.activeMode === m.key;
      var diff = m.cost - comp.cheapestCost;
      var ratioTxt = diff <= 0.01 ? "基準 1.0x" : ((m.cost / comp.cheapestCost).toFixed(1) + "x（+$" + fmt0(diff) + "）");
      return '<div class="capsule-row">' +
        '<div class="capsule-name">' + esc(m.title) + "</div>" +
        '<div class="capsule-track"><div class="capsule-fill' + (isAct ? " is-active" : "") + '" style="width:' + pct.toFixed(1) + '%"></div></div>' +
        '<div class="capsule-val">$' + fmt0(m.cost) + "<span>" + esc(ratioTxt) + "</span></div>" +
        "</div>";
    }).join("");

    // Route strip inside Accordion 1
    var routeHtml = '<div class="route-strip"><div class="route-stop is-depot">' + esc(route.depot) + "<small>出發</small></div>";
    route.legs.forEach(function (l) {
      routeHtml += '<div class="route-leg-arrow"><span>' + l.leg_km.toFixed(1) + ' km</span><span class="route-leg-line"></span></div>';
      routeHtml += '<div class="route-stop">' + esc(l.to) + "<small>卸 " + esc(l.unloadOrderIds.join("+")) + "</small></div>";
    });
    routeHtml += '<div class="route-leg-arrow"><span>回 ' + route.return_km.toFixed(1) + ' km</span><span class="route-leg-line"></span></div>';
    routeHtml += '<div class="route-stop is-depot">' + esc(route.depot) + "<small>空車返倉</small></div></div>";

    // Pricing editor inside Accordion 2
    var pricingHtml = '<div class="pricing-grid">' +
      '<div class="pricing-box"><h4>自己送貨（含回程）</h4>' +
      '<div class="field"><label for="pSelfFix">出車固定費 (元)</label><input id="pSelfFix" type="number" min="0" step="100" data-pricing="self.dispatchFixedFee" value="' + cfg.self.dispatchFixedFee + '" /></div>' +
      '<div class="field"><label for="pSelfKm">每公里費率 (元/km)</label><input id="pSelfKm" type="number" min="0" step="1" data-pricing="self.perKmRate" value="' + cfg.self.perKmRate + '" /></div></div>' +
      '<div class="pricing-box"><h4>外包整趟包車</h4>' +
      '<div class="field"><label for="pCharOv">車行實報價 (留空採公式)</label><input id="pCharOv" type="number" min="0" step="100" data-pricing="outsource_charter.quoteOverride" value="' + (cfg.outsource_charter.quoteOverride !== null ? cfg.outsource_charter.quoteOverride : "") + '" placeholder="公式估算" /></div>' +
      '<div class="field"><label for="pCharKm">行情里程單價 (元/km)</label><input id="pCharKm" type="number" min="0" step="5" data-pricing="outsource_charter.perKm" value="' + cfg.outsource_charter.perKm + '" /></div></div>' +
      '<div class="pricing-box"><h4>外包逐單零擔</h4>' +
      '<div class="field"><label for="pLtlBase">每單基本費 (元)</label><input id="pLtlBase" type="number" min="0" step="10" data-pricing="outsource_ltl.baseFee" value="' + cfg.outsource_ltl.baseFee + '" /></div>' +
      '<div class="field"><label for="pLtlKg">超重單價 (元/kg)</label><input id="pLtlKg" type="number" min="0" step="0.5" data-pricing="outsource_ltl.perKg" value="' + cfg.outsource_ltl.perKg + '" /></div></div>' +
      '</div><div style="margin-top:12px;display:flex;justify-content:flex-end;"><button type="button" class="btn" id="resetPricingBtn">' + icon("rotate", 14) + " 恢復行情預設</button></div>";

    return '<div class="stage-wrap">' +
      '<div class="page-bar">' +
      '<div class="page-bar-left"><h1 class="page-title">三方運費比價</h1><span class="page-hint">點擊卡片即可切換採用方案並即時連動後續拆帳</span></div>' +
      '<div class="page-bar-actions">' +
      (state.modeOverride ? '<button type="button" class="btn" id="resetAutoBtn">' + icon("rotate", 14) + " 恢復自動最省</button>" : "") +
      '<button type="button" class="btn" data-stage="1">' + icon("arrowLeft", 15) + " 訂單池</button>" +
      '<button type="button" class="btn btn-primary" data-stage="3">拆帳與碳排 ' + icon("arrowRight", 15) + "</button>" +
      "</div></div>" +
      '<section class="mode-grid-3" role="group" aria-label="三種出貨方案">' + cardsHtml + "</section>" +
      optCardHtml +
      '<section class="card">' +
      '<div class="card-head" style="margin-bottom:12px;"><div><h2 class="card-title">三方案總運費差距圖</h2><div class="card-sub">代表同一批 ' + res.totals.orderCount + " 筆訂單的總花費倍數：<strong>條柱越短越省錢</strong>，深綠為目前採用方案</div></div></div>" +
      '<div class="capsule-list">' + capsuleHtml + "</div>" +
      "</section>" +
      renderAccordion("routeDetail", "巡迴路線與各段里程", "順向 " + fmt1(route.tour_km) + " km · 含回程 " + fmt1(route.roundtrip_km) + " km", routeHtml) +
      renderAccordion("pricingEditor", "自訂企業合約費率與車行報價", "預設台灣市場行情，修改立即重算", pricingHtml) +
      "</div>";
  }

  // ========================================================================
  // Stage 03 — 逐段卸貨動態拆帳與碳排（FAJR Donut + Sliding-Tab Zero-Overlap Chart）
  // ========================================================================

  function renderStage3(outcome) {
    if (!outcome.ok) return renderFallback(outcome);
    var res = outcome.data;
    var tot = res.totals;
    var isFull = state.tableExpanded.stage3;
    var isLtl = res.activeMode === "outsource_ltl";
    var activeTab = state.stage3ChartTab;

    // Inline Carbon Standard sliding tabs inside KPI Card 2
    var carbonTabs = [
      { k: "defra_2024", lbl: "DEFRA" },
      { k: "glec_v3", lbl: "GLEC" }
    ].map(function (c) {
      return '<button type="button" class="t-tab' + (state.carbonStandard === c.k ? " is-active" : "") + '" data-carbon-std="' + c.k + '" aria-pressed="' + (state.carbonStandard === c.k ? "true" : "false") + '">' + c.lbl + "</button>";
    }).join("");

    // Right chart panel: Sliding Tabs (Unloading Weight Drop <-> Margin vs Cost)
    var chartTabs = [
      { k: "unloading", lbl: isLtl ? "各單零擔運費" : "逐段卸貨重量" },
      { k: "margin", lbl: "毛利 vs 運費" }
    ].map(function (t) {
      return '<button type="button" class="t-tab' + (activeTab === t.k ? " is-active" : "") + '" data-chart-tab="' + t.k + '" aria-pressed="' + (activeTab === t.k ? "true" : "false") + '">' + t.lbl + "</button>";
    }).join("");

    var rightChartBody = "";
    if (activeTab === "unloading") {
      if (isLtl) {
        var maxLtl = res.orders.reduce(function (m, o) { return Math.max(m, o.allocatedCost); }, 100);
        rightChartBody = '<div class="chart-caption-line"><strong>圖表說明：</strong>外包零擔不併車，各單依自身計費重與直送距獨立計費；酒紅表示運費超過毛利。</div>' +
          '<div class="track-rows">' +
          res.orders.map(function (o) {
            var pct = Math.max(6, (o.allocatedCost / maxLtl) * 100);
            return '<div class="leg-row">' +
              '<div class="leg-label">訂單 ' + esc(o.id + " · " + o.stop) + "<small>直送 " + o.direct_km.toFixed(1) + " km</small></div>" +
              '<div class="leg-bar-area"><div class="leg-track"><div class="capsule-fill ' + (o.isLoss ? "is-crimson" : "is-amber") + '" style="width:' + pct.toFixed(1) + '%"></div></div></div>' +
              '<div class="leg-cost-pill">$' + fmt0(o.allocatedCost) + "<small>" + (o.isLoss ? "轉虧損" : "正毛利") + "</small></div>" +
              "</div>";
          }).join("") + "</div>";
      } else {
        var maxCw = res.routeLegs[0] ? res.routeLegs[0].onboard_cw_kg : 1000;
        rightChartBody = '<div class="chart-caption-line"><strong>圖表說明：</strong>用來證明「隨卸貨動態調整重量」——每卸一站，黑色進度條（車上剩餘計費重）即遞減，右側暖橘塊為該段里程應分攤運費。</div>' +
          '<div class="track-rows">' +
          res.routeLegs.map(function (l) {
            var pct = Math.max(8, (l.onboard_cw_kg / maxCw) * 100);
            return '<div class="leg-row">' +
              '<div class="leg-label">段 ' + l.legIndex + " · " + esc(l.to.replace("車站", "")) + "<small>卸 " + esc(l.unloadOrderIds.join("+")) + " · " + l.leg_km.toFixed(1) + " km</small></div>" +
              '<div class="leg-bar-area">' +
              '<div class="leg-bar-meta"><span>在車 ' + l.onboardOrderIds.length + " 筆</span><span>" + fmt1(l.onboard_cw_kg) + " kg</span></div>" +
              '<div class="leg-track"><div class="leg-fill-weight" style="width:' + pct.toFixed(1) + '%"></div></div>' +
              "</div>" +
              '<div class="leg-cost-pill">$' + fmt0(l.legCost) + "<small>段費占比 " + (l.legCostShare * 100).toFixed(0) + "%</small></div>" +
              "</div>";
          }).join("") + "</div>";
      }
    } else {
      var maxMoney = res.orders.reduce(function (m, o) { return Math.max(m, o.gross, o.allocatedCost); }, 500);
      rightChartBody = '<div class="chart-caption-line"><strong>圖表說明：</strong>檢查每單毛利夠不夠付運費——上條為原始毛利、下條為分攤運費；運費超過毛利轉酒紅虧損（點擊列查憑證）。</div>' +
        '<div class="track-rows">' +
        res.orders.map(function (o) {
          var gp = Math.max(4, (o.gross / maxMoney) * 82);
          var cp = Math.max(4, (o.allocatedCost / maxMoney) * 82);
          return '<div class="margin-row' + (o.isLoss ? " is-loss" : "") + '" data-jump-order="' + esc(o.id) + '">' +
            '<div class="leg-label">訂單 ' + esc(o.id + " · " + o.stop.replace("車站", "")) + "<small>計費重 " + fmt0(o.cw_kg) + " kg</small></div>" +
            '<div class="dual-bars">' +
            '<div class="dual-bar-line"><div class="dual-bar-fill is-gross" style="width:' + gp.toFixed(1) + '%"></div><span class="dual-bar-val">毛利 $' + fmt0(o.gross) + "</span></div>" +
            '<div class="dual-bar-line"><div class="dual-bar-fill ' + (o.isLoss ? "is-loss" : "is-ok") + '" style="width:' + cp.toFixed(1) + '%"></div><span class="dual-bar-val">運費 $' + fmt1(o.allocatedCost) + "</span></div>" +
            "</div>" +
            '<div class="margin-net ' + (o.isLoss ? "txt-crimson" : "txt-forest") + '">' + sfmt1(o.netProfit) + " ›</div>" +
            "</div>";
        }).join("") +
        '</div><div class="chart-legend-inline">' +
        '<span class="legend-chip"><i class="donut-swatch" style="background:var(--oat)"></i>原始毛利</span>' +
        '<span class="legend-chip"><i class="donut-swatch" style="background:var(--forest)"></i>分攤運費（獲利）</span>' +
        '<span class="legend-chip"><i class="donut-swatch" style="background:var(--crimson)"></i>分攤運費（虧損）</span>' +
        "</div>";
    }

    // Scalable order table rows
    var rowsHtml = res.orders.map(function (o) {
      var netHtml = o.isLoss
        ? '<span class="badge badge-crimson"><span class="dot"></span>' + sfmt1(o.netProfit) + " 虧損</span>"
        : '<span class="txt-forest">' + sfmt1(o.netProfit) + "</span>";
      var extraCols = isFull
        ? "<td>" + fmt0(o.w_kg) + "</td><td>" + o.vol.toFixed(1) + "</td><td>" + o.cum_km.toFixed(1) + "</td><td>$" + fmt0(o.gross) + "</td><td>" + (o.costShare * 100).toFixed(1) + "%</td>"
        : "";
      var chTag = o.deliveryChannel === "outsource_ltl" && res.activeMode === "hybrid"
        ? ' <span class="badge badge-amber">零擔分流</span>'
        : "";
      return '<tr class="is-click' + (o.isLoss ? " is-loss" : "") + '" data-jump-order="' + esc(o.id) + '">' +
        '<td class="col-left"><span class="cell-main">訂單 ' + esc(o.id) + " · " + esc(o.stop) + chTag + "</span></td>" +
        "<td>" + fmt1(o.cw_kg) + "</td>" +
        "<td><strong>$" + fmt1(o.allocatedCost) + "</strong></td>" +
        "<td>" + fmt3(o.co2e) + "</td>" +
        "<td>" + netHtml + "</td>" +
        extraCols +
        "</tr>";
    }).join("");

    var extraTh = isFull ? "<th>實重 (kg)</th><th>材積</th><th>累計距</th><th>原毛利</th><th>占比</th>" : "";
    var extraFoot = isFull ? "<td>" + fmt0(tot.total_w_kg) + "</td><td>" + tot.total_vol_cbm.toFixed(1) + "</td><td>" + fmt1(tot.tour_km) + "</td><td>$" + fmt0(tot.total_gross) + "</td><td>100%</td>" : "";

    // Leg breakdown accordion content
    var legDetailHtml = '<div class="formula-bar code-id">運費：C_leg(j) = C_total × (d_j / D_tour) ， C_i = Σ [ C_leg(j) × CW_i / Σ(CW_onboard) ]<br/>碳排：E_i = (W_i / 1000) × D_cum,i × EF（物理實重逐段核算）</div>' +
      (isLtl
        ? '<p style="font-size:var(--text-sm);color:var(--ink-secondary);">目前為外包零擔模式，各單獨立計費與獨立核算碳排。</p>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th class="col-center">段</th><th class="col-left">起訖站點</th><th>段距</th><th class="col-left">在車訂單</th><th>在車實重(t)</th><th>在車計費重</th><th>段延噸公里</th><th>段運費</th><th>段碳排</th></tr></thead><tbody>' +
          res.routeLegs.map(function (l) {
            return "<tr><td class='col-center'>" + l.legIndex + "</td><td class='col-left'>" + esc(l.from + " → " + l.to) + "</td><td>" + l.leg_km.toFixed(1) + "</td><td class='col-left'>" + esc(l.onboardOrderIds.join(", ")) + "</td><td>" + l.onboard_w_ton.toFixed(3) + "</td><td>" + fmt1(l.onboard_cw_kg) + "</td><td>" + l.legTkm.toFixed(3) + "</td><td>$" + fmt1(l.legCost) + "</td><td>" + l.legCo2e.toFixed(4) + "</td></tr>";
          }).join("") + "</tbody></table></div>");

    return '<div class="stage-wrap">' +
      '<div class="page-bar">' +
      '<div class="page-bar-left"><h1 class="page-title">逐段動態拆帳與碳排</h1><span class="page-hint">' + esc(res.activeModeLabel) + " · 總和誤差 0.00</span></div>" +
      '<div class="page-bar-actions glide-bar" data-glide-bar>' +
      '<span class="glide-tt" aria-hidden="true"></span>' +
      '<button type="button" class="btn" id="exportAllocBtn" aria-label="匯出拆帳與碳排明細 CSV">' + icon("download", 15) + " 匯出 CSV</button>" +
      '<button type="button" class="btn btn-primary" data-stage="4" aria-label="檢視單筆毛利與 ISO 14083 憑證">毛利與憑證 ' + icon("arrowRight", 15) + "</button>" +
      "</div></div>" +
      // Zone 1: Rule-of-Three Clean Stat Cards (with inline DEFRA/GLEC sliding toggle!)
      '<section class="stat-grid-3">' +
      '<div class="stat-card">' +
      '<div class="stat-head"><span class="stat-label">總分攤運費</span><span class="badge">' + esc(res.weightStandard.label.split(" ")[0]) + "</span></div>" +
      '<div class="stat-value-row"><div class="stat-value">NT$ ' + renderAnimatedNum("s3_cost", fmt1(tot.total_cost), tot.total_cost) + "</div></div>" +
      '<div class="stat-foot"><span>' + esc(res.activeModeLabel) + "</span></div>" +
      "</div>" +
      '<div class="stat-card is-forest">' +
      '<div class="stat-head"><span class="stat-label">運輸段總碳排</span>' +
      '<div class="t-tabs is-compact" data-sliding-tabs="carbonStd"><span class="t-tabs-pill"></span>' + carbonTabs + "</div>" +
      "</div>" +
      '<div class="stat-value-row"><div class="stat-value">' + renderAnimatedNum("s3_co2", fmt3(tot.total_co2e), tot.total_co2e) + '<span class="stat-unit">kgCO₂e</span></div></div>' +
      '<div class="stat-foot"><span>' + fmt3(tot.total_tkm) + " t·km · 係數 " + res.carbonStandard.ef + "</span></div>" +
      "</div>" +
      '<div class="stat-card ' + (tot.hiddenLossCount > 0 ? "is-crimson" : "is-forest") + '">' +
      '<div class="stat-head"><span class="stat-label">隱藏虧損訂單</span><span class="badge ' + (tot.hiddenLossCount > 0 ? "badge-crimson" : "badge-forest") + '">' + (tot.hiddenLossCount > 0 ? "需調整定價" : "全數獲利") + "</span></div>" +
      '<div class="stat-value-row"><div class="stat-value">' + renderAnimatedNum("s3_loss", String(tot.hiddenLossCount), tot.hiddenLossCount) + '<span class="stat-unit">筆' + (tot.hiddenLossCount ? "（" + tot.lossOrderIds.join("、") + "）" : "") + "</span></div></div>" +
      '<div class="stat-foot"><span>' + (tot.hiddenLossCount ? ("合計實虧 -$" + fmt1(tot.hiddenLossSum)) : "總淨利 +$" + fmt1(tot.total_net)) + "</span></div>" +
      "</div>" +
      "</section>" +
      // Zone 2: FAJR Donut (Left) + Sliding-Tab Zero-Overlap Chart (Right)
      '<section class="analytics-split">' +
      buildFajrDonutCard(res) +
      '<div class="card">' +
      '<div class="card-head"><div><h2 class="card-title">' + (activeTab === "unloading" ? (isLtl ? "各單零擔運費" : "逐段卸貨動態載重與段費") : "各單原始毛利 vs. 分攤運費") + "</h2></div>" +
      '<div class="t-tabs" data-sliding-tabs="s3Chart"><span class="t-tabs-pill"></span>' + chartTabs + "</div>" +
      "</div>" +
      rightChartBody +
      "</div></section>" +
      // Zone 3: Scalable Order Table + Collapsible Formula/Leg Breakdown
      '<section class="card">' +
      '<div class="card-head"><div><h2 class="card-title">訂單拆帳明細</h2><div class="card-sub">點擊任一列開啟單筆毛利回寫與憑證</div></div>' +
      '<label class="status-switch"><input type="checkbox" data-toggle-table="stage3"' + (isFull ? " checked" : "") + ' /><span class="sw-text-stack"><span class="sw-text-off">精簡 5 欄</span><span class="sw-text-on">完整 10 欄</span></span><span class="sw-track"><span class="sw-thumb"></span></span></label>' +
      "</div>" +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th class="col-left">訂單與站點</th><th>計費重 (kg)</th><th>分攤運費</th><th>碳排 (kg)</th><th>真實淨利</th>' + extraTh + "</tr></thead><tbody>" +
      rowsHtml +
      '</tbody><tfoot><tr><td class="col-left">合計（' + tot.orderCount + " 筆）</td><td>" + fmt1(tot.total_cw_kg) + "</td><td>$" + fmt1(tot.total_cost) + "</td><td>" + fmt3(tot.total_co2e) + '</td><td class="' + (tot.total_net < 0 ? "txt-crimson" : "txt-forest") + '">' + sfmt1(tot.total_net) + "</td>" + extraFoot + "</tr></tfoot></table></div>" +
      "</section>" +
      renderAccordion("legBreakdown", "核心計算公式與各路段卸貨明細", "查看每段在車重量與段費驗證", legDetailHtml) +
      "</div>";
  }

  // ========================================================================
  // Stage 04 — 毛利回寫與 ISO 14083:2023 憑證（No Wrapping + Un-nested Cert）
  // ========================================================================

  function renderStage4(outcome) {
    if (!outcome.ok) return renderFallback(outcome);
    var res = outcome.data;
    var tot = res.totals;
    var sel = res.orders.find(function (o) { return o.id === state.selectedOrderId; }) || res.orders[res.orders.length - 1];
    var ratioPct = sel.gross > 0 ? (sel.allocatedCost / sel.gross) * 100 : 100;
    var fillPct = Math.min(100, Math.max(4, ratioPct));
    var certCode = "GERP-" + BASE.stockCode + "-2026-ORDER-" + sel.id;

    // Clean Single-Line Non-Wrapping Order Tabs
    var chipsHtml = res.orders.map(function (o) {
      var isAct = o.id === sel.id;
      return '<button type="button" class="order-chip' + (isAct ? " is-active" : "") + (o.isLoss ? " is-loss" : "") + '" data-pick-order="' + esc(o.id) + '" aria-pressed="' + (isAct ? "true" : "false") + '">' +
        '<span class="order-chip-name">' + (o.isLoss ? '<span class="dot" style="color:var(--crimson)"></span>' : "") + esc(o.id + " · " + o.stop) + "</span>" +
        '<span class="order-chip-net ' + (o.isLoss ? "txt-crimson" : "txt-forest") + '">' + sfmt1(o.netProfit) + "</span>" +
        "</button>";
    }).join("");

    var advice = sel.isLoss
      ? ("建議：訂單 " + sel.id + " 屬遠距輕泡貨（計費重 " + fmt1(sel.cw_kg) + " kg、載運 " + sel.cum_km.toFixed(1) + " km），宜調高免運門檻或採區間併單。")
      : ("結論：訂單 " + sel.id + " 扣除精準運費後維持 +" + fmt1(sel.netProfit) + " 元淨利（運費占毛利 " + ratioPct.toFixed(1) + "%），屬健康獲利訂單。");

    var auditTableHtml = '<div class="table-wrap"><table class="data-table"><thead><tr><th class="col-left">訂單站點</th><th>原毛利</th><th>分攤運費</th><th>真實淨利</th><th>碳排 (kg)</th><th>憑證編號</th></tr></thead><tbody>' +
      res.orders.map(function (o) {
        return '<tr class="is-click' + (o.id === sel.id ? " is-active" : "") + (o.isLoss ? " is-loss" : "") + '" data-pick-order="' + esc(o.id) + '">' +
          '<td class="col-left"><span class="cell-main">訂單 ' + esc(o.id) + " · " + esc(o.stop) + "</span></td>" +
          "<td>$" + fmt0(o.gross) + "</td><td>-$" + fmt1(o.allocatedCost) + "</td>" +
          '<td class="' + (o.isLoss ? "txt-crimson" : "txt-forest") + '">' + sfmt1(o.netProfit) + "</td>" +
          "<td>" + fmt3(o.co2e) + '</td><td class="code-id">GERP-' + esc(BASE.stockCode) + "-2026-ORDER-" + esc(o.id) + "</td></tr>";
      }).join("") +
      '</tbody><tfoot><tr><td class="col-left">合計</td><td>$' + fmt0(tot.total_gross) + "</td><td>-$" + fmt1(tot.total_cost) + '</td><td class="' + (tot.total_net < 0 ? "txt-crimson" : "txt-forest") + '">' + sfmt1(tot.total_net) + "</td><td>" + fmt3(tot.total_co2e) + "</td><td>誤差 0.00</td></tr></tfoot></table></div>";

    return '<div class="stage-wrap">' +
      '<div class="page-bar">' +
      '<div class="page-bar-left"><h1 class="page-title">毛利回寫與 ISO 14083 憑證</h1><span class="page-hint">切換訂單檢視真實損益與可列印碳排憑證</span></div>' +
      '<div class="page-bar-actions glide-bar" data-glide-bar>' +
      '<span class="glide-tt" aria-hidden="true"></span>' +
      '<button type="button" class="btn" id="exportWbBtn" aria-label="匯出全車 ERP 回寫與憑證明細">' + icon("download", 15) + " 匯出 CSV</button>" +
      '<button type="button" class="btn btn-forest" id="printCertBtn" aria-label="獨立列印或儲存本張 ISO 憑證 PDF">' + icon("printer", 15) + " 列印 PDF 憑證</button>" +
      "</div></div>" +
      '<div class="order-tabs-bar" role="group" aria-label="選擇訂單">' + chipsHtml + "</div>" +
      '<section class="stage4-split">' +
      // Left: Profit Write-Back Card
      '<div class="card no-print">' +
      '<div class="card-head"><div><h2 class="card-title">訂單 ' + esc(sel.id + " · " + sel.stop) + ' 毛利回寫</h2><div class="card-sub">實重 ' + fmt0(sel.w_kg) + " kg · 材積 " + sel.vol.toFixed(1) + " CBM · 隨車 " + sel.cum_km.toFixed(1) + ' km</div></div>' +
      '<span class="badge ' + (sel.isLoss ? "badge-crimson" : "badge-forest") + '"><span class="dot"></span>' + (sel.isLoss ? "隱藏虧損" : "正向獲利") + "</span></div>" +
      '<div class="eq-strip">' +
      '<div class="eq-cell"><div class="eq-cell-k">ERP 原始毛利</div><div class="eq-cell-v">+$' + fmt0(sel.gross) + "</div></div>" +
      '<div class="eq-cell"><div class="eq-cell-k">分攤運費（' + (sel.costShare * 100).toFixed(1) + '%）</div><div class="eq-cell-v">-$' + fmt1(sel.allocatedCost) + "</div></div>" +
      '<div class="eq-cell ' + (sel.isLoss ? "is-loss" : "is-gain") + '"><div class="eq-cell-k">回寫真實淨利</div><div class="eq-cell-v ' + (sel.isLoss ? "txt-crimson" : "txt-forest") + '">' + renderAnimatedNum("s4_net", sfmt1(sel.netProfit), sel.netProfit) + "</div></div>" +
      "</div>" +
      // FAJR Capsule Meter with explicit chart meaning
      '<div>' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;font-size:var(--text-sm);margin-bottom:8px;">' +
      '<span><strong>運費占原毛利比例</strong>（超過 100% 即轉虧損）</span>' +
      '<strong class="' + (sel.isLoss ? "txt-crimson" : "txt-forest") + '">' + ratioPct.toFixed(1) + "%</strong>" +
      "</div>" +
      '<div class="capsule-track"><div class="capsule-fill ' + (sel.isLoss ? "is-crimson" : "is-active") + '" style="width:' + fillPct.toFixed(1) + '%"></div></div>' +
      "</div>" +
      '<div class="advice-note' + (sel.isLoss ? " is-loss" : "") + '">' + esc(advice) + "</div>" +
      "</div>" +
      // Right: Direct Un-nested Archival ISO 14083 Certificate Card
      '<article class="cert-card">' +
      '<div class="cert-top">' +
      '<div><div class="cert-title">訂單級運輸溫室氣體排放憑證</div><div class="cert-sub">ISO 14083:2023 Well-to-Wheel Transport Chain GHG Certificate</div></div>' +
      '<div class="cert-seal">ISO 14083<br/>已核驗</div>' +
      "</div>" +
      '<div class="cert-figure-row">' +
      '<div><div style="font-size:var(--text-md);font-weight:700;">訂單 ' + esc(sel.id + " · " + sel.stop) + '</div><div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:3px;">' + (sel.w_kg / 1000).toFixed(3) + " t × " + sel.cum_km.toFixed(1) + " km × " + res.carbonStandard.ef + " kgCO₂e/tkm</div></div>" +
      '<div style="text-align:right;"><div class="cert-big-num">' + renderAnimatedNum("s4_co2", fmt3(sel.co2e), sel.co2e) + '</div><div style="font-size:var(--text-xs);font-weight:600;color:var(--ink-muted);">kgCO₂e（占本趟 ' + (sel.co2Share * 100).toFixed(1) + "%）</div></div>" +
      "</div>" +
      '<div class="cert-meta-2col">' +
      '<div><div class="cert-meta-k">託運企業與發貨倉</div><div class="cert-meta-v">' + esc(BASE.company.replace("股份有限公司", "") + " (" + BASE.stockCode + ") · " + state.depot) + "</div></div>" +
      '<div><div class="cert-meta-k">憑證編號</div><div class="cert-meta-v code-id">' + esc(certCode) + "</div></div>" +
      '<div><div class="cert-meta-k">國際排放係數</div><div class="cert-meta-v">' + esc(res.carbonStandard.source) + "</div></div>" +
      '<div><div class="cert-meta-k">出貨方案與載貨里程</div><div class="cert-meta-v">' + esc(res.activeModeLabel) + " · " + fmt1(tot.tour_km) + " km</div></div>" +
      "</div>" +
      '<div class="cert-foot"><span>全車 ' + tot.orderCount + " 筆總碳排加總驗算（誤差 0.000）</span><span>" + fmt3(tot.total_co2e) + " kgCO₂e</span></div>" +
      "</article>" +
      "</section>" +
      renderAccordion("batchAudit", "全車 " + tot.orderCount + " 筆毛利回寫與憑證總核對表", "總淨利 " + sfmt1(tot.total_net) + " 元 · 點擊列切換訂單", auditTableHtml, "no-print") +
      "</div>";
  }

  function renderFallback(outcome) {
    return '<div class="stage-wrap"><div class="alert-bar" role="alert"><span>' + esc(outcome.message) + '</span><button type="button" class="btn btn-primary" data-stage="1">返回訂單池</button></div></div>';
  }

  // ========================================================================
  // Interactive Micro-Engine Initializers (AIMRAN + Transitions.dev)
  // ========================================================================

  // 1. AIMRAN Cursor-Following Pill Navbar + Active Underline
  function initHoverPillNav() {
    var list = document.getElementById("hpNavList");
    var pill = document.getElementById("hpPill");
    var line = document.getElementById("hpLine");
    if (!list || !pill || !line) return;

    function placeLine(instant) {
      var active = list.querySelector('[aria-current="page"]');
      if (!active) return;
      if (instant) line.style.transition = "none";
      line.style.setProperty("--ax", (active.offsetLeft + 12) + "px");
      line.style.setProperty("--aw", Math.max(20, active.offsetWidth - 24) + "px");
      if (instant) {
        line.getBoundingClientRect();
        line.style.transition = "";
      }
    }
    placeLine(true);

    list.querySelectorAll(".hp-item").forEach(function (item) {
      item.addEventListener("mouseenter", function () {
        var cold = !pill.classList.contains("is-on");
        if (cold) pill.style.transition = "none";
        pill.style.setProperty("--x", item.offsetLeft + "px");
        pill.style.setProperty("--w", item.offsetWidth + "px");
        if (cold) {
          pill.getBoundingClientRect();
          pill.style.transition = "";
          pill.classList.add("is-on");
        }
      });
    });

    list.addEventListener("mouseleave", function () {
      pill.classList.remove("is-on");
    });

    global.addEventListener("resize", function () { placeLine(true); }, { once: true });
  }

  // 2. Transitions.dev Sliding Pill Tabs
  function initSlidingTabs() {
    document.querySelectorAll("[data-sliding-tabs]").forEach(function (group) {
      var pill = group.querySelector(".t-tabs-pill");
      var active = group.querySelector(".t-tab.is-active");
      if (!pill || !active) return;
      pill.style.transition = "none";
      pill.style.width = active.offsetWidth + "px";
      pill.style.transform = "translateX(" + active.offsetLeft + "px)";
      pill.getBoundingClientRect();
      pill.style.transition = "";
    });
  }

  // 3. AIMRAN Gliding Toolbar Tooltip
  function initGlidingTooltips() {
    document.querySelectorAll("[data-glide-bar]").forEach(function (bar) {
      var tt = bar.querySelector(".glide-tt");
      if (!tt) return;
      var btns = bar.querySelectorAll("button[aria-label]");
      btns.forEach(function (btn) {
        function show() {
          var label = btn.getAttribute("aria-label");
          if (!label) return;
          tt.textContent = label;
          var x = btn.offsetLeft + btn.offsetWidth / 2;
          tt.style.setProperty("--x", x + "px");
          tt.classList.add("is-show");
        }
        btn.addEventListener("mouseenter", show);
        btn.addEventListener("focus", show);
      });
      bar.addEventListener("mouseleave", function () { tt.classList.remove("is-show"); });
      bar.addEventListener("focusout", function () { tt.classList.remove("is-show"); });
    });
  }

  // 4. Interactive Map Sync & Real Road Distance Recalculation
  var routeReqSeq = 0;

  function applyEstimatedDistancesNow() {
    if (!MAP) return;
    var selected = getSortedOrders().filter(function (o) { return o.selected !== false; });
    var prev = state.depotCoords;
    selected.forEach(function (o) {
      if (!isFinite(o.lat) || !isFinite(o.lng)) return;
      o.direct_km = MAP.estimateRoadKm(state.depotCoords, { lat: o.lat, lng: o.lng });
      o.leg_km_override = MAP.estimateRoadKm(prev, { lat: o.lat, lng: o.lng });
      delete o.return_km_override;
      prev = { lat: o.lat, lng: o.lng };
    });
    if (selected.length > 0) {
      var last = selected[selected.length - 1];
      last.return_km_override = MAP.estimateRoadKm({ lat: last.lat, lng: last.lng }, state.depotCoords);
    }
    state.routeGeometry = null;
    state.distanceMode = "estimated";
  }

  function recalcRealRoadDistances(silent) {
    if (!MAP) return;
    var selected = getSortedOrders().filter(function (o) { return o.selected !== false; });
    if (selected.length === 0) return;

    var mySeq = ++routeReqSeq;
    state.distanceMode = "routing";
    if (!silent) render();

    var waypoints = [state.depotCoords].concat(selected.map(function (o) {
      return { lat: o.lat, lng: o.lng };
    })).concat([state.depotCoords]);

    MAP.fetchOsrmRoute(waypoints).then(function (routeRes) {
      if (mySeq !== routeReqSeq) return;
      if (!routeRes || !routeRes.legKms || routeRes.legKms.length < selected.length + 1) {
        state.distanceMode = "estimated";
        render();
        return;
      }
      selected.forEach(function (o, idx) {
        o.leg_km_override = routeRes.legKms[idx];
        delete o.return_km_override;
      });
      selected[selected.length - 1].return_km_override = routeRes.legKms[selected.length];
      state.routeGeometry = routeRes.geometry;
      state.distanceMode = "osrm";

      // Also refine direct_km for active moved order if it's an order
      var movedOrder = state.orders.find(function (x) { return x.id === state.mapTarget; });
      if (movedOrder && isFinite(movedOrder.lat)) {
        MAP.fetchOsrmDirectKm(state.depotCoords, { lat: movedOrder.lat, lng: movedOrder.lng }).then(function (dkm) {
          if (mySeq !== routeReqSeq) return;
          if (typeof dkm === "number" && dkm > 0) {
            movedOrder.direct_km = dkm;
            render();
          }
        });
      }
      render();
      if (!silent) pushToast("已依真實道路更新巡迴與回程里程");
    });
  }

    // Address search result -> update target coordinates & recalc real road distances
    function moveMapTargetTo(targetId, lat, lng, explicitName) {
      state.mapTarget = targetId;
      state.mapFitNext = true;

      if (targetId === "depot") {
        state.depotCoords = { lat: lat, lng: lng };
        state.depot = explicitName || state.depot;
      } else {
        var targetOrder = state.orders.find(function (o) { return o.id === targetId; });
        if (!targetOrder) return;
        targetOrder.lat = lat;
        targetOrder.lng = lng;
        if (explicitName) targetOrder.stop = explicitName;
      }

      applyEstimatedDistancesNow();
      render();
      pushToast("已定位「" + (explicitName || targetId) + "」並更新路線距離");
      recalcRealRoadDistances(true);
    }

  function mountMapIfVisible(outcome) {
    if (!MAP) return;
    if (state.stage !== 1 || !state.mapOpen) {
      MAP.destroy();
      return;
    }
    var canvas = document.getElementById("interactiveMapCanvas");
    if (!canvas) return;
    var lossSet = {};
    if (outcome.ok) {
      outcome.data.orders.forEach(function (o) { if (o.isLoss) lossSet[o.id] = true; });
    }
    var sorted = getSortedOrders().map(function (o) {
      return Object.assign({}, o, { isLoss: Boolean(lossSet[o.id]) });
    });
    MAP.mount(canvas, {
      depot: { name: state.depot, lat: state.depotCoords.lat, lng: state.depotCoords.lng },
      orders: sorted,
      activeTarget: state.mapTarget,
      routeGeometry: state.routeGeometry,
      fitBounds: state.mapFitNext,
      onSelectTarget: function (tid) {
        state.mapTarget = tid;
        state.mapFitNext = false;
        render();
      }
    });
    state.mapFitNext = false;
  }

  // ========================================================================
  // Main Render & Event Binding
  // ========================================================================

  function render() {
    var root = document.getElementById("appRoot");
    if (!root) return;

    var outcome = computeResult();
    var body = "";
    if (state.stage === 1) body = renderStage1(outcome);
    else if (state.stage === 2) body = renderStage2(outcome);
    else if (state.stage === 3) body = renderStage3(outcome);
    else body = renderStage4(outcome);

    root.innerHTML = renderHeader() + '<main class="app-main">' + body + "</main>";
    initHoverPillNav();
    initSlidingTabs();
    initGlidingTooltips();
    mountMapIfVisible(outcome);
    bindEvents(outcome);
  }

  function bindEvents(outcome) {
    var brand = document.getElementById("brandHomeBtn");
    if (brand) {
      brand.addEventListener("click", function () {
        state.stage = 1;
        state.csvMenuOpen = false;
        render();
      });
    }

    document.querySelectorAll("[data-stage]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var next = parseInt(btn.getAttribute("data-stage"), 10);
        if (!isNaN(next) && next >= 1 && next <= 4) {
          state.stage = next;
          state.csvMenuOpen = false;
          render();
          global.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    });

    // Transitions.dev Grid Accordion (toggles attribute directly for smooth CSS animation without full DOM wipe!)
    document.querySelectorAll("[data-acc-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.getAttribute("data-acc-toggle");
        var next = !state.accOpen[key];
        state.accOpen[key] = next;
        var wrap = btn.closest(".t-acc");
        if (wrap) {
          wrap.setAttribute("data-open", next ? "true" : "false");
          btn.setAttribute("aria-expanded", next ? "true" : "false");
        }
      });
    });

    // Transitions.dev Origin-Aware CSV Menu Dropdown
    var csvBtn = document.getElementById("csvMenuBtn");
    var csvPop = document.getElementById("csvPopover");
    if (csvBtn && csvPop) {
      csvBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        state.csvMenuOpen = !state.csvMenuOpen;
        csvPop.classList.toggle("is-open", state.csvMenuOpen);
        csvBtn.setAttribute("aria-expanded", state.csvMenuOpen ? "true" : "false");
      });
      csvPop.addEventListener("click", function (ev) { ev.stopPropagation(); });
    }

    // Weight Standard Sliding Tabs
    document.querySelectorAll("[data-weight-std]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.weightStandard = btn.getAttribute("data-weight-std");
        render();
        pushToast("重量標準：" + CALC.WEIGHT_STANDARDS[state.weightStandard].label);
      });
    });

    // Carbon Standard Sliding Tabs
    document.querySelectorAll("[data-carbon-std]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.carbonStandard = btn.getAttribute("data-carbon-std");
        render();
        pushToast("碳排係數：" + CALC.CARBON_STANDARDS[state.carbonStandard].source);
      });
    });

    // Stage 03 Chart View Sliding Tabs
    document.querySelectorAll("[data-chart-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.stage3ChartTab = btn.getAttribute("data-chart-tab");
        render();
      });
    });

    // AIMRAN Animated Written Status Switch (Table Scale)
    document.querySelectorAll("[data-toggle-table]").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var k = cb.getAttribute("data-toggle-table");
        state.tableExpanded[k] = cb.checked;
        // Let the written-status switch animate briefly before expanding columns
        setTimeout(function () { render(); }, 120);
      });
    });

    // Stage 01 Order Checkbox & Reorder
    document.querySelectorAll("[data-toggle-order]").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var oid = cb.getAttribute("data-toggle-order");
        state.orders.forEach(function (o) { if (o.id === oid) o.selected = cb.checked; });
        state.modeOverride = null;
        render();
      });
    });

    document.querySelectorAll("[data-move-order]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var oid = btn.getAttribute("data-move-order");
        var dir = parseInt(btn.getAttribute("data-dir"), 10);
        var sorted = getSortedOrders();
        var idx = sorted.findIndex(function (o) { return o.id === oid; });
        var target = idx + dir;
        if (idx < 0 || target < 0 || target >= sorted.length) return;
        var tmp = sorted[idx].seq;
        sorted[idx].seq = sorted[target].seq;
        sorted[target].seq = tmp;
        getSortedOrders().forEach(function (o, i) { o.seq = i + 1; });
        render();
        pushToast("訂單 " + oid + " 順序已更新並重算里程");
      });
    });

    // Interactive Map Panel Controls (Address Search Driven — No Click/Drag Move, No Preset Chips)
    var toggleMapBtn = document.getElementById("toggleMapBtn");
    if (toggleMapBtn) {
      toggleMapBtn.addEventListener("click", function () {
        state.mapOpen = !state.mapOpen;
        if (state.mapOpen) {
          state.mapFitNext = true;
          if (!state.routeGeometry) recalcRealRoadDistances(true);
        }
        render();
      });
    }

    document.querySelectorAll("[data-pick-map-target]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.mapTarget = btn.getAttribute("data-pick-map-target");
        state.mapOpen = true;
        state.mapFitNext = true;
        render();
        var inp = document.getElementById("mapSearchInput");
        if (inp) inp.focus();
      });
    });

    document.querySelectorAll("[data-set-map-target]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.mapTarget = btn.getAttribute("data-set-map-target");
        state.mapFitNext = false;
        render();
        var inp = document.getElementById("mapSearchInput");
        if (inp) inp.focus();
      });
    });

    var recalcRoadBtn = document.getElementById("recalcRoadBtn");
    if (recalcRoadBtn) {
      recalcRoadBtn.addEventListener("click", function () {
        recalcRealRoadDistances(false);
      });
    }

    var mapSearchForm = document.getElementById("mapSearchForm");
    if (mapSearchForm && MAP) {
      mapSearchForm.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var inp = document.getElementById("mapSearchInput");
        var q = inp ? inp.value.trim() : "";
        if (!q) return;
        pushToast("正在搜尋地址「" + q + "」…");
        MAP.searchPlace(q, BASE.stopCoords).then(function (found) {
          if (!found) {
            pushToast("查無此地址，建議加上縣市區名稱再試一次");
            return;
          }
          moveMapTargetTo(state.mapTarget, found.lat, found.lng, found.name);
        });
      });
    }

    // Stage 01 Depot Location Edit
    var depotInp = document.getElementById("depotInput");
    if (depotInp) {
      depotInp.addEventListener("change", function () {
        var val = depotInp.value.trim();
        state.depot = val || BASE.depot;
        render();
        pushToast("已更新出發地點：" + state.depot);
      });
    }

    // Stage 01 Destination Location Inline Edit
    document.querySelectorAll("[data-edit-stop]").forEach(function (inp) {
      inp.addEventListener("change", function () {
        var oid = inp.getAttribute("data-edit-stop");
        var nextStop = inp.value.trim();
        if (!nextStop) {
          render();
          return;
        }
        var distFromDepot = BASE.distanceMatrix && BASE.distanceMatrix[state.depot] && BASE.distanceMatrix[state.depot][nextStop];
        var knownCoord = BASE.stopCoords && BASE.stopCoords[nextStop];
        state.orders.forEach(function (o) {
          if (o.id !== oid) return;
          o.stop = nextStop;
          if (knownCoord) {
            o.lat = knownCoord.lat;
            o.lng = knownCoord.lng;
          }
          if (typeof distFromDepot === "number" && distFromDepot > 0) {
            o.direct_km = distFromDepot;
            delete o.leg_km_override;
          } else {
            o.district = "";
          }
        });
        render();
        pushToast("訂單 " + oid + " 地點已改為「" + nextStop + "」");
      });
    });

    // Stage 01 Direct Distance & Gross Margin Inline Edit
    document.querySelectorAll("[data-edit-field]").forEach(function (inp) {
      inp.addEventListener("change", function () {
        var field = inp.getAttribute("data-edit-field");
        var oid = inp.getAttribute("data-oid");
        var num = parseFloat(inp.value);
        if (!Number.isFinite(num) || (field === "direct_km" && num <= 0) || (field === "gross" && num < 0)) {
          render();
          return;
        }
        state.orders.forEach(function (o) {
          if (o.id === oid) o[field] = num;
        });
        render();
        pushToast("已更新訂單 " + oid + (field === "direct_km" ? " 直送距" : " 原毛利"));
      });
    });

    document.querySelectorAll("[data-order-override]").forEach(function (inp) {
      inp.addEventListener("change", function () {
        var field = inp.getAttribute("data-order-override");
        var oid = inp.getAttribute("data-oid");
        var raw = inp.value.trim();
        var num = raw === "" ? null : parseFloat(raw);
        state.orders.forEach(function (o) {
          if (o.id !== oid) return;
          if (num === null || !Number.isFinite(num) || (field === "leg_km_override" && num <= 0) || num < 0) delete o[field];
          else o[field] = num;
        });
        render();
        pushToast("已更新訂單 " + oid + " 自訂值");
      });
    });

    var selectAllBtn = document.getElementById("selectAllBtn");
    if (selectAllBtn) {
      selectAllBtn.addEventListener("click", function () {
        state.orders.forEach(function (o) { o.selected = true; });
        render();
        pushToast("已全選所有訂單");
      });
    }

    // Stage 02 Smart Optimization Apply & Undo
    var applyOptBtn = document.getElementById("applyOptBtn");
    if (applyOptBtn) {
      applyOptBtn.addEventListener("click", function () {
        var opt = CALC.optimizeTripPlan({
          orders: state.orders,
          depot: state.depot,
          depotCoords: state.depotCoords,
          distanceMatrix: BASE.distanceMatrix,
          weightStandard: state.weightStandard,
          carbonStandard: state.carbonStandard,
          pricing: state.pricing,
          modeOverride: state.modeOverride,
          ltlOrderIds: state.ltlOrderIds
        });
        if (!state.preOptSnapshot) {
          state.preOptSnapshot = {
            orders: cloneOrders(state.orders),
            modeOverride: state.modeOverride,
            ltlOrderIds: state.ltlOrderIds.slice()
          };
        }
        var seqMap = {};
        opt.best.orderedIds.forEach(function (id, idx) { seqMap[id] = idx + 1; });
        var offset = opt.best.orderedIds.length;
        opt.best.ltlOrderIds.forEach(function (id, idx) { seqMap[id] = offset + idx + 1; });
        state.orders.forEach(function (o) {
          if (seqMap[o.id]) o.seq = seqMap[o.id];
          delete o.leg_km_override;
          delete o.return_km_override;
        });
        state.ltlOrderIds = opt.best.ltlOrderIds.slice();
        state.modeOverride = opt.best.ltlOrderIds.length > 0 ? "hybrid" : opt.best.mode;
        state.routeGeometry = null;
        render();
        pushToast("已套用智慧最佳化：總淨利提升至 +$" + fmt1(opt.best.totalNet));
      });
    }

    var undoOptBtn = document.getElementById("undoOptBtn");
    if (undoOptBtn) {
      undoOptBtn.addEventListener("click", function () {
        if (!state.preOptSnapshot) return;
        state.orders = cloneOrders(state.preOptSnapshot.orders);
        state.modeOverride = state.preOptSnapshot.modeOverride;
        state.ltlOrderIds = state.preOptSnapshot.ltlOrderIds.slice();
        state.preOptSnapshot = null;
        state.routeGeometry = null;
        render();
        pushToast("已還原原本配送排程");
      });
    }

    // Stage 02 Mode Select & Pricing Inputs
    document.querySelectorAll("[data-select-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.modeOverride = btn.getAttribute("data-select-mode");
        state.ltlOrderIds = [];
        render();
        pushToast("已切換採用出貨方案");
      });
    });

    var resetAuto = document.getElementById("resetAutoBtn");
    if (resetAuto) {
      resetAuto.addEventListener("click", function () {
        state.modeOverride = null;
        state.ltlOrderIds = [];
        render();
        pushToast("已恢復自動推薦最省方案");
      });
    }

    document.querySelectorAll("[data-pricing]").forEach(function (inp) {
      inp.addEventListener("change", function () {
        var parts = inp.getAttribute("data-pricing").split(".");
        var raw = inp.value.trim();
        if (parts[1] === "quoteOverride" && raw === "") {
          state.pricing[parts[0]][parts[1]] = null;
        } else {
          var v = parseFloat(raw);
          if (Number.isFinite(v) && v >= 0) state.pricing[parts[0]][parts[1]] = v;
        }
        render();
        pushToast("已依合約費率重新比價");
      });
    });

    var resetPricing = document.getElementById("resetPricingBtn");
    if (resetPricing) {
      resetPricing.addEventListener("click", function () {
        state.pricing = deepClonePricing(BASE.defaultPricing);
        render();
        pushToast("已恢復市場行情預設費率");
      });
    }

    // Stage 03 Jump -> Stage 04
    document.querySelectorAll("[data-jump-order]").forEach(function (el) {
      el.addEventListener("click", function () {
        state.selectedOrderId = el.getAttribute("data-jump-order");
        state.stage = 4;
        render();
        global.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    // Stage 04 Pick Order
    document.querySelectorAll("[data-pick-order]").forEach(function (el) {
      el.addEventListener("click", function () {
        state.selectedOrderId = el.getAttribute("data-pick-order");
        render();
      });
    });

    // Exports & Print
    var expAlloc = document.getElementById("exportAllocBtn");
    if (expAlloc && outcome.ok) expAlloc.addEventListener("click", function () { exportAllocationCsv(outcome.data); });
    var expWb = document.getElementById("exportWbBtn");
    if (expWb && outcome.ok) expWb.addEventListener("click", function () { exportWritebackCsv(outcome.data); });
    var printBtn = document.getElementById("printCertBtn");
    if (printBtn) printBtn.addEventListener("click", function () { pushToast("已開啟憑證列印／PDF 視窗"); global.print(); });

    // CSV Dropdown Controls
    var dlTpl = document.getElementById("downloadTplBtn");
    if (dlTpl) dlTpl.addEventListener("click", function () { downloadCsv("GreenERP_標準訂單範本.csv", BASE.sampleCsv); pushToast("已下載標準 CSV 範本"); });

    function restoreBase() {
      state.depot = BASE.depot || "五股倉";
      state.depotCoords = Object.assign({}, BASE.depotCoords || { lat: 25.0672, lng: 121.4526 });
      state.orders = cloneOrders(BASE.orders);
      state.sourceLabel = "德麥 113 年財報基準";
      state.errorMsg = "";
      state.modeOverride = null;
      state.ltlOrderIds = [];
      state.preOptSnapshot = null;
      state.routeGeometry = null;
      state.distanceMode = "matrix";
      state.csvMenuOpen = false;
      state.mapFitNext = true;
      render();
      pushToast("已恢復德麥 113 年真實基準 6 筆");
    }
    var rBase = document.getElementById("restoreBaselineBtn");
    if (rBase) rBase.addEventListener("click", restoreBase);
    var dErr = document.getElementById("dismissErrBtn");
    if (dErr) dErr.addEventListener("click", restoreBase);

    var badBtn = document.getElementById("testBadCsvBtn");
    if (badBtn) badBtn.addEventListener("click", function () { handleCsvText(BASE.invalidCsv, "錯誤測試"); });

    var fileInp = document.getElementById("csvFileInput");
    if (fileInp) {
      fileInp.addEventListener("change", function (ev) {
        var f = ev.target.files && ev.target.files[0];
        if (!f) return;
        var r = new FileReader();
        r.onload = function () { handleCsvText(String(r.result || ""), f.name); };
        r.readAsText(f, "utf-8");
      });
    }

    var dz = document.getElementById("csvDropzone");
    if (dz) {
      dz.addEventListener("dragover", function (ev) { ev.preventDefault(); dz.classList.add("is-dragover"); });
      dz.addEventListener("dragleave", function () { dz.classList.remove("is-dragover"); });
      dz.addEventListener("drop", function (ev) {
        ev.preventDefault();
        dz.classList.remove("is-dragover");
        var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (!f) return;
        var r = new FileReader();
        r.onload = function () { handleCsvText(String(r.result || ""), f.name); };
        r.readAsText(f, "utf-8");
      });
    }
  }

  // Close origin-aware popover on outside click / Escape
  document.addEventListener("click", function () {
    if (state.csvMenuOpen) {
      state.csvMenuOpen = false;
      var pop = document.getElementById("csvPopover");
      var btn = document.getElementById("csvMenuBtn");
      if (pop) pop.classList.remove("is-open");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && state.csvMenuOpen) {
      state.csvMenuOpen = false;
      var pop = document.getElementById("csvPopover");
      var btn = document.getElementById("csvMenuBtn");
      if (pop) pop.classList.remove("is-open");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  });

  render();
})(window);
