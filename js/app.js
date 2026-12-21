/* ==========================================================================
   Green ERP — Sunlit Warm Workbench Controller (V1 Plus)
   100% preserves V1's beloved warm visual identity (FAJR + AIMRAN + Transitions.dev)
   Upgraded with:
   - Auto-applied optimal route & delivery mode/hybrid split by default
   - Mutually exclusive segmented dispatch toggle [ 併車自送 | 改派零擔 ] (zero checkboxes)
   - Built-in SKU catalog + Add Order & Add New SKU warm centered modals (unit weight/L×W×H × qty)
   - Press-and-hold drag-and-drop stop reordering (switches to manual route with 1-click auto restore)
   - Temporary preview toggle between Single-Page Flow & Equal-Level Tabs (zero fake step numbers)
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

  function cloneSkus(list) {
    return (list || []).map(function (s) {
      return Object.assign({}, s);
    });
  }

  function cloneOrders(list) {
    return (list || []).map(function (o, idx) {
      return Object.assign({
        selected: true,
        seq: idx + 1,
        grossOverride: false
      }, o);
    });
  }

  function round1(n) { return Math.round(n * 10) / 10; }
  function round3(n) { return Math.round(n * 1000) / 1000; }

  var params = new URLSearchParams(global.location.search);
  var stepParam = parseInt(params.get("step"), 10);
  var initialStep = (!isNaN(stepParam) && stepParam >= 1 && stepParam <= 4) ? stepParam : 1;

  var STEP_META = [
    { id: 1, label: "訂單與數據" },
    { id: 2, label: "併單減碳決策" },
    { id: 3, label: "產品碳排分攤" },
    { id: 4, label: "碳排憑證與報表" }
  ];

  var state = {
    step: initialStep, // 1: 訂單與數據 -> 2: 併單減碳決策 -> 3: 產品碳排分攤 -> 4: 碳排憑證與報表
    routeMode: "auto", // "auto" | "manual"
    depot: BASE.depot || "五股倉",
    depotCoords: Object.assign({}, BASE.depotCoords || { lat: 25.0672, lng: 121.4526 }),
    weightStandard: BASE.defaultWeightStandard || "eu_road",
    carbonStandard: BASE.defaultCarbonStandard || "defra_2024",
    modeOverride: null,
    ltlOrderIds: [],
    lastOptBest: null,
    lastDispatchChange: null,
    pricing: deepClonePricing(BASE.defaultPricing),
    skus: cloneSkus(BASE.skuCatalog),
    orders: cloneOrders(BASE.orders),
    sourceLabel: "德麥 2025 財報基準",
    selectedOrderId: "F",
    stage3ChartTab: "footprint", // "footprint" | "margin"
    csvMenuOpen: false,
    mapOpen: false,
    mapTarget: "B",
    mapFitNext: true,
    routeGeometry: null,
    distanceMode: "matrix", // "matrix" | "osrm" | "estimated" | "routing"
    modal: null, // null | { type: "addOrder"|"addSku", editOrderId?, returnToOrderDraft?, draft: {} }
    tableExpanded: {
      stage1: false,
      stage3: false
    },
    accOpen: {
      dataSources: false,
      routeDetail: false,
      pricingEditor: false,
      hybridDetail: true,
      legBreakdown: false,
      batchAudit: false
    },
    errorMsg: ""
  };

  var prevNumMap = {};
  var prevValMap = {};
  var renderTimer = null;
  var isRendering = false;
  var pendingRender = false;
  var activeDragCleanup = null;

  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(function () {
      renderTimer = null;
      render();
    }, 0);
  }

  // ========================================================================
  // Helpers & Icons
  // ========================================================================

  function fmt0(v) { return Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 }); }
  function fmt1(v) { return Number(v).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function fmt3(v) { return Number(v).toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 }); }
  function fmt4(v) { return Number(v).toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 }); }
  function sfmt1(v) { var n = Number(v); return (n >= 0 ? "+" : "-") + fmt1(Math.abs(n)); }
  function sfmt3(v) { var n = Number(v); return (n >= 0 ? "+" : "-") + fmt3(Math.abs(n)); }
  function esc(str) {
    return String(str == null ? "" : str)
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
      chevronDown: '<polyline points="6 9 12 15 18 9"/>',
      printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
      rotate: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
      alert: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
      mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
      search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
      external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
      sparkle: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
      grip: '<circle cx="9" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.3" fill="currentColor" stroke="none"/>',
      edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
      trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
      close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
      arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
      arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
      truck: '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>'
    };
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0">' + (p[name] || "") + "</svg>";
  }

  function pushToast(msg) {
    var stack = document.getElementById("toastStack");
    if (!stack) return;
    var item = document.createElement("div");
    item.className = "toast-item";
    item.textContent = msg;
    stack.insertBefore(item, stack.firstChild);
    while (stack.children.length > 3) stack.removeChild(stack.lastChild);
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

  function renderAnimatedNum(key, text, rawNum) {
    var prevText = prevNumMap[key];
    var prevVal = prevValMap[key];
    prevNumMap[key] = text;
    prevValMap[key] = rawNum;

    if (!prevText || prevText === text) return esc(text);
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

  // ========================================================================
  // SKU Helpers & Automatic Qty Linkage
  // ========================================================================

  function getSkuById(skuId) {
    return state.skus.find(function (s) { return s.id === skuId; }) || null;
  }

  function computeSkuUnitVol(sku) {
    if (!sku) return 0.04;
    if (typeof sku.unitVolCbm === "number" && sku.unitVolCbm > 0) return sku.unitVolCbm;
    var l = Number(sku.lengthCm) || 0;
    var w = Number(sku.widthCm) || 0;
    var h = Number(sku.heightCm) || 0;
    return Math.max(0.001, round3((l * w * h) / 1000000));
  }

  function computeSkuOrderMetrics(sku, qty) {
    var q = Math.max(1, Number(qty) || 1);
    var uw = Number(sku.unitWeightKg) || 1;
    var uv = computeSkuUnitVol(sku);
    var up = Number(sku.unitPrice) || 0;
    var w_kg = round1(uw * q);
    var vol = round3(uv * q);
    var salesAmount = Math.round(up * q);
    var gross = Math.round(salesAmount * BASE.grossMarginRate);
    return {
      qty: q,
      unitWeightKg: uw,
      unitVolCbm: uv,
      unitPrice: up,
      w_kg: w_kg,
      vol: vol,
      salesAmount: salesAmount,
      gross: gross
    };
  }

  function applySkuQtyToOrder(order, nextQty) {
    var q = Math.max(1, Math.round(Number(nextQty) || 1));
    var sku = getSkuById(order.skuId);
    var uw = sku ? sku.unitWeightKg : (order.unitWeightKg || (order.qty > 0 ? order.w_kg / order.qty : order.w_kg));
    var uv = sku ? computeSkuUnitVol(sku) : (order.unitVolCbm || (order.qty > 0 ? order.vol / order.qty : order.vol));
    var up = sku ? sku.unitPrice : (order.unitPrice || 0);

    order.qty = q;
    order.unitWeightKg = uw;
    order.unitVolCbm = uv;
    order.unitPrice = up;
    if (sku) {
      order.item = sku.name;
      order.unitLabel = sku.unitLabel;
      order.lengthCm = sku.lengthCm;
      order.widthCm = sku.widthCm;
      order.heightCm = sku.heightCm;
    }
    order.w_kg = round1(uw * q);
    order.vol = round3(uv * q);
    order.salesAmount = Math.round(up * q);
    if (!order.grossOverride && up > 0) {
      order.gross = Math.round(order.salesAmount * BASE.grossMarginRate);
    }
  }

  function nextOrderId() {
    var used = {};
    state.orders.forEach(function (o) { used[o.id] = true; });
    var letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (var i = 0; i < letters.length; i++) {
      if (!used[letters[i]]) return letters[i];
    }
    var n = state.orders.length + 1;
    while (used["O" + n]) n++;
    return "O" + n;
  }

  function getSortedOrders() {
    return state.orders.slice().sort(function (a, b) {
      return (a.seq || 0) - (b.seq || 0);
    });
  }

  // ========================================================================
  // Auto-Optimization Engine (Runs by default unless manually overridden)
  // ========================================================================

  function syncAutoOptimization() {
    var selected = state.orders.filter(function (o) { return o.selected !== false; });
    if (selected.length === 0) {
      state.lastOptBest = null;
      return null;
    }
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
    state.lastOptBest = opt.best;

    if (state.routeMode === "auto") {
      var prevOrderSeq = getSortedOrders().filter(function (o) { return o.selected !== false; }).map(function (o) { return o.id; }).join(",");
      var seqMap = {};
      opt.best.orderedIds.forEach(function (id, idx) { seqMap[id] = idx + 1; });
      var offset = opt.best.orderedIds.length;
      opt.best.ltlOrderIds.forEach(function (id, idx) { seqMap[id] = offset + idx + 1; });
      var unselectedOffset = offset + opt.best.ltlOrderIds.length;
      state.orders.forEach(function (o) {
        if (seqMap[o.id]) {
          o.seq = seqMap[o.id];
        } else {
          o.seq = ++unselectedOffset;
        }
      });
      var nextOrderSeq = getSortedOrders().filter(function (o) { return o.selected !== false; }).map(function (o) { return o.id; }).join(",");
      if (prevOrderSeq !== nextOrderSeq) {
        state.orders.forEach(function (o) {
          delete o.leg_km_override;
          delete o.return_km_override;
        });
        state.routeGeometry = null;
      }
      state.ltlOrderIds = opt.best.ltlOrderIds.slice();
      state.modeOverride = opt.best.ltlOrderIds.length > 0 ? "hybrid" : opt.best.mode;
    }
    return opt;
  }

  function computeResult() {
    var selected = state.orders.filter(function (o) { return o.selected !== false; });
    if (selected.length === 0) {
      return { ok: false, reason: "empty", message: "尚未勾選任何訂單，請至少勾選 1 筆以啟動試算。" };
    }
    try {
      var opt = syncAutoOptimization();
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
      return { ok: true, data: res, opt: opt };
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
    var rows = ["訂單,目的地,品項,數量,單位,配送碳排_kgCO2e,單位產品碳足跡_kgCO2e,碳排占比,順序,實重_kg,材積_CBM,計費重_kg,累計距_km,分攤運費_附加,原毛利_附加,真實淨利_附加,方案,碳排標準"];
    res.orders.forEach(function (o) {
      rows.push([
        o.id, o.stop, (o.item || "自訂品項").replace(/,/g, " "), o.qtyNum, o.unitLabel,
        o.co2e.toFixed(4), o.unitCo2e.toFixed(4), (o.co2Share * 100).toFixed(1) + "%",
        o.seq, o.w_kg, o.vol.toFixed(2), o.cw_kg.toFixed(1),
        o.cum_km.toFixed(1), o.allocatedCost.toFixed(1), o.gross, o.netProfit.toFixed(1),
        res.activeModeLabel, res.carbonStandard.key
      ].join(","));
    });
    downloadCsv("GreenERP_產品碳排分攤與運費明細.csv", rows.join("\n"));
    pushToast("已匯出產品碳排與運費明細 CSV");
  }

  function exportWritebackCsv(res) {
    var rows = ["訂單,目的地,品項,數量,單位,配送碳排_kgCO2e,單位產品碳足跡_kgCO2e,憑證編號,分攤運費_附加,原毛利_附加,真實淨利_附加,損益狀態"];
    res.orders.forEach(function (o) {
      rows.push([
        o.id, o.stop, (o.item || "自訂品項").replace(/,/g, " "), o.qtyNum, o.unitLabel,
        o.co2e.toFixed(4), o.unitCo2e.toFixed(4), "GERP-" + BASE.stockCode + "-2026-ORDER-" + o.id,
        o.allocatedCost.toFixed(1), o.gross, o.netProfit.toFixed(1),
        o.isLoss ? "隱藏虧損" : "正向獲利"
      ].join(","));
    });
    downloadCsv("GreenERP_車次碳排憑證與運費報表.csv", rows.join("\n"));
    pushToast("已匯出車次碳排與運費報表 CSV");
  }

  function handleCsvText(text, label) {
    try {
      var parsed = CALC.parseOrdersCsv(text).map(function (o) {
        return Object.assign({
          qty: 1,
          unitLabel: "批",
          unitWeightKg: o.w_kg,
          unitVolCbm: o.vol,
          grossOverride: true
        }, o);
      });
      state.orders = parsed;
      state.sourceLabel = label || ("自訂 " + parsed.length + " 筆");
      state.errorMsg = "";
      state.routeMode = "auto";
      state.modeOverride = null;
      state.ltlOrderIds = [];
      state.csvMenuOpen = false;
      render();
      pushToast("已匯入並自動最佳化：" + state.sourceLabel);
    } catch (err) {
      state.errorMsg = err && err.message ? err.message : "CSV 格式不符。";
      state.csvMenuOpen = false;
      render();
    }
  }

  // ========================================================================
  // Solid Standard SVG Pie Chart (Carbon Allocation Share — Contiguous Wedges)
  // ========================================================================

  function buildCarbonPieCard(res) {
    var palette = [
      "var(--series-1)", "var(--series-4)", "var(--series-3)",
      "var(--series-5)", "var(--series-2)", "var(--series-6)"
    ];
    var orders = res.orders.slice().sort(function (a, b) { return b.co2e - a.co2e; });
    var total = res.totals.total_co2e;
    var r = 92;
    var cx = 105;
    var cy = 105;

    var colorById = {};
    orders.forEach(function (o, idx) {
      colorById[o.id] = palette[idx % palette.length];
    });

    var startAngle = -Math.PI / 2;
    var slices = "";
    if (orders.length === 1) {
      slices = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + colorById[orders[0].id] + '" stroke="var(--bg-card)" stroke-width="2"/>';
    } else {
      orders.forEach(function (o) {
        var share = total > 0 ? o.co2e / total : 0;
        if (share <= 0) return;
        var sweep = share * Math.PI * 2;
        var endAngle = startAngle + sweep;
        var x1 = cx + r * Math.cos(startAngle);
        var y1 = cy + r * Math.sin(startAngle);
        var x2 = cx + r * Math.cos(endAngle);
        var y2 = cy + r * Math.sin(endAngle);
        var largeArc = sweep > Math.PI ? 1 : 0;
        var d = "M " + cx + " " + cy + " L " + x1.toFixed(2) + " " + y1.toFixed(2) +
          " A " + r + " " + r + " 0 " + largeArc + " 1 " + x2.toFixed(2) + " " + y2.toFixed(2) + " Z";
        slices += '<path d="' + d + '" fill="' + colorById[o.id] + '" stroke="var(--bg-card)" stroke-width="1.8" stroke-linejoin="round">' +
          "<title>訂單 " + esc(o.id + " · " + o.stop) + "：" + fmt3(o.co2e) + " kgCO₂e（" + (o.co2Share * 100).toFixed(1) + "%）</title></path>";
        startAngle = endAngle;
      });
    }

    var legendHtml = "";
    orders.forEach(function (o) {
      var pct = (o.co2Share * 100).toFixed(1);
      legendHtml += '<button type="button" class="donut-leg-item" data-jump-order="' + esc(o.id) + '">' +
        '<span class="donut-leg-left"><i class="donut-swatch" style="background:' + colorById[o.id] + '"></i>' + esc(o.id + " · " + o.stop) + "</span>" +
        '<span class="donut-leg-right">' + fmt3(o.co2e) + ' kg <span style="color:var(--ink-muted);font-weight:500;">(' + pct + "%)</span></span>" +
        "</button>";
    });

    return '<section class="card">' +
      '<div class="card-head" style="margin-bottom:10px;"><div><h2 class="card-title">各訂單配送碳排占比</h2><div class="card-sub">依物理實重逐段卸貨核算之 WTW 碳排比例（點圖例直達憑證）</div></div></div>' +
      '<div class="donut-wrap">' +
      '<div class="donut-svg-box">' +
      '<svg viewBox="0 0 210 210" role="img" aria-label="各訂單配送碳排分攤圓餅圖">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="var(--bg-subtle)"/>' +
      slices + "</svg>" +
      "</div>" +
      '<div class="pie-total-line">整趟總配送碳排：' + fmt3(total) + " kgCO₂e</div>" +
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
  // Header — Centered 4-Page Menu (Always Persistent) + Top-Right Prev/Next Controls
  // ========================================================================

  function renderHeader(outcome) {
    var canProceed = !outcome || outcome.ok;
    var navItemsHtml = STEP_META.map(function (s) {
      var isCurr = s.id === state.step;
      return '<button type="button" class="hp-item" data-go-step="' + s.id + '"' + (isCurr ? ' aria-current="page"' : "") + ">" +
        "<span>" + esc(s.label) + "</span></button>";
    }).join("");

    var prevStep = state.step > 1 ? STEP_META[state.step - 2] : null;
    var nextStep = state.step < 4 ? STEP_META[state.step] : null;

    var prevHtml = prevStep
      ? '<button type="button" class="header-step-btn" id="headerPrevBtn" data-go-step="' + prevStep.id + '">' + icon("arrowLeft", 14) + " 上一步</button>"
      : "";
    var nextHtml = nextStep
      ? '<button type="button" class="header-step-btn is-next" id="headerNextBtn" data-go-step="' + nextStep.id + '"' + (canProceed ? "" : " disabled") + '>下一步<span class="next-step-detail">：' + esc(nextStep.label) + "</span> " + icon("arrowRight", 14) + "</button>"
      : '<button type="button" class="header-step-btn is-next" id="headerPrintBtn">' + icon("printer", 14) + " 列印憑證</button>";

    return '<header class="app-header">' +
      '<div class="header-inner">' +
      '<div class="header-brand-col">' +
      '<button type="button" class="brand-btn" id="brandHomeBtn">' +
      '<span class="brand-mark">' + icon("leaf", 18) + "</span>" +
      '<span><span class="brand-name" style="display:block;">Green ERP</span><span class="brand-sub" style="display:block;">' + esc(BASE.company.replace("股份有限公司", "") + " · " + state.depot) + "</span></span>" +
      "</button></div>" +
      '<div class="header-nav-col">' +
      '<nav class="hp-nav" aria-label="功能頁面選單"><div class="hp-list" id="hpNavList">' +
      '<span class="hp-pill" id="hpPill" aria-hidden="true"></span>' +
      navItemsHtml +
      '<span class="hp-line" id="hpLine" aria-hidden="true"></span>' +
      "</div></nav></div>" +
      '<div class="header-actions-col">' + prevHtml + nextHtml + "</div>" +
      "</div></header>";
  }

  // ========================================================================
  // Module 1: 訂單池（SKU 單重×數量連動、長按拖曳改順序、表尾新增彈窗）
  // ========================================================================

  function renderOrdersSection(outcome) {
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
      var sku = getSkuById(o.skuId);
      var unitW = sku ? sku.unitWeightKg : (o.unitWeightKg || o.w_kg);
      var dimStr = (sku && sku.lengthCm)
        ? (sku.lengthCm + "×" + sku.widthCm + "×" + sku.heightCm + "cm")
        : (o.lengthCm ? (o.lengthCm + "×" + o.widthCm + "×" + o.heightCm + "cm") : ("單件 " + (o.unitVolCbm || o.vol).toFixed(2) + " m³"));
      var itemDesc = o.item
        ? (esc(o.item) + " · 單件 " + fmt1(unitW) + " kg｜" + esc(dimStr))
        : (esc(o.district || "自訂站點") + " · 材積 " + o.vol.toFixed(2) + " m³");
      var isMapTarget = state.mapOpen && state.mapTarget === o.id;

      var extraCols = isFull
        ? "<td>" + o.vol.toFixed(2) + "</td>" +
          "<td>" + fmt1(cw.vol_w_kg) + "</td>" +
          '<td><input type="number" min="0" step="0.1" class="inline-input" data-order-override="leg_km_override" data-oid="' + esc(o.id) + '" value="' + (o.leg_km_override > 0 ? o.leg_km_override : "") + '" placeholder="自動" aria-label="段距覆寫" /></td>' +
          '<td><input type="number" min="0" step="1" class="inline-input" data-order-override="ltlQuoteOverride" data-oid="' + esc(o.id) + '" value="' + (typeof o.ltlQuoteOverride === "number" ? o.ltlQuoteOverride : "") + '" placeholder="公式" aria-label="零擔實報價" /></td>'
        : "";

      var canResetGross = o.grossOverride && o.unitPrice > 0;

      return '<tr class="' + (isSel ? "" : "is-off") + '" data-drag-oid="' + esc(o.id) + '">' +
        '<td class="col-center"><input type="checkbox" class="order-cb" data-toggle-order="' + esc(o.id) + '"' + (isSel ? " checked" : "") + ' aria-label="勾選訂單 ' + esc(o.id) + '" /></td>' +
        '<td class="drag-cell"><span class="drag-handle" data-drag-handle="' + esc(o.id) + '" title="按住拖曳即可調整到第 1～' + sorted.length + ' 站" aria-label="按住拖曳調整訂單 ' + esc(o.id) + ' 順序">' + icon("grip", 14) + "<span>" + (idx + 1) + "</span></span></td>" +
        '<td class="col-left order-drag-zone" data-hold-drag="' + esc(o.id) + '" title="可長按此區拖曳改順序，或直接點文字框修改地址">' +
        '<div class="stop-edit-wrap"><span class="order-id-pill">' + esc(o.id) + '</span>' +
        '<input type="text" class="stop-input" list="knownStopsList" data-edit-stop="' + esc(o.id) + '" value="' + esc(o.stop) + '" aria-label="編輯訂單 ' + esc(o.id) + ' 目的地" />' +
        '<button type="button" class="pin-row-btn' + (isMapTarget ? " is-active" : "") + '" data-pick-map-target="' + esc(o.id) + '" aria-label="開啟地圖搜尋訂單 ' + esc(o.id) + ' 地址" title="在地圖搜尋這站地址">' + icon("mapPin", 15) + "</button></div>" +
        '<span class="cell-sub" style="padding-left:31px;">' + itemDesc + "</span></td>" +
        '<td><div class="qty-inline-wrap"><input type="number" min="1" step="1" class="qty-inline-input" data-edit-qty="' + esc(o.id) + '" value="' + (o.qty || 1) + '" aria-label="編輯訂單 ' + esc(o.id) + ' 數量" title="更改數量即自動重算實重、材積與原毛利" /><span class="qty-unit-lbl">' + esc(o.unitLabel || "件") + "</span></div></td>" +
        '<td><span class="cell-main">' + fmt1(cw.cw_kg) + ' kg</span><span class="cw-sub-row"><span>實重 ' + fmt0(o.w_kg) + " kg</span>" + dimBadge + "</span></td>" +
        '<td><span class="km-inline-wrap"><input type="number" min="0.1" step="0.1" class="inline-clean-num" data-edit-field="direct_km" data-oid="' + esc(o.id) + '" value="' + o.direct_km.toFixed(1) + '" aria-label="編輯訂單 ' + esc(o.id) + ' 直送距離" /><span>km</span></span></td>' +
        '<td><div class="gross-cell-wrap">$<input type="number" min="0" step="1" class="inline-clean-num" data-edit-field="gross" data-oid="' + esc(o.id) + '" value="' + Math.round(o.gross) + '" aria-label="編輯訂單 ' + esc(o.id) + ' 原毛利" title="預設為單件毛利 × 數量，也可手動覆寫議價毛利" />' +
        (canResetGross ? '<button type="button" class="gross-reset-btn" data-reset-gross="' + esc(o.id) + '" title="恢復為單件毛利 × 數量">還原</button>' : "") +
        "</div></td>" +
        extraCols +
        '<td class="col-center"><div class="row-act-btns">' +
        '<button type="button" class="btn-row-icon" data-open-edit-order="' + esc(o.id) + '" aria-label="編輯訂單 ' + esc(o.id) + '" title="開啟視窗編輯品項與規格">' + icon("edit", 14) + "</button>" +
        '<button type="button" class="btn-row-icon is-danger" data-delete-order="' + esc(o.id) + '" aria-label="刪除訂單 ' + esc(o.id) + '" title="刪除訂單">' + icon("trash", 14) + "</button>" +
        "</div></td>" +
        "</tr>";
    }).join("");

    var extraTh = isFull ? "<th>總材積 (m³)</th><th>材積重 (kg)</th><th>段距覆寫</th><th>零擔報價</th>" : "";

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

      mapPanelHtml = '<section class="map-panel" id="mapPanelBox" aria-label="地址搜尋與路線地圖">' +
        '<div class="map-panel-header">' +
        '<span class="map-panel-title">' + icon("mapPin", 16) + " 地址定位與路線地圖</span>" +
        '<button type="button" class="btn-close-map" id="closeMapPanelBtn" aria-label="收合地圖">' + icon("close", 14) + " 收合地圖</button>" +
        "</div>" +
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

    var sourcesTableHtml = '<div class="table-wrap"><table class="data-table"><thead><tr><th class="col-left">數據項目</th><th class="col-left">公開依據與數值來源</th><th class="col-left">系統套用公式</th></tr></thead><tbody>' +
      (BASE.dataSources || []).map(function (s) {
        return '<tr><td class="col-left"><span class="cell-main">' + esc(s.category) + '</span></td><td class="col-left" style="font-size:var(--text-sm);">' + esc(s.detail) + '</td><td class="col-left" style="font-size:var(--text-sm);color:var(--ink-secondary);">' + esc(s.usage) + "</td></tr>";
      }).join("") +
      "</tbody></table></div>";

    var selectedOrders = state.orders.filter(function (o) { return o.selected !== false; });
    var readyCount = selectedOrders.filter(function (o) {
      return Boolean(o.stop && String(o.stop).trim()) && Number(o.w_kg) > 0 && Number(o.direct_km) > 0 && Number(o.qty || 1) > 0;
    }).length;
    var dataHealthBadge = selCount > 0 && readyCount === selCount
      ? '<span class="badge badge-forest" id="activityDataBadge"><span class="dot"></span>活動數據 ' + readyCount + "/" + selCount + " 齊全 · 免司機補登</span>"
      : '<span class="badge badge-amber" id="activityDataBadge">尚缺 ' + Math.max(0, selCount - readyCount) + " 筆活動數據</span>";

    var routeBadgeHtml = state.routeMode === "auto"
      ? '<span class="badge badge-forest"><span class="dot"></span>減碳優先最佳路線</span>'
      : '<span class="badge badge-amber">手動拖曳／調整順序</span><button type="button" class="btn" id="restoreAutoTopBtn" style="min-height:32px;padding:4px 11px;font-size:13px;">' + icon("sparkle", 14) + " 恢復低碳最佳路線</button>";

    return '<section class="module-section" id="sec-orders" aria-label="訂單與數據"><div class="stage-wrap">' +
      '<div class="page-bar">' +
      '<div class="page-bar-left"><h1 class="page-title">訂單與活動數據</h1><span class="page-hint">對接 ERP 品項與地址自動換算實重、材積與里程（免司機補登），點右上「下一步：併單減碳決策」自動最佳化</span></div>' +
      '<div class="page-bar-actions">' +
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
      '<button type="button" class="menu-item-btn" id="restoreBaselineBtn"><span>載入德麥 2025 真實基準 6 筆</span>' + icon("rotate", 14) + "</button>" +
      '<button type="button" class="menu-item-btn is-muted" id="testBadCsvBtn"><span>測試異常格式檢核</span>' + icon("alert", 14) + "</button>" +
      "</div></div></div>" +
      "</div></div>" +
      alertHtml +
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
      '<label class="depot-inline-wrap"><span style="font-size:12px;color:var(--ink-muted);font-weight:600;">起點</span><input type="text" id="depotInput" class="depot-input" value="' + esc(state.depot) + '" aria-label="編輯出發倉庫地點" /><button type="button" class="pin-row-btn' + (state.mapOpen && state.mapTarget === "depot" ? " is-active" : "") + '" data-pick-map-target="depot" aria-label="在地圖搜尋出發起點" title="在地圖搜尋出發起點">' + icon("mapPin", 14) + "</button></label>" +
      "</div>" +
      '<div class="stat-value-row"><div class="stat-value">' + (outcome.ok ? renderAnimatedNum("s1_km", fmt1(tourKm), tourKm) : "—") + '<span class="stat-unit">km</span></div></div>' +
      '<div class="stat-foot"><span>含空車回程 ' + (outcome.ok ? fmt1(rtKm) + " km" : "—") + "</span></div>" +
      "</div>" +
      "</section>" +
      mapPanelHtml +
      datalistHtml +
      '<section class="card">' +
      '<div class="card-head">' +
      '<div><h2 class="card-title">待出貨訂單與活動數據清單</h2><div class="card-sub">長按站點列或拖曳左側 ⋮⋮ 可調整順序；品項與數量自動串聯實重、材積與道路里程</div></div>' +
      '<div class="route-status-bar">' + dataHealthBadge + routeBadgeHtml +
      '<label class="status-switch" title="切換表格顯示欄位數量">' +
      '<input type="checkbox" data-toggle-table="stage1"' + (isFull ? " checked" : "") + " />" +
      '<span class="sw-text-stack"><span class="sw-text-off">精簡欄</span><span class="sw-text-on">展開細項</span></span>' +
      '<span class="sw-track"><span class="sw-thumb"></span></span>' +
      "</label></div>" +
      "</div>" +
      '<div class="table-wrap"><table class="data-table" id="orderPoolTable"><thead><tr>' +
      '<th class="col-center">併單</th><th class="col-center">拖曳順序</th><th class="col-left">訂單與目的地（長按可拖動）</th><th>數量</th><th>計費重 (CW)</th><th>直送距</th><th>原毛利</th>' +
      extraTh +
      '<th class="col-center">操作</th>' +
      "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div>" +
      '<div class="table-footer-actions">' +
      '<div class="table-footer-btns">' +
      '<button type="button" class="btn btn-primary" id="openAddOrderBtn">' + icon("plus", 15) + " 新增訂單</button>" +
      '<button type="button" class="btn" id="openAddSkuBtn">' + icon("box", 15) + " 新增新品項（設定單重與長寬高）</button>" +
      "</div>" +
      '<span class="table-footer-hint">已內建 ' + state.skus.length + " 項品項規格（含德麥 5 項標準烘焙品項），免手動填寫 CBM 與油耗</span>" +
      "</div>" +
      "</section>" +
      renderAccordion("dataSources", "國際碳排標準與 2025 德麥真實數據依據", "ISO 14083 / DEFRA / GLEC × 德麥 114 年（2025）財報 67.80 億／毛利率 32.21%", sourcesTableHtml) +
      "</div></section>";
  }

  // ========================================================================
  // Module 2: 併單減碳決策（減碳優先＋兼顧成本，三方案碳排比對＋附加運費參考）
  // ========================================================================

  function renderFreightSection(outcome) {
    if (!outcome.ok) return renderFallbackSection("sec-freight", outcome);
    var res = outcome.data;
    var comp = res.comparison;
    var route = res.route;
    var cfg = state.pricing;
    var bestPlan = state.lastOptBest;

    var modes = [
      {
        key: "self",
        title: "自己送貨（含回程併車）",
        co2e: comp.self.totalCo2e,
        cost: comp.self.totalCost,
        scopeLabel: comp.self.scopeLabel,
        formula: "Scope 1 直達併車（先卸重貨低噸公里）· 附加運費 $" + fmt0(comp.self.dispatchFixedFee) + " + " + fmt1(comp.self.billedKm) + " km × $" + comp.self.perKmRate
      },
      {
        key: "outsource_charter",
        title: "外包整趟包車",
        co2e: comp.outsource_charter.totalCo2e,
        cost: comp.outsource_charter.totalCost,
        scopeLabel: comp.outsource_charter.scopeLabel,
        formula: "Scope 3 委外專車（同路徑物理碳排）· " + (comp.outsource_charter.isOverride
          ? "車行實報價 $" + fmt0(comp.outsource_charter.totalCost)
          : ("行情 $" + fmt0(comp.outsource_charter.pricing.baseFee) + " + " + fmt1(route.tour_km) + " km × $" + comp.outsource_charter.pricing.perKm))
      },
      {
        key: "outsource_ltl",
        title: "外包逐單零擔",
        co2e: comp.outsource_ltl.totalCo2e,
        cost: comp.outsource_ltl.totalCost,
        scopeLabel: comp.outsource_ltl.scopeLabel,
        formula: "Scope 3 集貨→轉運站→幹線多段轉運（GLEC v3.0 網路係數 ×" + comp.ltlCarbonFactor.toFixed(2) + "）"
      }
    ];

    var routeStopNames = (route.legs || []).map(function (l) { return l.to; });
    var ltlOrdersNow = res.orders.filter(function (o) { return o.deliveryChannel === "outsource_ltl"; });
    var selfRouteSummary = res.activeMode === "outsource_ltl"
      ? "自營車不出車（全數改交由外包逐單零擔轉運網路配送）"
      : ("自營貨車減碳巡迴順序：「" + esc(state.depot) + " → " + esc(routeStopNames.join(" → ")) + " → 返倉」（往返 " + fmt1(route.roundtrip_km) + " km，先卸重貨降低噸公里）");

    var splitLtlStripHtml = ltlOrdersNow.length > 0
      ? '<div class="split-ltl-box">' +
        '<span>' + icon("box", 15) + " 獨立外包零擔寄送（已抽離自營車路線）：</span>" +
        ltlOrdersNow.map(function (o) {
          return '<span class="split-ltl-chip">訂單 ' + esc(o.id + " · " + o.stop) + "（碳排 " + fmt3(o.co2e) + " kg · 附加 $" + fmt1(o.allocatedCost) + "）</span>";
        }).join("") +
        "</div>"
      : "";

    var co2VsLtlText = comp.outsource_ltl.totalCo2e > res.totals.total_co2e + 0.001
      ? ("較全委外零擔減碳 -" + ((comp.outsource_ltl.totalCo2e - res.totals.total_co2e) / comp.outsource_ltl.totalCo2e * 100).toFixed(1) + "%")
      : (res.activeMode === "outsource_ltl" ? "Scope 3 轉運網路基準" : "與零擔相當");

    var optCardHtml = '<section class="opt-card" aria-label="目前自動減碳最佳化摘要">' +
      '<div class="opt-head">' +
      '<div>' +
      '<div class="opt-title">' + icon("sparkle", 18) + (state.routeMode === "auto" ? "已自動套用減碳優先＋兼顧成本最佳排程" : "目前採用手動調整路線／派送配置") + "</div>" +
      '<div class="opt-desc">' + (state.routeMode === "auto"
        ? "系統已依物理實重先卸重貨並比較三方案碳排與運費，自動套用最低碳排且兼顧成本之併車方案；你也可於下方自由微調單筆派送方式。"
        : "目前依照你手動拖曳順序或切換派送方式即時重算碳排與運費；若想切回系統減碳最佳排程，點右側即可一鍵恢復。") + "</div>" +
      "</div>" +
      '<div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
      (state.routeMode === "auto"
        ? '<span class="badge badge-forest"><span class="dot"></span>減碳最佳化生效中</span>'
        : '<button type="button" class="btn btn-forest" id="restoreAutoFreightBtn">' + icon("sparkle", 15) + " 恢復減碳最佳化</button>") +
      "</div></div>" +
      '<div class="opt-metrics-3">' +
      '<div class="opt-metric"><div class="opt-metric-k">整趟總碳排（核心指標）</div><div class="opt-metric-v txt-forest">' + fmt3(res.totals.total_co2e) + ' kgCO₂e <span style="font-size:12px;font-weight:600;color:var(--ink-secondary);">· ' + esc(co2VsLtlText) + "</span></div></div>" +
      '<div class="opt-metric"><div class="opt-metric-k">採用模式與載貨里程</div><div class="opt-metric-v">' + esc(res.activeModeLabel) + " · " + fmt1(route.tour_km) + " km</div></div>" +
      '<div class="opt-metric"><div class="opt-metric-k">附加參考：總運費與預估淨利</div><div class="opt-metric-v">NT$ ' + fmt1(res.totals.total_cost) + ' <span style="font-size:12px;font-weight:600;" class="' + (res.totals.total_net < 0 ? "txt-crimson" : "txt-forest") + '">· 淨利 ' + sfmt1(res.totals.total_net) + " 元</span></div></div>" +
      "</div>" +
      '<div class="split-route-box">' +
      '<div class="opt-route-line">' + selfRouteSummary + "</div>" +
      splitLtlStripHtml +
      "</div>" +
      "</section>";

    var cardsHtml = modes.map(function (m) {
      var isAct = res.activeMode === m.key;
      var isBestCo2 = comp.lowestCo2Mode === m.key;
      var co2Diff = m.co2e - comp.lowestCo2;
      var badge = isBestCo2
        ? '<span class="badge badge-forest"><span class="dot"></span>低碳最優</span>'
        : (isAct ? '<span class="badge badge-amber">目前採用</span>' : '<span class="badge">' + esc(m.scopeLabel.split(" ")[0] + " " + m.scopeLabel.split(" ")[1]) + "</span>");
      var co2Delta = co2Diff <= 0.001
        ? (comp.co2SavedVsLtl > 0.001 && m.key !== "outsource_ltl"
            ? ("較零擔減碳 -" + fmt3(comp.co2SavedVsLtl) + " kg（-" + (comp.co2SavedPctVsLtl * 100).toFixed(1) + "%）")
            : "本批最低總碳排")
        : ("比最低碳多排 +" + fmt3(co2Diff) + " kgCO₂e（+" + ((co2Diff / Math.max(0.0001, comp.lowestCo2)) * 100).toFixed(1) + "%）");

      return '<button type="button" class="mode-card' + (isAct ? " is-active" : "") + '" data-select-mode="' + m.key + '" aria-pressed="' + (isAct ? "true" : "false") + '">' +
        '<div><div class="mode-top"><span class="mode-name">' + esc(m.title) + "</span>" + badge + "</div>" +
        '<div class="mode-price">' + renderAnimatedNum("s2_" + m.key, fmt3(m.co2e), m.co2e) + '<span class="stat-unit">kgCO₂e</span></div>' +
        '<div class="mode-delta">' + esc(co2Delta) + "</div>" +
        '<div class="mode-secondary-cost">附加運費：NT$ ' + fmt0(m.cost) + "</div></div>" +
        '<div class="mode-formula">' + esc(m.formula) + "</div>" +
        "</button>";
    }).join("");

    // Per-order Mutually Exclusive Segmented Dispatch Choice ([ 併車自送 | 改派零擔 ])
    var bestLtlSet = {};
    if (bestPlan && bestPlan.ltlOrderIds) {
      bestPlan.ltlOrderIds.forEach(function (id) { bestLtlSet[id] = true; });
    }
    var ltlMap = {};
    comp.outsource_ltl.breakdown.forEach(function (item) { ltlMap[item.id] = item; });

    // Clear Before -> After Impact Feedback Card (Carbon-First!)
    var dc = state.lastDispatchChange;
    var impactCardHtml = "";
    if (dc) {
      var isLowerCo2 = dc.co2Diff < -0.0005;
      var co2Tag = Math.abs(dc.co2Diff) < 0.0005
        ? '<span class="delta-pill is-save">碳排持平</span>'
        : (isLowerCo2
            ? '<span class="delta-pill is-save">減碳 -' + fmt3(Math.abs(dc.co2Diff)) + " kg</span>"
            : '<span class="delta-pill is-extra">增排 +' + fmt3(dc.co2Diff) + " kg</span>");
      var isCheaper = dc.costDiff < -0.05;
      var costTag = Math.abs(dc.costDiff) < 0.05
        ? '<span class="delta-pill is-save">持平</span>'
        : (isCheaper
            ? '<span class="delta-pill is-save">-$' + fmt1(Math.abs(dc.costDiff)) + "</span>"
            : '<span class="delta-pill is-extra">+$' + fmt1(dc.costDiff) + "</span>");
      var routeActionDesc = dc.toChannel === "ltl"
        ? ("自營車不再前往「" + esc(dc.stop) + "」")
        : ("「" + esc(dc.stop) + "」重新併入自營車巡迴");
      var kmDesc = Math.abs(dc.kmDiff) < 0.05
        ? ("往返維持 " + fmt1(dc.afterRoundtripKm) + " km")
        : (dc.kmDiff < 0
            ? ("往返 " + fmt1(dc.beforeRoundtripKm) + " → " + fmt1(dc.afterRoundtripKm) + " km（少跑 " + fmt1(Math.abs(dc.kmDiff)) + " km）")
            : ("往返 " + fmt1(dc.beforeRoundtripKm) + " → " + fmt1(dc.afterRoundtripKm) + " km（多跑 " + fmt1(dc.kmDiff) + " km）"));

      impactCardHtml = '<div class="dispatch-impact-card' + (isLowerCo2 ? " is-better" : "") + '" id="dispatchImpactCard" role="status">' +
        '<div class="dispatch-impact-head">' +
        '<div class="dispatch-impact-title">' + icon("leaf", 17) + " 剛剛的改動影響：訂單 " + esc(dc.oid + "（" + dc.stop + "）") + "已改為「" + (dc.toChannel === "ltl" ? "改派外包零擔" : "併車自送") + "」</div>" +
        '<button type="button" class="btn" id="dismissImpactBtn" style="min-height:30px;padding:3px 10px;font-size:12px;">關閉摘要</button>' +
        "</div>" +
        '<div class="dispatch-impact-grid">' +
        '<div class="dispatch-impact-cell"><div class="dispatch-impact-k">1. 整趟總碳排變化（主軸）</div><div class="dispatch-impact-v">' + fmt3(dc.beforeTotalCo2e) + " → " + fmt3(dc.afterTotalCo2e) + " kg" + co2Tag + '</div><div class="dispatch-impact-sub">訂單 ' + esc(dc.oid) + " 本身碳排：" + fmt3(dc.beforeOrderCo2e) + " → " + fmt3(dc.afterOrderCo2e) + " kgCO₂e</div></div>" +
        '<div class="dispatch-impact-cell"><div class="dispatch-impact-k">2. 自營貨車路線變化</div><div class="dispatch-impact-v">' + routeActionDesc + '</div><div class="dispatch-impact-sub">' + kmDesc + "</div></div>" +
        '<div class="dispatch-impact-cell"><div class="dispatch-impact-k">3. 附加參考：運費與淨利變化</div><div class="dispatch-impact-v">運費 $' + fmt1(dc.beforeTotalCost) + " → $" + fmt1(dc.afterTotalCost) + costTag + '</div><div class="dispatch-impact-sub">總淨利：' + sfmt1(dc.beforeTotalNet) + " → " + sfmt1(dc.afterTotalNet) + " 元</div></div>" +
        "</div></div>";
    }

    var dispatchRowsHtml = res.orders.map(function (o) {
      var isCurrentlyLtl = o.deliveryChannel === "outsource_ltl";
      var optSuggestsLtl = Boolean(bestLtlSet[o.id]) || (bestPlan && bestPlan.mode === "outsource_ltl");
      var isJustChanged = dc && dc.oid === o.id;
      var statusBadge = isCurrentlyLtl
        ? '<span class="badge badge-amber">Scope 3 外包零擔（×1.60 轉運係數）</span>'
        : '<span class="badge badge-forest">Scope 1 併入自營車巡迴</span>';
      var optNote = optSuggestsLtl !== isCurrentlyLtl
        ? ' <span class="badge">系統原建議：' + (optSuggestsLtl ? "零擔" : "併車自送") + "</span>"
        : "";
      var standLtl = ltlMap[o.id] || { cost: 0, co2e: 0 };
      var inlineDelta = "";
      if (isJustChanged) {
        var ocd = dc.afterOrderCo2e - dc.beforeOrderCo2e;
        if (Math.abs(ocd) >= 0.0005) {
          inlineDelta = ocd < 0
            ? '<span class="delta-pill is-save">-' + fmt3(Math.abs(ocd)) + " kg</span>"
            : '<span class="delta-pill is-extra">+' + fmt3(ocd) + " kg</span>";
        }
      }

      return '<tr class="' + (isJustChanged ? "dispatch-row-flash" : "") + '">' +
        '<td class="col-left"><span class="cell-main">訂單 ' + esc(o.id + " · " + o.stop) + '</span><span class="cell-sub">' + statusBadge + optNote + "</span></td>" +
        '<td class="dispatch-weight-cell">' + fmt0(o.w_kg) + ' kg<span class="cell-sub">計費重 ' + fmt0(o.cw_kg) + " kg</span></td>" +
        "<td><strong>" + fmt3(o.co2e) + " kg</strong>" + inlineDelta + "</td>" +
        "<td>" + fmt3(standLtl.co2e) + " kg</td>" +
        "<td>$" + fmt1(o.allocatedCost) + "</td>" +
        '<td class="col-center"><div class="seg-choice" role="group" aria-label="訂單 ' + esc(o.id) + ' 派送方式">' +
        '<button type="button" class="seg-choice-btn is-self' + (!isCurrentlyLtl ? " is-active" : "") + '" data-set-dispatch="' + esc(o.id) + '" data-channel="self" aria-pressed="' + (!isCurrentlyLtl ? "true" : "false") + '">併車自送</button>' +
        '<button type="button" class="seg-choice-btn is-ltl' + (isCurrentlyLtl ? " is-active" : "") + '" data-set-dispatch="' + esc(o.id) + '" data-channel="ltl" aria-pressed="' + (isCurrentlyLtl ? "true" : "false") + '">改派零擔</button>' +
        "</div></td>" +
        "</tr>";
    }).join("");

    var dispatchDetailHtml = impactCardHtml +
      '<p style="font-size:var(--text-sm);color:var(--ink-secondary);margin:0 0 12px 0;">系統已依「減碳優先＋兼顧成本」預設每筆最合適之派送方式；切換任一筆「併車自送 / 改派零擔」，上方立即呈現總碳排、路線里程與附加運費的前後變動。</p>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th class="col-left">訂單與目前配送狀態</th><th>實重 / 計費重</th><th>目前配送碳排</th><th>單筆零擔碳排</th><th>附加：分攤運費</th><th class="col-center">派送方式（二選一）</th></tr></thead><tbody>' +
      dispatchRowsHtml + "</tbody></table></div>";

    var maxCo2 = modes.reduce(function (mx, m) { return Math.max(mx, m.co2e); }, 0.1);
    var capsuleHtml = modes.map(function (m) {
      var pct = Math.max(8, (m.co2e / maxCo2) * 100);
      var isAct = res.activeMode === m.key;
      var diff = m.co2e - comp.lowestCo2;
      var ratioTxt = diff <= 0.001
        ? ("最低碳基準 · 運費 $" + fmt0(m.cost))
        : ("+" + ((diff / Math.max(0.0001, comp.lowestCo2)) * 100).toFixed(1) + "% 碳排 · 運費 $" + fmt0(m.cost));
      return '<div class="capsule-row">' +
        '<div class="capsule-name">' + esc(m.title) + "</div>" +
        '<div class="capsule-track"><div class="capsule-fill' + (isAct ? " is-active" : (m.key === "outsource_ltl" ? " is-amber" : "")) + '" style="width:' + pct.toFixed(1) + '%"></div></div>' +
        '<div class="capsule-val">' + fmt3(m.co2e) + " kgCO₂e<span>" + esc(ratioTxt) + "</span></div>" +
        "</div>";
    }).join("");

    var routeHtml = '<div class="route-strip"><div class="route-stop is-depot">' + esc(route.depot) + "<small>出發</small></div>";
    route.legs.forEach(function (l) {
      routeHtml += '<div class="route-leg-arrow"><span>' + l.leg_km.toFixed(1) + ' km</span><span class="route-leg-line"></span></div>';
      routeHtml += '<div class="route-stop">' + esc(l.to) + "<small>卸 " + esc(l.unloadOrderIds.join("+")) + "</small></div>";
    });
    routeHtml += '<div class="route-leg-arrow"><span>回 ' + route.return_km.toFixed(1) + ' km</span><span class="route-leg-line"></span></div>';
    routeHtml += '<div class="route-stop is-depot">' + esc(route.depot) + "<small>空車返倉</small></div></div>";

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

    return '<section class="module-section" id="sec-freight" aria-label="併單減碳決策"><div class="stage-wrap">' +
      '<div class="page-bar">' +
      '<div class="page-bar-left"><h2 class="page-title">併單減碳決策與三方案比對</h2><span class="page-hint">以 ISO 14083 WTW 總碳排為優先準則並附帶三方案運費參考，解決人工併單難以量化的痛點</span></div>' +
      "</div>" +
      optCardHtml +
      '<section class="mode-grid-3" role="group" aria-label="三種出貨方案">' + cardsHtml + "</section>" +
      '<section class="card">' +
      '<div class="card-head" style="margin-bottom:12px;"><div><h3 class="card-title">三方案總碳排差距圖（核心指標）</h3><div class="card-sub">比較同一批 ' + res.totals.orderCount + " 筆訂單的 WTW 總碳排：<strong>條柱越短越低碳</strong>，深綠為目前採用方案（右側附註附加運費）</div></div></div>" +
      '<div class="capsule-list">' + capsuleHtml + "</div>" +
      "</section>" +
      renderAccordion("hybridDetail", "各單派送方式（預設減碳最佳化，可自由切換併車自送／改派零擔）", "目前 " + res.orders.filter(function (o) { return o.deliveryChannel === "outsource_ltl"; }).length + " 筆改派零擔", dispatchDetailHtml) +
      renderAccordion("routeDetail", "自營車巡迴路線與各段里程", "順向 " + fmt1(route.tour_km) + " km · 含回程 " + fmt1(route.roundtrip_km) + " km", routeHtml) +
      renderAccordion("pricingEditor", "附加參數：自訂企業合約運費與車行報價", "預設台灣市場行情，修改立即重算", pricingHtml) +
      "</div></section>";
  }

  // ========================================================================
  // Module 3: 產品碳排分攤（訂單與單件產品配送碳足跡為主軸＋附加運費對照）
  // ========================================================================

  function renderCarbonSection(outcome) {
    if (!outcome.ok) return renderFallbackSection("sec-carbon", outcome);
    var res = outcome.data;
    var tot = res.totals;
    var isFull = state.tableExpanded.stage3;
    var isLtl = res.activeMode === "outsource_ltl";
    var chartTab = state.stage3ChartTab === "margin" ? "margin" : "footprint";

    var carbonTabs = [
      { k: "defra_2024", lbl: "DEFRA" },
      { k: "glec_v3", lbl: "GLEC" }
    ].map(function (c) {
      return '<button type="button" class="t-tab' + (state.carbonStandard === c.k ? " is-active" : "") + '" data-carbon-std="' + c.k + '" aria-pressed="' + (state.carbonStandard === c.k ? "true" : "false") + '">' + c.lbl + "</button>";
    }).join("");

    var rightTabsHtml = [
      { k: "footprint", lbl: "產品碳足跡" },
      { k: "margin", lbl: "運費與毛利（附加）" }
    ].map(function (t) {
      return '<button type="button" class="t-tab' + (chartTab === t.k ? " is-active" : "") + '" data-chart-tab="' + t.k + '" aria-pressed="' + (chartTab === t.k ? "true" : "false") + '">' + t.lbl + "</button>";
    }).join("");

    var maxUnitOrder = res.orders.reduce(function (best, o) {
      return (!best || o.unitCo2e > best.unitCo2e) ? o : best;
    }, null);

    var rightChartBody = "";
    if (chartTab === "footprint") {
      var maxCo2 = res.orders.reduce(function (m, o) { return Math.max(m, o.co2e); }, 0.01);
      rightChartBody = '<div class="chart-caption-line"><strong>圖表說明：</strong>系統依每段物理實重自動分攤整筆配送碳排，再除以數量直接產出<strong>單件產品配送碳足跡（kgCO₂e／袋或箱）</strong>，解決現行難以分攤至產品層級的痛點（點擊列查憑證）。</div>' +
        '<div class="track-rows">' +
        res.orders.map(function (o) {
          var pctBar = Math.max(6, (o.co2e / maxCo2) * 86);
          var shortItem = (o.item || "自訂品項").replace(/\s*\([^)]*\)/g, "");
          return '<div class="footprint-row" data-jump-order="' + esc(o.id) + '">' +
            '<div class="leg-label">訂單 ' + esc(o.id + " · " + o.stop.replace("車站", "")) + "<small>" + esc(shortItem) + " × " + o.qtyNum + esc(o.unitLabel) + "</small></div>" +
            '<div class="footprint-bar-col">' +
            '<div class="dual-bar-line"><div class="dual-bar-fill is-ok" style="width:' + pctBar.toFixed(1) + '%"></div><span class="dual-bar-val">' + fmt3(o.co2e) + " kgCO₂e（" + (o.co2Share * 100).toFixed(1) + "%）</span></div>" +
            "</div>" +
            '<div class="footprint-unit-col"><span class="unit-co2-pill">單件 ' + fmt4(o.unitCo2e) + " kg/" + esc(o.unitLabel) + "</span></div>" +
            "</div>";
        }).join("") +
        "</div>";
    } else {
      var maxMoney = res.orders.reduce(function (m, o) { return Math.max(m, o.gross, o.allocatedCost); }, 500);
      rightChartBody = '<div class="chart-caption-line"><strong>附加財務參考：</strong>每筆訂單原毛利（灰條）與動態分攤運費（綠／紅條）直接對照，協助順帶揪出遠距輕泡單的隱形運費虧損（點擊列查憑證）。</div>' +
        '<div class="track-rows">' +
        res.orders.map(function (o) {
          var gp = Math.max(4, (o.gross / maxMoney) * 82);
          var cp = Math.max(4, (o.allocatedCost / maxMoney) * 82);
          return '<div class="margin-row' + (o.isLoss ? " is-loss" : "") + '" data-jump-order="' + esc(o.id) + '">' +
            '<div class="leg-label">訂單 ' + esc(o.id + " · " + o.stop.replace("車站", "")) + "<small>計費重 " + fmt0(o.cw_kg) + " kg</small></div>" +
            '<div class="dual-bars">' +
            '<div class="dual-bar-line"><div class="dual-bar-fill is-gross" style="width:' + gp.toFixed(1) + '%"></div><span class="dual-bar-val">原毛利 $' + fmt0(o.gross) + "</span></div>" +
            '<div class="dual-bar-line"><div class="dual-bar-fill ' + (o.isLoss ? "is-loss" : "is-ok") + '" style="width:' + cp.toFixed(1) + '%"></div><span class="dual-bar-val">分攤運費 $' + fmt1(o.allocatedCost) + "</span></div>" +
            "</div>" +
            '<div class="margin-net ' + (o.isLoss ? "txt-crimson" : "txt-forest") + '">' + sfmt1(o.netProfit) + " ›</div>" +
            "</div>";
        }).join("") +
        '</div><div class="chart-legend-inline">' +
        '<span class="legend-chip"><i class="donut-swatch" style="background:var(--oat)"></i>原始毛利（32.21%）</span>' +
        '<span class="legend-chip"><i class="donut-swatch" style="background:var(--forest)"></i>分攤運費（正淨利）</span>' +
        '<span class="legend-chip"><i class="donut-swatch" style="background:var(--crimson)"></i>分攤運費（虧損）</span>' +
        "</div>";
    }

    var rowsHtml = res.orders.map(function (o) {
      var netHtml = o.isLoss
        ? '<span class="badge badge-crimson"><span class="dot"></span>' + sfmt1(o.netProfit) + "</span>"
        : '<span class="txt-forest">' + sfmt1(o.netProfit) + "</span>";
      var extraCols = isFull
        ? "<td>" + fmt0(o.w_kg) + "</td><td>" + fmt1(o.cw_kg) + "</td><td>" + o.cum_km.toFixed(1) + "</td><td>$" + fmt0(o.gross) + "</td><td>" + netHtml + "</td>"
        : "";
      var chTag = o.deliveryChannel === "outsource_ltl" && res.activeMode === "hybrid"
        ? ' <span class="badge badge-amber">零擔分流</span>'
        : "";
      var shortItem = (o.item || "自訂品項").replace(/\s*\([^)]*\)/g, "");
      return '<tr class="is-click" data-jump-order="' + esc(o.id) + '">' +
        '<td class="col-left"><span class="cell-main">訂單 ' + esc(o.id) + " · " + esc(o.stop) + chTag + '</span><span class="cell-sub">' + esc(shortItem) + "</span></td>" +
        "<td>" + o.qtyNum + " " + esc(o.unitLabel) + "</td>" +
        '<td><strong class="txt-forest">' + fmt3(o.co2e) + "</strong></td>" +
        '<td><span class="unit-co2-pill">' + fmt4(o.unitCo2e) + " /" + esc(o.unitLabel) + "</span></td>" +
        "<td>" + (o.co2Share * 100).toFixed(1) + "%</td>" +
        "<td>$" + fmt1(o.allocatedCost) + (o.isLoss ? ' <span class="badge badge-crimson" title="運費高於原毛利">虧損</span>' : "") + "</td>" +
        extraCols +
        "</tr>";
    }).join("");

    var extraTh = isFull ? "<th>實重 (kg)</th><th>計費重 (kg)</th><th>累計距</th><th>原毛利</th><th>真實淨利</th>" : "";
    var extraFoot = isFull ? "<td>" + fmt0(tot.total_w_kg) + "</td><td>" + fmt1(tot.total_cw_kg) + "</td><td>" + fmt1(tot.tour_km) + "</td><td>$" + fmt0(tot.total_gross) + '</td><td class="' + (tot.total_net < 0 ? "txt-crimson" : "txt-forest") + '">' + sfmt1(tot.total_net) + "</td>" : "";

    var legDetailHtml = '<div class="leg-explain-callout"><strong>逐段卸貨碳排核算說明：</strong>車輛每完成一站卸貨，車上實重即隨之遞減。各路段碳排僅由<strong>該段仍在車上的訂單</strong>依物理實重比例共同分攤，卸貨後不再計入後續段碳排，因此各產品加總與全車總碳排誤差嚴格為 0.000。</div>' +
      '<div class="formula-bar code-id">碳排（主軸）：E_i = Σ [ (W_onboard / 1000) × d_j × EF × (W_i / W_onboard) ] ， 單位產品碳足跡 = E_i / Qty_i<br/>運費（附加）：C_leg(j) = C_total × (d_j / D_tour) ， C_i = Σ [ C_leg(j) × CW_i / Σ(CW_onboard) ]</div>' +
      (isLtl
        ? '<p style="font-size:var(--text-sm);color:var(--ink-secondary);">目前為外包零擔模式，各單依物理實重、直送距離與 GLEC v3.0 轉運網路係數 (×' + CALC.LTL_CARBON_FACTOR.toFixed(2) + ") 獨立核算碳排。</p>"
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th class="col-center">段</th><th class="col-left">起訖站點</th><th>段距</th><th class="col-left">該段在車共同分攤訂單</th><th>在車實重(t)</th><th>段延噸公里</th><th>段碳排 (kg)</th><th>附加：整車段費</th></tr></thead><tbody>' +
          res.routeLegs.map(function (l) {
            return "<tr><td class='col-center'>" + l.legIndex + "</td><td class='col-left'>" + esc(l.from + " → " + l.to) + "</td><td>" + l.leg_km.toFixed(1) + "</td><td class='col-left'>" + esc(l.onboardOrderIds.join(", ")) + "</td><td>" + l.onboard_w_ton.toFixed(3) + "</td><td>" + l.legTkm.toFixed(3) + "</td><td><strong>" + l.legCo2e.toFixed(4) + "</strong></td><td>$" + fmt1(l.legCost) + "</td></tr>";
          }).join("") + "</tbody></table></div>");

    return '<section class="module-section" id="sec-carbon" aria-label="產品碳排分攤"><div class="stage-wrap">' +
      '<div class="page-bar">' +
      '<div class="page-bar-left"><h2 class="page-title">產品碳排分攤與單件碳足跡</h2><span class="page-hint">' + esc(res.activeModeLabel) + " · ISO 14083 總和誤差 0.000</span></div>" +
      '<div class="page-bar-actions glide-bar" data-glide-bar>' +
      '<span class="glide-tt" aria-hidden="true"></span>' +
      '<button type="button" class="btn" id="exportAllocBtn" aria-label="匯出產品碳排與運費明細 CSV">' + icon("download", 15) + " 匯出 CSV</button>" +
      "</div></div>" +
      '<section class="stat-grid-3">' +
      '<div class="stat-card is-forest">' +
      '<div class="stat-head"><span class="stat-label">運輸段總碳排（主軸）</span>' +
      '<div class="t-tabs is-compact" data-sliding-tabs="carbonStd"><span class="t-tabs-pill"></span>' + carbonTabs + "</div>" +
      "</div>" +
      '<div class="stat-value-row"><div class="stat-value">' + renderAnimatedNum("s3_co2", fmt3(tot.total_co2e), tot.total_co2e) + '<span class="stat-unit">kgCO₂e</span></div></div>' +
      '<div class="stat-foot"><span>' + fmt3(tot.total_tkm) + " t·km · 係數 " + res.carbonStandard.ef + "</span></div>" +
      "</div>" +
      '<div class="stat-card">' +
      '<div class="stat-head"><span class="stat-label">平均單位產品碳足跡</span><span class="badge badge-forest">共 ' + tot.totalQty + " 件／袋／箱</span></div>" +
      '<div class="stat-value-row"><div class="stat-value">' + renderAnimatedNum("s3_unit_co2", fmt4(tot.avgUnitCo2e), tot.avgUnitCo2e) + '<span class="stat-unit">kgCO₂e/件</span></div></div>' +
      '<div class="stat-foot"><span>' + (maxUnitOrder ? ("最高：訂單 " + esc(maxUnitOrder.id) + "（" + fmt4(maxUnitOrder.unitCo2e) + " kg/" + esc(maxUnitOrder.unitLabel) + "）") : "依物理實重分攤") + "</span></div>" +
      "</div>" +
      '<div class="stat-card ' + (tot.hiddenLossCount > 0 ? "is-crimson" : "") + '">' +
      '<div class="stat-head"><span class="stat-label">附加：總分攤運費</span><span class="badge ' + (tot.hiddenLossCount > 0 ? "badge-crimson" : "badge-forest") + '">' + (tot.hiddenLossCount > 0 ? (tot.hiddenLossCount + " 筆運費高於毛利") : "全數正獲利") + "</span></div>" +
      '<div class="stat-value-row"><div class="stat-value">NT$ ' + renderAnimatedNum("s3_cost", fmt1(tot.total_cost), tot.total_cost) + "</div></div>" +
      '<div class="stat-foot"><span>' + (tot.hiddenLossCount ? ("附加提醒：訂單 " + tot.lossOrderIds.join("、") + " 實虧 -$" + fmt1(tot.hiddenLossSum)) : "總淨利 +$" + fmt1(tot.total_net)) + "</span></div>" +
      "</div>" +
      "</section>" +
      '<section class="analytics-split">' +
      buildCarbonPieCard(res) +
      '<div class="card">' +
      '<div class="card-head"><div><h3 class="card-title">' + (chartTab === "footprint" ? "各產品配送碳排與單件碳足跡" : "附加參考：各單原毛利 vs. 分攤運費") + '</h3></div>' +
      '<div class="t-tabs is-compact" data-sliding-tabs="stage3Chart"><span class="t-tabs-pill"></span>' + rightTabsHtml + "</div>" +
      "</div>" +
      rightChartBody +
      "</div></section>" +
      '<section class="card">' +
      '<div class="card-head"><div><h3 class="card-title">訂單與產品碳排分攤明細</h3><div class="card-sub">點擊任一列即可跳轉檢視該筆 ISO 14083 訂單碳排憑證與附加財務回寫</div></div>' +
      '<label class="status-switch"><input type="checkbox" data-toggle-table="stage3"' + (isFull ? " checked" : "") + ' /><span class="sw-text-stack"><span class="sw-text-off">精簡 6 欄</span><span class="sw-text-on">完整 11 欄</span></span><span class="sw-track"><span class="sw-thumb"></span></span></label>' +
      "</div>" +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th class="col-left">訂單與產品</th><th>數量</th><th>配送碳排 (kg)</th><th>單件碳足跡</th><th>碳排占比</th><th>分攤運費（附加）</th>' + extraTh + "</tr></thead><tbody>" +
      rowsHtml +
      '</tbody><tfoot><tr><td class="col-left">合計（' + tot.orderCount + " 筆）</td><td>" + tot.totalQty + " 件</td><td><strong>" + fmt3(tot.total_co2e) + "</strong></td><td>均 " + fmt4(tot.avgUnitCo2e) + "</td><td>100.0%</td><td>$" + fmt1(tot.total_cost) + "</td>" + extraFoot + "</tr></tfoot></table></div>" +
      "</section>" +
      renderAccordion("legBreakdown", "ISO 14083 核心公式與各路段逐段卸貨載重明細", "查看每段在車實重遞減與碳排分攤過程", legDetailHtml) +
      "</div></section>";
  }

  // ========================================================================
  // Module 4: 碳排憑證與報表（ISO 14083 產品與訂單級憑證為主＋附加毛利回寫參考）
  // ========================================================================

  function renderProfitSection(outcome) {
    if (!outcome.ok) return renderFallbackSection("sec-profit", outcome);
    var res = outcome.data;
    var tot = res.totals;
    var sel = res.orders.find(function (o) { return o.id === state.selectedOrderId; }) || res.orders[res.orders.length - 1];
    var ratioPct = sel.gross > 0 ? (sel.allocatedCost / sel.gross) * 100 : 100;
    var fillPct = Math.min(100, Math.max(4, ratioPct));
    var certCode = "GERP-" + BASE.stockCode + "-2026-ORDER-" + sel.id;
    var selScopeText = sel.deliveryChannel === "outsource_ltl"
      ? ("Scope 3 委外零擔（GLEC ×" + CALC.LTL_CARBON_FACTOR.toFixed(2) + "）")
      : (sel.deliveryChannel === "outsource_charter" ? "Scope 3 委外整趟包車" : "Scope 1 自營併車巡迴");
    var selFormulaLine = sel.deliveryChannel === "outsource_ltl"
      ? ((sel.w_kg / 1000).toFixed(3) + " t × " + sel.cum_km.toFixed(1) + " km × " + res.carbonStandard.ef + " × " + CALC.LTL_CARBON_FACTOR.toFixed(2))
      : ((sel.w_kg / 1000).toFixed(3) + " t × " + sel.cum_km.toFixed(1) + " km × " + res.carbonStandard.ef + " kgCO₂e/tkm");

    var chipsHtml = res.orders.map(function (o) {
      var isAct = o.id === sel.id;
      return '<button type="button" class="order-chip' + (isAct ? " is-active" : "") + '" data-pick-order="' + esc(o.id) + '" aria-pressed="' + (isAct ? "true" : "false") + '">' +
        '<span class="order-chip-name">' + esc(o.id + " · " + o.stop) + "</span>" +
        '<span class="order-chip-net txt-forest">' + fmt3(o.co2e) + " kg</span>" +
        "</button>";
    }).join("");

    var advice = sel.isLoss
      ? ("附加財務提醒：訂單 " + sel.id + " 屬遠距輕泡貨（計費重 " + fmt1(sel.cw_kg) + " kg、隨車 " + sel.cum_km.toFixed(1) + " km），在減碳最優順序下其分攤運費仍高於原毛利，建議搭配免運門檻或區間併單。")
      : ("附加財務參考：訂單 " + sel.id + " 在低碳排程下扣除分攤運費後維持 +" + fmt1(sel.netProfit) + " 元淨利（運費占原毛利 " + ratioPct.toFixed(1) + "%），兼顧減碳與獲利。");

    var auditTableHtml = '<div class="table-wrap"><table class="data-table"><thead><tr><th class="col-left">訂單與產品</th><th>配送碳排 (kg)</th><th>單件碳足跡</th><th>分攤運費（附加）</th><th>真實淨利（附加）</th><th>憑證編號</th></tr></thead><tbody>' +
      res.orders.map(function (o) {
        var shortItem = (o.item || "自訂品項").replace(/\s*\([^)]*\)/g, "");
        return '<tr class="is-click' + (o.id === sel.id ? " is-active" : "") + '" data-pick-order="' + esc(o.id) + '">' +
          '<td class="col-left"><span class="cell-main">訂單 ' + esc(o.id) + " · " + esc(o.stop) + '</span><span class="cell-sub">' + esc(shortItem) + " × " + o.qtyNum + esc(o.unitLabel) + "</span></td>" +
          '<td><strong class="txt-forest">' + fmt3(o.co2e) + "</strong></td>" +
          "<td>" + fmt4(o.unitCo2e) + " /" + esc(o.unitLabel) + "</td>" +
          "<td>$" + fmt1(o.allocatedCost) + "</td>" +
          '<td class="' + (o.isLoss ? "txt-crimson" : "txt-forest") + '">' + sfmt1(o.netProfit) + "</td>" +
          '<td class="code-id">GERP-' + esc(BASE.stockCode) + "-2026-ORDER-" + esc(o.id) + "</td></tr>";
      }).join("") +
      '</tbody><tfoot><tr><td class="col-left">合計（誤差 0.000）</td><td><strong>' + fmt3(tot.total_co2e) + "</strong></td><td>均 " + fmt4(tot.avgUnitCo2e) + "</td><td>$" + fmt1(tot.total_cost) + '</td><td class="' + (tot.total_net < 0 ? "txt-crimson" : "txt-forest") + '">' + sfmt1(tot.total_net) + "</td><td>ISO 14083</td></tr></tfoot></table></div>";

    return '<section class="module-section" id="sec-profit" aria-label="碳排憑證與報表"><div class="stage-wrap">' +
      '<div class="page-bar">' +
      '<div class="page-bar-left"><h2 class="page-title">ISO 14083 碳排憑證與車次報表</h2><span class="page-hint">切換訂單檢視可列印之訂單與產品級配送碳排憑證，並匯出完整車次碳排與運費報表</span></div>' +
      '<div class="page-bar-actions glide-bar" data-glide-bar>' +
      '<span class="glide-tt" aria-hidden="true"></span>' +
      '<button type="button" class="btn" id="exportWbBtn" aria-label="匯出車次碳排與運費報表 CSV">' + icon("download", 15) + " 匯出車次碳排與運費報表 (CSV)</button>" +
      '<button type="button" class="btn btn-forest" id="printCertBtn" aria-label="獨立列印或儲存本張 ISO 憑證 PDF">' + icon("printer", 15) + " 列印 PDF 憑證</button>" +
      "</div></div>" +
      '<div class="order-tabs-bar" role="group" aria-label="選擇訂單">' + chipsHtml + "</div>" +
      '<section class="stage4-split">' +
      '<article class="cert-card">' +
      '<div class="cert-top">' +
      '<div><div class="cert-title">訂單與產品級運輸碳排憑證</div><div class="cert-sub">ISO 14083:2023 Well-to-Wheel Transport Chain GHG Certificate</div></div>' +
      '<div class="cert-seal">ISO 14083<br/>已核驗</div>' +
      "</div>" +
      '<div class="cert-figure-row">' +
      '<div><div style="font-size:var(--text-md);font-weight:700;">訂單 ' + esc(sel.id + " · " + sel.stop) + '</div><div style="font-size:var(--text-sm);color:var(--ink-secondary);margin-top:2px;">' + esc(sel.item || "自訂品項") + " × " + sel.qtyNum + " " + esc(sel.unitLabel) + '</div><div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:3px;">' + selFormulaLine + "</div></div>" +
      '<div style="text-align:right;"><div class="cert-big-num">' + renderAnimatedNum("s4_co2", fmt3(sel.co2e), sel.co2e) + '</div><div style="font-size:var(--text-xs);font-weight:600;color:var(--ink-muted);">kgCO₂e（占本趟 ' + (sel.co2Share * 100).toFixed(1) + "%）</div></div>" +
      "</div>" +
      '<div class="cert-unit-banner">' +
      '<span>單位產品配送碳足跡</span>' +
      '<strong>' + fmt4(sel.unitCo2e) + " kgCO₂e / " + esc(sel.unitLabel) + "</strong>" +
      "</div>" +
      '<div class="cert-meta-2col">' +
      '<div><div class="cert-meta-k">託運企業與發貨倉</div><div class="cert-meta-v">' + esc(BASE.company.replace("股份有限公司", "") + " (" + BASE.stockCode + ") · " + state.depot) + "</div></div>" +
      '<div><div class="cert-meta-k">憑證編號</div><div class="cert-meta-v code-id">' + esc(certCode) + "</div></div>" +
      '<div><div class="cert-meta-k">國際排放標準與範疇</div><div class="cert-meta-v">' + esc(res.carbonStandard.source + " · " + selScopeText) + "</div></div>" +
      '<div><div class="cert-meta-k">物理實重與載運里程</div><div class="cert-meta-v">' + fmt0(sel.w_kg) + " kg · 累計 " + sel.cum_km.toFixed(1) + " km</div></div>" +
      "</div>" +
      '<div class="cert-foot"><span>全車 ' + tot.orderCount + " 筆總碳排加總驗算（誤差 0.000）</span><span>" + fmt3(tot.total_co2e) + " kgCO₂e</span></div>" +
      "</article>" +
      '<div class="card no-print">' +
      '<div class="card-head"><div><h3 class="card-title">附加：運費與毛利回寫參考</h3><div class="card-sub">德麥 2025 毛利率 32.21% · 計費重 ' + fmt1(sel.cw_kg) + " kg · 載運 " + sel.cum_km.toFixed(1) + ' km</div></div>' +
      '<span class="badge ' + (sel.isLoss ? "badge-crimson" : "badge-forest") + '"><span class="dot"></span>' + (sel.isLoss ? "附加提醒：虧損" : "正向獲利") + "</span></div>" +
      '<div class="eq-strip">' +
      '<div class="eq-cell"><div class="eq-cell-k">ERP 原始毛利</div><div class="eq-cell-v">+$' + fmt0(sel.gross) + "</div></div>" +
      '<div class="eq-cell"><div class="eq-cell-k">分攤運費（' + (sel.costShare * 100).toFixed(1) + '%）</div><div class="eq-cell-v">-$' + fmt1(sel.allocatedCost) + "</div></div>" +
      '<div class="eq-cell ' + (sel.isLoss ? "is-loss" : "is-gain") + '"><div class="eq-cell-k">回寫真實淨利</div><div class="eq-cell-v ' + (sel.isLoss ? "txt-crimson" : "txt-forest") + '">' + renderAnimatedNum("s4_net", sfmt1(sel.netProfit), sel.netProfit) + "</div></div>" +
      "</div>" +
      '<div>' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;font-size:var(--text-sm);margin-bottom:8px;">' +
      '<span><strong>運費占原毛利比例</strong>（超過 100% 即轉虧損）</span>' +
      '<strong class="' + (sel.isLoss ? "txt-crimson" : "txt-forest") + '">' + ratioPct.toFixed(1) + "%</strong>" +
      "</div>" +
      '<div class="capsule-track"><div class="capsule-fill ' + (sel.isLoss ? "is-crimson" : "is-active") + '" style="width:' + fillPct.toFixed(1) + '%"></div></div>' +
      "</div>" +
      '<div class="advice-note' + (sel.isLoss ? " is-loss" : "") + '">' + esc(advice) + "</div>" +
      "</div>" +
      "</section>" +
      renderAccordion("batchAudit", "全車 " + tot.orderCount + " 筆車次碳排與運費總核對表", "總碳排 " + fmt3(tot.total_co2e) + " kgCO₂e · 點擊列切換訂單", auditTableHtml, "no-print") +
      "</div></section>";
  }

  function renderFallbackSection(secId, outcome) {
    return '<section class="module-section" id="' + secId + '"><div class="stage-wrap"><div class="alert-bar" role="alert"><span>' + esc(outcome.message) + '</span><button type="button" class="btn btn-primary" data-go-step="1">返回訂單池</button></div></div></section>';
  }

  // ========================================================================
  // Warm V1 Centered Modal Dialogs (Add/Edit Order & Add New SKU)
  // ========================================================================

  function renderModal() {
    if (!state.modal) return "";

    if (state.modal.type === "addOrder") {
      var d = state.modal.draft;
      var sku = getSkuById(d.skuId) || state.skus[0];
      var m = computeSkuOrderMetrics(sku, d.qty);
      var cw = CALC.computeChargeableWeight(m.w_kg, m.vol, state.weightStandard);
      var isEdit = Boolean(state.modal.editOrderId);
      var effectiveGross = d.customGross !== "" && Number.isFinite(parseFloat(d.customGross))
        ? Math.max(0, Math.round(parseFloat(d.customGross)))
        : m.gross;

      var skuOptions = state.skus.map(function (s) {
        var dim = s.lengthCm + "×" + s.widthCm + "×" + s.heightCm + "cm";
        return '<option value="' + esc(s.id) + '"' + (s.id === sku.id ? " selected" : "") + ">" +
          esc(s.name + "（單重 " + s.unitWeightKg + "kg｜" + dim + "｜$" + fmt0(s.unitPrice) + "）") + "</option>";
      }).join("");

      return '<div class="modal-backdrop" id="modalBackdrop" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
        '<div class="modal-card">' +
        '<div class="modal-head">' +
        '<div><h3 class="modal-title" id="modalTitle">' + (isEdit ? ("編輯訂單 " + esc(state.modal.editOrderId)) : "新增出貨訂單") + '</h3><div class="modal-sub">選擇品項與數量，系統即自動以「單件基礎重量／長寬高 × 數量」計算實重、材積與原毛利</div></div>' +
        '<button type="button" class="btn-row-icon" id="closeModalBtn" aria-label="關閉視窗">' + icon("close", 16) + "</button>" +
        "</div>" +
        '<form class="modal-body" id="orderModalForm">' +
        '<div class="modal-field">' +
        '<label for="mOrderStop">目的地地址／站點</label>' +
        '<div class="modal-inline-row">' +
        '<input type="text" id="mOrderStop" class="modal-input" list="knownStopsList" value="' + esc(d.stop) + '" placeholder="輸入台灣地址或站名（例：新北市新莊區中正路）" required />' +
        '<button type="button" class="btn" id="mGeocodeBtn" style="white-space:nowrap;">' + icon("search", 14) + " 定位算距</button>" +
        "</div></div>" +
        '<div class="modal-field">' +
        '<label for="mOrderSku"><span>出貨品項（內建 SKU 主檔）</span><button type="button" class="btn" id="mSwitchToSkuBtn" style="min-height:28px;padding:3px 10px;font-size:12px;">' + icon("plus", 13) + ' 建立新品項</button></label>' +
        '<select id="mOrderSku" class="modal-select">' + skuOptions + "</select>" +
        "</div>" +
        '<div class="modal-grid-3">' +
        '<div class="modal-field"><label for="mOrderQty">數量 (' + esc(sku.unitLabel) + ')</label><input type="number" id="mOrderQty" class="modal-input" min="1" step="1" value="' + esc(d.qty) + '" required /></div>' +
        '<div class="modal-field"><label for="mOrderKm">直送距離 (km)</label><input type="number" id="mOrderKm" class="modal-input" min="0.5" step="0.1" value="' + esc(d.direct_km) + '" required /></div>' +
        '<div class="modal-field"><label for="mOrderGross">自訂原毛利 (選填)</label><input type="number" id="mOrderGross" class="modal-input" min="0" step="1" value="' + esc(d.customGross) + '" placeholder="自動 $' + fmt0(m.gross) + '" /></div>' +
        "</div>" +
        '<div class="modal-preview-box" id="orderModalPreview">' +
        '<div class="modal-preview-item"><span class="modal-preview-k">總實重</span><span class="modal-preview-v" id="pvWeight">' + fmt1(m.w_kg) + " kg</span></div>" +
        '<div class="modal-preview-item"><span class="modal-preview-k">總材積</span><span class="modal-preview-v" id="pvVol">' + m.vol.toFixed(3) + " m³</span></div>" +
        '<div class="modal-preview-item"><span class="modal-preview-k">計費重 (' + (cw.dominantDim === "volumetric" ? "材積重" : "實重") + ')</span><span class="modal-preview-v" id="pvCw">' + fmt1(cw.cw_kg) + " kg</span></div>" +
        '<div class="modal-preview-item"><span class="modal-preview-k">預估原毛利</span><span class="modal-preview-v txt-forest" id="pvGross">$' + fmt0(effectiveGross) + "</span></div>" +
        "</div>" +
        '<div class="modal-foot">' +
        '<button type="button" class="btn" id="cancelModalBtn">取消</button>' +
        '<button type="submit" class="btn btn-primary">' + (isEdit ? "儲存變更" : "加入訂單池並最佳化") + "</button>" +
        "</div>" +
        "</form>" +
        "</div></div>";
    }

    if (state.modal.type === "addSku") {
      var sd = state.modal.draft;
      var unitVol = Math.max(0.001, round3(((Number(sd.lengthCm) || 0) * (Number(sd.widthCm) || 0) * (Number(sd.heightCm) || 0)) / 1000000));
      var unitCw = CALC.computeChargeableWeight(Number(sd.unitWeightKg) || 0, unitVol, state.weightStandard);
      var unitGross = Math.round((Number(sd.unitPrice) || 0) * BASE.grossMarginRate);

      var skuListHtml = state.skus.map(function (s) {
        return '<div class="sku-mini-item">' +
          '<div><div class="sku-mini-name">' + esc(s.name) + (s.builtin ? "" : ' <span class="badge badge-amber" style="margin-left:4px;">自訂</span>') + '</div>' +
          '<div class="sku-mini-spec">單重 ' + s.unitWeightKg + " kg / " + s.unitLabel + " · 外箱 " + s.lengthCm + "×" + s.widthCm + "×" + s.heightCm + " cm（" + computeSkuUnitVol(s).toFixed(3) + " m³）· 批發價 $" + fmt0(s.unitPrice) + "</div></div>" +
          "</div>";
      }).join("");

      return '<div class="modal-backdrop" id="modalBackdrop" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
        '<div class="modal-card">' +
        '<div class="modal-head">' +
        '<div><h3 class="modal-title" id="modalTitle">新增新品項規格（SKU）</h3><div class="modal-sub">輸入單件基礎實重與外箱長×寬×高（公分），日後開單只要輸入數量即自動換算</div></div>' +
        '<button type="button" class="btn-row-icon" id="closeModalBtn" aria-label="關閉視窗">' + icon("close", 16) + "</button>" +
        "</div>" +
        '<form class="modal-body" id="skuModalForm">' +
        '<div class="modal-grid-2">' +
        '<div class="modal-field"><label for="mSkuName">品項名稱</label><input type="text" id="mSkuName" class="modal-input" value="' + esc(sd.name) + '" placeholder="例：法國鮮奶油 1L×12/箱" required /></div>' +
        '<div class="modal-field"><label for="mSkuUnit">單位</label><input type="text" id="mSkuUnit" class="modal-input" value="' + esc(sd.unitLabel) + '" placeholder="箱 / 袋 / 盒" required /></div>' +
        "</div>" +
        '<div class="modal-grid-2">' +
        '<div class="modal-field"><label for="mSkuWeight">單件基礎實重 (kg)</label><input type="number" id="mSkuWeight" class="modal-input" min="0.1" step="0.1" value="' + esc(sd.unitWeightKg) + '" required /></div>' +
        '<div class="modal-field"><label for="mSkuPrice">單件批發價 (NT$)</label><input type="number" id="mSkuPrice" class="modal-input" min="1" step="1" value="' + esc(sd.unitPrice) + '" required /></div>' +
        "</div>" +
        '<div class="modal-grid-3">' +
        '<div class="modal-field"><label for="mSkuL">外箱長 (cm)</label><input type="number" id="mSkuL" class="modal-input" min="1" step="1" value="' + esc(sd.lengthCm) + '" required /></div>' +
        '<div class="modal-field"><label for="mSkuW">外箱寬 (cm)</label><input type="number" id="mSkuW" class="modal-input" min="1" step="1" value="' + esc(sd.widthCm) + '" required /></div>' +
        '<div class="modal-field"><label for="mSkuH">外箱高 (cm)</label><input type="number" id="mSkuH" class="modal-input" min="1" step="1" value="' + esc(sd.heightCm) + '" required /></div>' +
        "</div>" +
        '<div class="modal-preview-box">' +
        '<div class="modal-preview-item"><span class="modal-preview-k">單件材積</span><span class="modal-preview-v" id="spvVol">' + unitVol.toFixed(3) + " m³</span></div>" +
        '<div class="modal-preview-item"><span class="modal-preview-k">單件材積重</span><span class="modal-preview-v" id="spvVolW">' + fmt1(unitCw.vol_w_kg) + " kg</span></div>" +
        '<div class="modal-preview-item"><span class="modal-preview-k">單件計費重</span><span class="modal-preview-v" id="spvCw">' + fmt1(unitCw.cw_kg) + " kg</span></div>" +
        '<div class="modal-preview-item"><span class="modal-preview-k">單件基礎毛利</span><span class="modal-preview-v txt-forest" id="spvGross">$' + fmt0(unitGross) + "</span></div>" +
        "</div>" +
        '<div><div style="font-size:var(--text-xs);font-weight:700;color:var(--ink-muted);margin-bottom:6px;">目前品項主檔（共 ' + state.skus.length + ' 項）</div><div class="sku-mini-list">' + skuListHtml + "</div></div>" +
        '<div class="modal-foot">' +
        '<button type="button" class="btn" id="cancelModalBtn">' + (state.modal.returnToOrderDraft ? "返回新增訂單" : "取消") + "</button>" +
        '<button type="submit" class="btn btn-primary">儲存新品項</button>' +
        "</div>" +
        "</form>" +
        "</div></div>";
    }

    return "";
  }

  // ========================================================================
  // Interactive Micro-Engine Initializers (V1 AIMRAN + Transitions.dev + Drag)
  // ========================================================================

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

    list.addEventListener("mouseleave", function () { pill.classList.remove("is-on"); });
    global.addEventListener("resize", function () { placeLine(true); }, { once: true });
  }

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

  function initGlidingTooltips() {
    document.querySelectorAll("[data-glide-bar]").forEach(function (bar) {
      var tt = bar.querySelector(".glide-tt");
      if (!tt) return;
      bar.querySelectorAll("button[aria-label]").forEach(function (btn) {
        function show() {
          var label = btn.getAttribute("aria-label");
          if (!label) return;
          tt.textContent = label;
          tt.style.setProperty("--x", (btn.offsetLeft + btn.offsetWidth / 2) + "px");
          tt.classList.add("is-show");
        }
        btn.addEventListener("mouseenter", show);
        btn.addEventListener("focus", show);
      });
      bar.addEventListener("mouseleave", function () { tt.classList.remove("is-show"); });
      bar.addEventListener("focusout", function () { tt.classList.remove("is-show"); });
    });
  }

  // Press-and-Hold & Handle Pointer Drag-and-Drop Reordering
  function initOrderDragAndDrop() {
    if (activeDragCleanup) {
      activeDragCleanup();
      activeDragCleanup = null;
    }
    var tbody = document.querySelector("#orderPoolTable tbody");
    if (!tbody) return;

    var dragState = null;

    function clearIndicators() {
      tbody.querySelectorAll("tr").forEach(function (tr) {
        tr.classList.remove("is-drag-over-top", "is-drag-over-bottom", "is-dragging");
      });
    }

    function stopDrag(commit) {
      if (!dragState) return;
      var ds = dragState;
      dragState = null;
      if (ds.holdTimer) clearTimeout(ds.holdTimer);
      if (ds.ghost && ds.ghost.parentNode) ds.ghost.parentNode.removeChild(ds.ghost);
      clearIndicators();
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onCancel);

      if (commit && ds.active && ds.targetOid && ds.targetOid !== ds.oid) {
        var sorted = getSortedOrders();
        var fromIdx = sorted.findIndex(function (o) { return o.id === ds.oid; });
        if (fromIdx >= 0) {
          var moved = sorted.splice(fromIdx, 1)[0];
          var toIdx = sorted.findIndex(function (o) { return o.id === ds.targetOid; });
          if (toIdx >= 0) {
            var insertIdx = ds.placeAfter ? toIdx + 1 : toIdx;
            sorted.splice(insertIdx, 0, moved);
            sorted.forEach(function (o, i) {
              o.seq = i + 1;
              delete o.leg_km_override;
              delete o.return_km_override;
            });
            state.routeMode = "manual";
            state.routeGeometry = null;
            render();
            pushToast("已將訂單 " + moved.id + "（" + moved.stop + "）移至第 " + (insertIdx + 1) + " 站");
          }
        }
      }
    }

    function activateDrag(ds, clientX, clientY) {
      ds.active = true;
      var row = tbody.querySelector('tr[data-drag-oid="' + ds.oid + '"]');
      if (row) row.classList.add("is-dragging");
      var orderObj = state.orders.find(function (o) { return o.id === ds.oid; });
      var ghost = document.createElement("div");
      ghost.className = "drag-floating-ghost";
      ghost.textContent = "拖曳中：訂單 " + ds.oid + (orderObj ? (" · " + orderObj.stop) : "");
      ghost.style.left = clientX + "px";
      ghost.style.top = clientY + "px";
      document.body.appendChild(ghost);
      ds.ghost = ghost;
    }

    function onMove(ev) {
      if (!dragState) return;
      var dx = ev.clientX - dragState.startX;
      var dy = ev.clientY - dragState.startY;
      if (!dragState.active) {
        if (dragState.immediate && Math.hypot(dx, dy) >= 4) {
          activateDrag(dragState, ev.clientX, ev.clientY);
        } else if (!dragState.immediate && Math.hypot(dx, dy) > 10) {
          stopDrag(false);
          return;
        } else {
          return;
        }
      }
      ev.preventDefault();
      if (dragState.ghost) {
        dragState.ghost.style.left = ev.clientX + "px";
        dragState.ghost.style.top = ev.clientY + "px";
      }
      var rows = Array.prototype.slice.call(tbody.querySelectorAll("tr[data-drag-oid]"));
      rows.forEach(function (tr) { tr.classList.remove("is-drag-over-top", "is-drag-over-bottom"); });
      var hitRow = null;
      var placeAfter = false;
      for (var i = 0; i < rows.length; i++) {
        var rect = rows[i].getBoundingClientRect();
        if (ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
          hitRow = rows[i];
          placeAfter = ev.clientY > rect.top + rect.height / 2;
          break;
        }
      }
      if (!hitRow && rows.length > 0) {
        var firstR = rows[0].getBoundingClientRect();
        var lastR = rows[rows.length - 1].getBoundingClientRect();
        if (ev.clientY < firstR.top) { hitRow = rows[0]; placeAfter = false; }
        else if (ev.clientY > lastR.bottom) { hitRow = rows[rows.length - 1]; placeAfter = true; }
      }
      if (hitRow) {
        dragState.targetOid = hitRow.getAttribute("data-drag-oid");
        dragState.placeAfter = placeAfter;
        if (dragState.targetOid !== dragState.oid) {
          hitRow.classList.add(placeAfter ? "is-drag-over-bottom" : "is-drag-over-top");
        }
      }
    }

    function onUp() { stopDrag(true); }
    function onCancel() { stopDrag(false); }

    function startTracking(oid, ev, immediate) {
      if (ev.button !== 0 && ev.pointerType === "mouse") return;
      stopDrag(false);
      dragState = {
        oid: oid,
        immediate: immediate,
        active: false,
        startX: ev.clientX,
        startY: ev.clientY,
        targetOid: null,
        placeAfter: false,
        ghost: null,
        holdTimer: null
      };
      if (!immediate) {
        dragState.holdTimer = setTimeout(function () {
          if (dragState && !dragState.active) {
            activateDrag(dragState, dragState.startX, dragState.startY);
          }
        }, 170);
      }
      document.addEventListener("pointermove", onMove, { passive: false });
      document.addEventListener("pointerup", onUp);
      document.addEventListener("pointercancel", onCancel);
    }

    tbody.querySelectorAll("[data-drag-handle]").forEach(function (handle) {
      handle.addEventListener("pointerdown", function (ev) {
        ev.preventDefault();
        startTracking(handle.getAttribute("data-drag-handle"), ev, true);
      });
    });

    tbody.querySelectorAll("[data-hold-drag]").forEach(function (cell) {
      cell.addEventListener("pointerdown", function (ev) {
        if (ev.target.closest("input, button, a, label, select")) return;
        startTracking(cell.getAttribute("data-hold-drag"), ev, false);
      });
    });

    activeDragCleanup = function () { stopDrag(false); };
  }

  // ========================================================================
  // Interactive Map Sync & Real Road Distance Recalculation
  // ========================================================================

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
    pushToast("已定位「" + (explicitName || targetId) + "」並自動重算最佳路線");
    recalcRealRoadDistances(true);
  }

  function mountMapIfVisible(outcome) {
    if (!MAP) return;
    if (state.step !== 1 || !state.mapOpen) {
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
    if (isRendering) {
      pendingRender = true;
      return;
    }
    isRendering = true;
    try {
      var root = document.getElementById("appRoot");
      if (!root) return;

      var outcome = computeResult();
      var body = "";
      if (state.step === 1) body = renderOrdersSection(outcome);
      else if (state.step === 2) body = renderFreightSection(outcome);
      else if (state.step === 3) body = renderCarbonSection(outcome);
      else body = renderProfitSection(outcome);

      root.innerHTML = renderHeader(outcome) + '<main class="app-main">' + body + "</main>" + renderModal();
      initHoverPillNav();
      initSlidingTabs();
      initGlidingTooltips();
      initOrderDragAndDrop();
      mountMapIfVisible(outcome);
      bindEvents(outcome);
    } finally {
      isRendering = false;
      if (pendingRender) {
        pendingRender = false;
        scheduleRender();
      }
    }
  }

  function restoreAutoOptimization(msg) {
    state.routeMode = "auto";
    state.modeOverride = null;
    state.ltlOrderIds = [];
    state.lastDispatchChange = null;
    state.routeGeometry = null;
    state.orders.forEach(function (o) {
      delete o.leg_km_override;
      delete o.return_km_override;
    });
    render();
    pushToast(msg || "已恢復系統自動最佳路線與派送配置");
  }

  function openAddOrderModal(editOrderId) {
    if (editOrderId) {
      var target = state.orders.find(function (o) { return o.id === editOrderId; });
      if (!target) return;
      state.modal = {
        type: "addOrder",
        editOrderId: target.id,
        draft: {
          stop: target.stop,
          skuId: target.skuId || state.skus[0].id,
          qty: target.qty || 1,
          direct_km: target.direct_km.toFixed(1),
          customGross: target.grossOverride ? String(Math.round(target.gross)) : "",
          lat: target.lat,
          lng: target.lng
        }
      };
    } else {
      state.modal = {
        type: "addOrder",
        editOrderId: null,
        draft: {
          stop: "",
          skuId: state.skus[0].id,
          qty: 4,
          direct_km: "15.0",
          customGross: "",
          lat: null,
          lng: null
        }
      };
    }
    render();
  }

  function openAddSkuModal(returnToOrderDraft) {
    state.modal = {
      type: "addSku",
      returnToOrderDraft: returnToOrderDraft || null,
      draft: {
        name: "",
        unitLabel: "箱",
        unitWeightKg: "10",
        lengthCm: "45",
        widthCm: "35",
        heightCm: "30",
        unitPrice: "1500"
      }
    };
    render();
  }

  function bindEvents(outcome) {
    var brand = document.getElementById("brandHomeBtn");
    if (brand) {
      brand.addEventListener("click", function () {
        state.step = 1;
        state.csvMenuOpen = false;
        render();
        global.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    // Progressive Checkout Step Navigation (Forward grows header trail; Back shrinks it!)
    document.querySelectorAll("[data-go-step]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var next = parseInt(btn.getAttribute("data-go-step"), 10);
        if (!isNaN(next) && next >= 1 && next <= 4 && next !== state.step) {
          state.step = next;
          state.csvMenuOpen = false;
          render();
          global.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    });

    // Transitions.dev Grid Accordion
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

    // CSV Popover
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

    // Weight & Carbon Standards
    document.querySelectorAll("[data-weight-std]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.weightStandard = btn.getAttribute("data-weight-std");
        render();
        pushToast("重量標準：" + CALC.WEIGHT_STANDARDS[state.weightStandard].label);
      });
    });

    document.querySelectorAll("[data-carbon-std]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.carbonStandard = btn.getAttribute("data-carbon-std");
        render();
        pushToast("碳排係數：" + CALC.CARBON_STANDARDS[state.carbonStandard].source);
      });
    });

    document.querySelectorAll("[data-chart-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.stage3ChartTab = btn.getAttribute("data-chart-tab");
        render();
      });
    });

    document.querySelectorAll("[data-toggle-table]").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var k = cb.getAttribute("data-toggle-table");
        state.tableExpanded[k] = cb.checked;
        setTimeout(function () { render(); }, 120);
      });
    });

    // Order selection checkbox
    document.querySelectorAll("[data-toggle-order]").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var oid = cb.getAttribute("data-toggle-order");
        state.orders.forEach(function (o) { if (o.id === oid) o.selected = cb.checked; });
        scheduleRender();
      });
    });

    // Inline Qty edit -> auto recalculates w_kg, vol, gross
    document.querySelectorAll("[data-edit-qty]").forEach(function (inp) {
      inp.addEventListener("change", function () {
        var oid = inp.getAttribute("data-edit-qty");
        var q = parseInt(inp.value, 10);
        if (!Number.isFinite(q) || q < 1) { scheduleRender(); return; }
        state.orders.forEach(function (o) {
          if (o.id === oid) applySkuQtyToOrder(o, q);
        });
        scheduleRender();
        pushToast("已更新訂單 " + oid + " 數量並自動重算實重、材積與最佳排程");
      });
    });

    // Reset manual gross override back to SKU formula
    document.querySelectorAll("[data-reset-gross]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var oid = btn.getAttribute("data-reset-gross");
        state.orders.forEach(function (o) {
          if (o.id === oid) {
            o.grossOverride = false;
            applySkuQtyToOrder(o, o.qty || 1);
          }
        });
        render();
        pushToast("訂單 " + oid + " 已恢復為「單件毛利 × 數量」公式計算");
      });
    });

    // Restore Auto Optimization buttons
    ["restoreAutoTopBtn", "restoreAutoFreightBtn"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("click", function () { restoreAutoOptimization(); });
    });

    // Open Add/Edit Order & Add SKU Modals
    var addOrderBtn = document.getElementById("openAddOrderBtn");
    if (addOrderBtn) addOrderBtn.addEventListener("click", function () { openAddOrderModal(null); });

    var addSkuBtn = document.getElementById("openAddSkuBtn");
    if (addSkuBtn) addSkuBtn.addEventListener("click", function () { openAddSkuModal(null); });

    document.querySelectorAll("[data-open-edit-order]").forEach(function (btn) {
      btn.addEventListener("click", function () { openAddOrderModal(btn.getAttribute("data-open-edit-order")); });
    });

    document.querySelectorAll("[data-delete-order]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var oid = btn.getAttribute("data-delete-order");
        if (state.orders.length <= 1) {
          pushToast("至少需保留 1 筆訂單以維持試算");
          return;
        }
        state.orders = state.orders.filter(function (o) { return o.id !== oid; });
        state.ltlOrderIds = state.ltlOrderIds.filter(function (id) { return id !== oid; });
        state.routeGeometry = null;
        render();
        pushToast("已刪除訂單 " + oid);
      });
    });

    // Map Controls (Fixed: clicking same pin closes map + explicit X close button inside map panel)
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

    var closeMapPanelBtn = document.getElementById("closeMapPanelBtn");
    if (closeMapPanelBtn) {
      closeMapPanelBtn.addEventListener("click", function () {
        state.mapOpen = false;
        render();
      });
    }

    document.querySelectorAll("[data-pick-map-target]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var nextTarget = btn.getAttribute("data-pick-map-target");
        if (state.mapOpen && state.mapTarget === nextTarget) {
          state.mapOpen = false;
          render();
          return;
        }
        state.mapTarget = nextTarget;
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
    if (recalcRoadBtn) recalcRoadBtn.addEventListener("click", function () { recalcRealRoadDistances(false); });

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

    // Inline Depot / Stop / Field / Override Edits (coalesced via scheduleRender to prevent Chrome blur DOMException)
    var depotInp = document.getElementById("depotInput");
    if (depotInp) {
      depotInp.addEventListener("change", function () {
        state.depot = depotInp.value.trim() || BASE.depot;
        scheduleRender();
        pushToast("已更新出發地點：" + state.depot);
      });
    }

    document.querySelectorAll("[data-edit-stop]").forEach(function (inp) {
      inp.addEventListener("change", function () {
        var oid = inp.getAttribute("data-edit-stop");
        var nextStop = inp.value.trim();
        if (!nextStop) { scheduleRender(); return; }
        var distFromDepot = BASE.distanceMatrix && BASE.distanceMatrix[state.depot] && BASE.distanceMatrix[state.depot][nextStop];
        var knownCoord = BASE.stopCoords && BASE.stopCoords[nextStop];
        state.orders.forEach(function (o) {
          if (o.id !== oid) return;
          o.stop = nextStop;
          if (knownCoord) { o.lat = knownCoord.lat; o.lng = knownCoord.lng; }
          if (typeof distFromDepot === "number" && distFromDepot > 0) {
            o.direct_km = distFromDepot;
            delete o.leg_km_override;
          } else {
            o.district = "";
          }
        });
        scheduleRender();
        pushToast("訂單 " + oid + " 地點已改為「" + nextStop + "」");
      });
    });

    document.querySelectorAll("[data-edit-field]").forEach(function (inp) {
      inp.addEventListener("change", function () {
        var field = inp.getAttribute("data-edit-field");
        var oid = inp.getAttribute("data-oid");
        var num = parseFloat(inp.value);
        if (!Number.isFinite(num) || (field === "direct_km" && num <= 0) || (field === "gross" && num < 0)) {
          scheduleRender();
          return;
        }
        state.orders.forEach(function (o) {
          if (o.id === oid) {
            o[field] = num;
            if (field === "gross") o.grossOverride = true;
          }
        });
        scheduleRender();
        pushToast("已更新訂單 " + oid + (field === "direct_km" ? " 直送距" : " 手動原毛利"));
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
        scheduleRender();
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

    // Freight Mode Card Select (Switches to manual override of chosen delivery mode)
    document.querySelectorAll("[data-select-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var mode = btn.getAttribute("data-select-mode");
        state.routeMode = "manual";
        state.modeOverride = mode;
        state.ltlOrderIds = mode === "outsource_ltl"
          ? state.orders.filter(function (o) { return o.selected !== false; }).map(function (o) { return o.id; })
          : [];
        render();
        pushToast("已切換採用出貨方案");
      });
    });

    // Per-order Mutually Exclusive Segmented Dispatch Choice with Before -> After Impact Snapshot
    document.querySelectorAll("[data-set-dispatch]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var oid = btn.getAttribute("data-set-dispatch");
        var ch = btn.getAttribute("data-channel");
        var beforeRes = outcome && outcome.ok ? outcome.data : null;
        var beforeOrder = beforeRes ? beforeRes.orders.find(function (o) { return o.id === oid; }) : null;
        var fromCh = beforeOrder && beforeOrder.deliveryChannel === "outsource_ltl" ? "ltl" : "self";
        if (fromCh === ch) return;

        var selectedIds = state.orders.filter(function (o) { return o.selected !== false; }).map(function (o) { return o.id; });
        var ltlSet = {};
        if (state.modeOverride === "outsource_ltl") {
          selectedIds.forEach(function (id) { ltlSet[id] = true; });
        } else {
          state.ltlOrderIds.forEach(function (id) { ltlSet[id] = true; });
        }
        if (ch === "ltl") ltlSet[oid] = true;
        else delete ltlSet[oid];

        var nextLtl = selectedIds.filter(function (id) { return Boolean(ltlSet[id]); });
        state.routeMode = "manual";
        state.ltlOrderIds = nextLtl;
        if (nextLtl.length === 0) state.modeOverride = "self";
        else if (nextLtl.length === selectedIds.length) state.modeOverride = "outsource_ltl";
        else state.modeOverride = "hybrid";
        state.accOpen.hybridDetail = true;

        var afterOutcome = computeResult();
        if (beforeRes && beforeOrder && afterOutcome.ok) {
          var afterRes = afterOutcome.data;
          var afterOrder = afterRes.orders.find(function (o) { return o.id === oid; }) || beforeOrder;
          state.lastDispatchChange = {
            oid: oid,
            stop: afterOrder.stop,
            fromChannel: fromCh,
            toChannel: ch,
            beforeTotalCo2e: beforeRes.totals.total_co2e,
            afterTotalCo2e: afterRes.totals.total_co2e,
            co2Diff: afterRes.totals.total_co2e - beforeRes.totals.total_co2e,
            beforeOrderCo2e: beforeOrder.co2e,
            afterOrderCo2e: afterOrder.co2e,
            beforeTotalCost: beforeRes.totals.total_cost,
            afterTotalCost: afterRes.totals.total_cost,
            costDiff: afterRes.totals.total_cost - beforeRes.totals.total_cost,
            beforeTotalNet: beforeRes.totals.total_net,
            afterTotalNet: afterRes.totals.total_net,
            beforeRoundtripKm: beforeRes.route.roundtrip_km,
            afterRoundtripKm: afterRes.route.roundtrip_km,
            kmDiff: afterRes.route.roundtrip_km - beforeRes.route.roundtrip_km,
            beforeOrderCost: beforeOrder.allocatedCost,
            afterOrderCost: afterOrder.allocatedCost,
            beforeOrderNet: beforeOrder.netProfit,
            afterOrderNet: afterOrder.netProfit
          };
        }
        render();
        pushToast("訂單 " + oid + " 已改為「" + (ch === "ltl" ? "改派外包零擔" : "併車自送") + "」，已顯示前後變動摘要");
      });
    });

    var dismissImpactBtn = document.getElementById("dismissImpactBtn");
    if (dismissImpactBtn) {
      dismissImpactBtn.addEventListener("click", function () {
        state.lastDispatchChange = null;
        render();
      });
    }

    // Pricing Inputs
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
        scheduleRender();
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

    // Jump to Profit & Cert (Advances progressive flow to Step 4)
    document.querySelectorAll("[data-jump-order]").forEach(function (el) {
      el.addEventListener("click", function () {
        state.selectedOrderId = el.getAttribute("data-jump-order");
        state.step = 4;
        render();
        global.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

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
    ["printCertBtn", "headerPrintBtn"].forEach(function (pid) {
      var pb = document.getElementById(pid);
      if (pb) pb.addEventListener("click", function () { pushToast("已開啟憑證列印／PDF 視窗"); global.print(); });
    });

    // CSV Controls
    var dlTpl = document.getElementById("downloadTplBtn");
    if (dlTpl) dlTpl.addEventListener("click", function () { downloadCsv("GreenERP_標準訂單範本.csv", BASE.sampleCsv); pushToast("已下載標準 CSV 範本"); });

    function restoreBase() {
      state.depot = BASE.depot || "五股倉";
      state.depotCoords = Object.assign({}, BASE.depotCoords || { lat: 25.0672, lng: 121.4526 });
      state.skus = cloneSkus(BASE.skuCatalog);
      state.orders = cloneOrders(BASE.orders);
      state.sourceLabel = "德麥 2025 財報基準";
      state.errorMsg = "";
      state.routeMode = "auto";
      state.modeOverride = null;
      state.ltlOrderIds = [];
      state.routeGeometry = null;
      state.distanceMode = "matrix";
      state.csvMenuOpen = false;
      state.mapFitNext = true;
      render();
      pushToast("已恢復德麥 2025 真實基準 6 筆並套用減碳最佳化");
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

    // Bind Modal Events
    bindModalEvents();
  }

  function bindModalEvents() {
    if (!state.modal) return;
    var backdrop = document.getElementById("modalBackdrop");
    var closeBtn = document.getElementById("closeModalBtn");
    var cancelBtn = document.getElementById("cancelModalBtn");

    function closeModal() {
      if (state.modal && state.modal.type === "addSku" && state.modal.returnToOrderDraft) {
        state.modal = {
          type: "addOrder",
          editOrderId: state.modal.returnToOrderDraft.editOrderId || null,
          draft: state.modal.returnToOrderDraft.draft
        };
      } else {
        state.modal = null;
      }
      render();
    }

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
    if (backdrop) {
      backdrop.addEventListener("click", function (ev) {
        if (ev.target === backdrop) closeModal();
      });
    }

    if (state.modal.type === "addOrder") {
      var stopInp = document.getElementById("mOrderStop");
      var skuSel = document.getElementById("mOrderSku");
      var qtyInp = document.getElementById("mOrderQty");
      var kmInp = document.getElementById("mOrderKm");
      var grossInp = document.getElementById("mOrderGross");

      function syncOrderPreview() {
        var d = state.modal.draft;
        d.stop = stopInp.value;
        d.skuId = skuSel.value;
        d.qty = qtyInp.value;
        d.direct_km = kmInp.value;
        d.customGross = grossInp.value;
        var sku = getSkuById(d.skuId) || state.skus[0];
        var m = computeSkuOrderMetrics(sku, d.qty);
        var cw = CALC.computeChargeableWeight(m.w_kg, m.vol, state.weightStandard);
        var effGross = d.customGross !== "" && Number.isFinite(parseFloat(d.customGross))
          ? Math.max(0, Math.round(parseFloat(d.customGross)))
          : m.gross;
        grossInp.placeholder = "自動 $" + fmt0(m.gross);
        var pvW = document.getElementById("pvWeight");
        var pvV = document.getElementById("pvVol");
        var pvC = document.getElementById("pvCw");
        var pvG = document.getElementById("pvGross");
        if (pvW) pvW.textContent = fmt1(m.w_kg) + " kg";
        if (pvV) pvV.textContent = m.vol.toFixed(3) + " m³";
        if (pvC) pvC.textContent = fmt1(cw.cw_kg) + " kg";
        if (pvG) pvG.textContent = "$" + fmt0(effGross);
      }

      if (stopInp) {
        stopInp.addEventListener("change", function () {
          var val = stopInp.value.trim();
          var dist = BASE.distanceMatrix && BASE.distanceMatrix[state.depot] && BASE.distanceMatrix[state.depot][val];
          var coord = BASE.stopCoords && BASE.stopCoords[val];
          if (typeof dist === "number" && dist > 0) kmInp.value = dist.toFixed(1);
          if (coord) {
            state.modal.draft.lat = coord.lat;
            state.modal.draft.lng = coord.lng;
          }
          syncOrderPreview();
        });
      }
      if (skuSel) skuSel.addEventListener("change", syncOrderPreview);
      if (qtyInp) qtyInp.addEventListener("input", syncOrderPreview);
      if (grossInp) grossInp.addEventListener("input", syncOrderPreview);

      var geoBtn = document.getElementById("mGeocodeBtn");
      if (geoBtn && MAP) {
        geoBtn.addEventListener("click", function () {
          var q = stopInp.value.trim();
          if (!q) { pushToast("請先輸入地址或地標"); return; }
          pushToast("正在定位「" + q + "」…");
          MAP.searchPlace(q, BASE.stopCoords).then(function (found) {
            if (!found) { pushToast("查無此地址，請加上縣市區再試"); return; }
            stopInp.value = found.name;
            state.modal.draft.stop = found.name;
            state.modal.draft.lat = found.lat;
            state.modal.draft.lng = found.lng;
            var est = MAP.estimateRoadKm(state.depotCoords, { lat: found.lat, lng: found.lng });
            kmInp.value = est.toFixed(1);
            state.modal.draft.direct_km = est.toFixed(1);
            syncOrderPreview();
            pushToast("已定位「" + found.name + "」，估計直送距 " + est.toFixed(1) + " km");
          });
        });
      }

      var switchSkuBtn = document.getElementById("mSwitchToSkuBtn");
      if (switchSkuBtn) {
        switchSkuBtn.addEventListener("click", function () {
          syncOrderPreview();
          openAddSkuModal({
            editOrderId: state.modal.editOrderId,
            draft: Object.assign({}, state.modal.draft)
          });
        });
      }

      var orderForm = document.getElementById("orderModalForm");
      if (orderForm) {
        orderForm.addEventListener("submit", function (ev) {
          ev.preventDefault();
          syncOrderPreview();
          var d = state.modal.draft;
          var stopName = d.stop.trim();
          var sku = getSkuById(d.skuId) || state.skus[0];
          var m = computeSkuOrderMetrics(sku, d.qty);
          var km = Math.max(0.5, parseFloat(d.direct_km) || 12);
          var hasCustomGross = d.customGross !== "" && Number.isFinite(parseFloat(d.customGross));
          var finalGross = hasCustomGross ? Math.max(0, Math.round(parseFloat(d.customGross))) : m.gross;
          var knownCoord = BASE.stopCoords && BASE.stopCoords[stopName];
          var lat = isFinite(d.lat) ? d.lat : (knownCoord ? knownCoord.lat : (25.03 + (Math.random() - 0.5) * 0.08));
          var lng = isFinite(d.lng) ? d.lng : (knownCoord ? knownCoord.lng : (121.55 + (Math.random() - 0.5) * 0.12));

          if (state.modal.editOrderId) {
            var eid = state.modal.editOrderId;
            state.orders.forEach(function (o) {
              if (o.id !== eid) return;
              o.stop = stopName;
              o.skuId = sku.id;
              o.item = sku.name;
              o.unitLabel = sku.unitLabel;
              o.unitWeightKg = sku.unitWeightKg;
              o.unitVolCbm = m.unitVolCbm;
              o.lengthCm = sku.lengthCm;
              o.widthCm = sku.widthCm;
              o.heightCm = sku.heightCm;
              o.unitPrice = sku.unitPrice;
              o.qty = m.qty;
              o.w_kg = m.w_kg;
              o.vol = m.vol;
              o.salesAmount = m.salesAmount;
              o.direct_km = km;
              o.gross = finalGross;
              o.grossOverride = hasCustomGross;
              o.lat = lat;
              o.lng = lng;
              delete o.leg_km_override;
            });
            state.modal = null;
            state.routeGeometry = null;
            render();
            pushToast("已更新訂單 " + eid + " 並重新試算");
          } else {
            var newId = nextOrderId();
            state.orders.push({
              id: newId,
              skuId: sku.id,
              stop: stopName,
              district: "",
              seq: state.orders.length + 1,
              selected: true,
              lat: lat,
              lng: lng,
              item: sku.name,
              qty: m.qty,
              unitLabel: sku.unitLabel,
              unitPrice: sku.unitPrice,
              unitWeightKg: sku.unitWeightKg,
              unitVolCbm: m.unitVolCbm,
              lengthCm: sku.lengthCm,
              widthCm: sku.widthCm,
              heightCm: sku.heightCm,
              salesAmount: m.salesAmount,
              w_kg: m.w_kg,
              vol: m.vol,
              direct_km: km,
              gross: finalGross,
              grossOverride: hasCustomGross
            });
            state.modal = null;
            state.routeGeometry = null;
            render();
            pushToast("已新增訂單 " + newId + "（" + stopName + "）並自動最佳化");
          }
        });
      }
    }

    if (state.modal && state.modal.type === "addSku") {
      var nInp = document.getElementById("mSkuName");
      var uInp = document.getElementById("mSkuUnit");
      var wInp = document.getElementById("mSkuWeight");
      var pInp = document.getElementById("mSkuPrice");
      var lInp = document.getElementById("mSkuL");
      var wiInp = document.getElementById("mSkuW");
      var hInp = document.getElementById("mSkuH");

      function syncSkuPreview() {
        var sd = state.modal.draft;
        sd.name = nInp.value;
        sd.unitLabel = uInp.value;
        sd.unitWeightKg = wInp.value;
        sd.unitPrice = pInp.value;
        sd.lengthCm = lInp.value;
        sd.widthCm = wiInp.value;
        sd.heightCm = hInp.value;
        var vol = Math.max(0.001, round3(((parseFloat(sd.lengthCm) || 0) * (parseFloat(sd.widthCm) || 0) * (parseFloat(sd.heightCm) || 0)) / 1000000));
        var cw = CALC.computeChargeableWeight(parseFloat(sd.unitWeightKg) || 0, vol, state.weightStandard);
        var gross = Math.round((parseFloat(sd.unitPrice) || 0) * BASE.grossMarginRate);
        var eVol = document.getElementById("spvVol");
        var eVolW = document.getElementById("spvVolW");
        var eCw = document.getElementById("spvCw");
        var eGross = document.getElementById("spvGross");
        if (eVol) eVol.textContent = vol.toFixed(3) + " m³";
        if (eVolW) eVolW.textContent = fmt1(cw.vol_w_kg) + " kg";
        if (eCw) eCw.textContent = fmt1(cw.cw_kg) + " kg";
        if (eGross) eGross.textContent = "$" + fmt0(gross);
      }

      [nInp, uInp, wInp, pInp, lInp, wiInp, hInp].forEach(function (el) {
        if (el) el.addEventListener("input", syncSkuPreview);
      });

      var skuForm = document.getElementById("skuModalForm");
      if (skuForm) {
        skuForm.addEventListener("submit", function (ev) {
          ev.preventDefault();
          syncSkuPreview();
          var sd = state.modal.draft;
          var l = Math.max(1, parseFloat(sd.lengthCm) || 40);
          var w = Math.max(1, parseFloat(sd.widthCm) || 30);
          var h = Math.max(1, parseFloat(sd.heightCm) || 30);
          var vol = Math.max(0.001, round3((l * w * h) / 1000000));
          var newSku = {
            id: "sku-custom-" + (state.skus.length + 1),
            name: sd.name.trim(),
            unitLabel: sd.unitLabel.trim() || "箱",
            unitWeightKg: Math.max(0.1, parseFloat(sd.unitWeightKg) || 1),
            lengthCm: l,
            widthCm: w,
            heightCm: h,
            unitVolCbm: vol,
            unitPrice: Math.max(1, parseFloat(sd.unitPrice) || 100),
            builtin: false
          };
          state.skus.push(newSku);
          if (state.modal.returnToOrderDraft) {
            var nextDraft = Object.assign({}, state.modal.returnToOrderDraft.draft, { skuId: newSku.id });
            state.modal = {
              type: "addOrder",
              editOrderId: state.modal.returnToOrderDraft.editOrderId || null,
              draft: nextDraft
            };
          } else {
            state.modal = null;
          }
          render();
          pushToast("已建立新品項「" + newSku.name + "」並加入規格庫");
        });
      }
    }
  }

  // Global outside-click & Escape handlers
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
    if (ev.key === "Escape") {
      if (state.modal) {
        state.modal = null;
        render();
        return;
      }
      if (state.csvMenuOpen) {
        state.csvMenuOpen = false;
        var pop = document.getElementById("csvPopover");
        var btn = document.getElementById("csvMenuBtn");
        if (pop) pop.classList.remove("is-open");
        if (btn) btn.setAttribute("aria-expanded", "false");
      }
    }
  });

  render();
})(window);
