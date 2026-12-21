/* ==========================================================================
   Green ERP — Pure Calculation Engine (Zero DOM / Zero UI Dependencies)
   - International Chargeable Weight Standards (EU Road 333 / Intl 200 / IATA 167)
   - Sequential Unloading Dynamic Cost Allocation (by Chargeable Weight)
   - ISO 14083:2023 WTW Physical-Weight Carbon Accounting (DEFRA 2024 / GLEC v3.0)
   - 3-Way Delivery Mode Comparison (Self vs. Outsource LTL vs. Outsource Charter)
   ========================================================================== */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.GreenErpCalc = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var WEIGHT_STANDARDS = Object.freeze({
    eu_road: Object.freeze({
      key: "eu_road",
      label: "歐陸公路標準 (÷3000)",
      factor: 333,
      divisor: 3000,
      description: "歐陸公路零擔標準：1 CBM = 333 kg（÷3000）"
    }),
    intl_road: Object.freeze({
      key: "intl_road",
      label: "國際公路／快遞標準 (÷5000)",
      factor: 200,
      divisor: 5000,
      description: "國際公路／快遞標準：1 CBM = 200 kg（÷5000）"
    }),
    iata_air: Object.freeze({
      key: "iata_air",
      label: "IATA 國際空運標準 (÷6000)",
      factor: 167,
      divisor: 6000,
      description: "IATA 國際空運標準：1 CBM = 167 kg（÷6000）"
    })
  });

  var CARBON_STANDARDS = Object.freeze({
    defra_2024: Object.freeze({
      key: "defra_2024",
      label: "UK DESNZ / DEFRA (2024) All HGVs Average WTW",
      ef: 0.12715,
      ttw: 0.10356,
      wtt: 0.02359,
      unit: "kgCO2e/tkm",
      source: "UK DESNZ & DEFRA (2024)"
    }),
    glec_v3: Object.freeze({
      key: "glec_v3",
      label: "GLEC Framework v3.0 國際公路混合基準 WTW",
      ef: 0.101,
      ttw: null,
      wtt: null,
      unit: "kgCO2e/tkm",
      source: "Smart Freight Centre (2023)"
    })
  });

  // GLEC Framework v3.0 / ISO 14083: 委外零擔經集貨→轉運站→幹線→配站多段轉運，單位噸公里碳排強度高於直達專車
  var LTL_CARBON_FACTOR = 1.60;
  // Carbon-First + Cost-Aware 最佳化權重（每減 1 kgCO2e 相當於 NT$ 500 影子碳價，兼顧減碳優先與避免極端空車繞遠路）
  var CARBON_SHADOW_PRICE_NTD = 500;

  var DEFAULT_PRICING = Object.freeze({
    self: Object.freeze({
      dispatchFixedFee: 1800,
      perKmRate: 12
    }),
    outsource_ltl: Object.freeze({
      baseFee: 150,
      baseKg: 20,
      perKg: 2.5,
      perKgKm: 0.03
    }),
    outsource_charter: Object.freeze({
      baseFee: 2000,
      perKm: 35,
      quoteOverride: 3600
    })
  });

  function mergePricing(pricing) {
    var p = pricing || {};
    var s = p.self || {};
    var l = p.outsource_ltl || {};
    var c = p.outsource_charter || {};
    return {
      self: {
        dispatchFixedFee: isFiniteNumber(s.dispatchFixedFee) ? s.dispatchFixedFee : DEFAULT_PRICING.self.dispatchFixedFee,
        perKmRate: isFiniteNumber(s.perKmRate) ? s.perKmRate : DEFAULT_PRICING.self.perKmRate
      },
      outsource_ltl: {
        baseFee: isFiniteNumber(l.baseFee) ? l.baseFee : DEFAULT_PRICING.outsource_ltl.baseFee,
        baseKg: isFiniteNumber(l.baseKg) ? l.baseKg : DEFAULT_PRICING.outsource_ltl.baseKg,
        perKg: isFiniteNumber(l.perKg) ? l.perKg : DEFAULT_PRICING.outsource_ltl.perKg,
        perKgKm: isFiniteNumber(l.perKgKm) ? l.perKgKm : DEFAULT_PRICING.outsource_ltl.perKgKm
      },
      outsource_charter: {
        baseFee: isFiniteNumber(c.baseFee) ? c.baseFee : DEFAULT_PRICING.outsource_charter.baseFee,
        perKm: isFiniteNumber(c.perKm) ? c.perKm : DEFAULT_PRICING.outsource_charter.perKm,
        quoteOverride: c.quoteOverride === null
          ? null
          : (isFiniteNumber(c.quoteOverride) ? c.quoteOverride : DEFAULT_PRICING.outsource_charter.quoteOverride)
      }
    };
  }

  function isFiniteNumber(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function assertPositiveNumber(v, name) {
    if (!isFiniteNumber(v) || v <= 0) {
      throw new Error(name + " 必須為大於 0 的有效數值。");
    }
  }

  /**
   * 依國際標準計算單筆貨物計費重量 (Chargeable Weight)
   */
  function computeChargeableWeight(w_kg, vol_cbm, weightStandardKey, customFactor) {
    assertPositiveNumber(w_kg, "實際重量(kg)");
    if (!isFiniteNumber(vol_cbm) || vol_cbm < 0) {
      throw new Error("材積(CBM) 必須為非負數。");
    }
    var stdKey = weightStandardKey && WEIGHT_STANDARDS[weightStandardKey] ? weightStandardKey : "eu_road";
    var std = WEIGHT_STANDARDS[stdKey];
    var factor = isFiniteNumber(customFactor) && customFactor > 0 ? customFactor : std.factor;
    var vol_w_kg = vol_cbm * factor;
    var cw_kg = Math.max(w_kg, vol_w_kg);
    return {
      standardKey: stdKey,
      standardLabel: std.label,
      factor: factor,
      w_kg: w_kg,
      vol_cbm: vol_cbm,
      vol_w_kg: vol_w_kg,
      cw_kg: cw_kg,
      dominantDim: vol_w_kg > w_kg ? "volumetric" : "weight"
    };
  }

  function lookupMatrix(distanceMatrix, fromStop, toStop) {
    if (!distanceMatrix || !distanceMatrix[fromStop]) return null;
    var val = distanceMatrix[fromStop][toStop];
    return isFiniteNumber(val) && val > 0 ? val : null;
  }

  /**
   * 依人工勾選訂單與配送順序，拆解逐段巡迴路段與回程距離
   */
  function resolveRouteLegs(selectedOrders, depot, distanceMatrix) {
    if (!Array.isArray(selectedOrders) || selectedOrders.length === 0) {
      throw new Error("請至少勾選 1 筆待出貨訂單進行試算。");
    }
    var depotName = depot || "五股倉";

    var indexed = selectedOrders.map(function (o, idx) {
      return {
        order: o,
        idx: idx,
        seq: isFiniteNumber(o.seq) ? o.seq : idx + 1
      };
    });
    indexed.sort(function (a, b) {
      if (a.seq !== b.seq) return a.seq - b.seq;
      return a.idx - b.idx;
    });

    // 將連續相同站點的訂單合併為同一站點卸貨，避免同站多單產生 0 km 區段
    var stopGroups = [];
    indexed.forEach(function (item) {
      var o = item.order;
      var lastGroup = stopGroups[stopGroups.length - 1];
      if (lastGroup && lastGroup.stop === o.stop) {
        lastGroup.orders.push(o);
      } else {
        stopGroups.push({
          stop: o.stop,
          orders: [o]
        });
      }
    });

    var legs = [];
    var prevStop = depotName;
    var prevDirectKm = 0;
    var tour_km = 0;
    var hasEstimatedLegs = false;

    stopGroups.forEach(function (grp, stepIdx) {
      var lead = grp.orders[0];
      var legKm = null;
      var estimated = false;

      var manualOverride = null;
      for (var k = 0; k < grp.orders.length; k++) {
        if (isFiniteNumber(grp.orders[k].leg_km_override) && grp.orders[k].leg_km_override > 0) {
          manualOverride = grp.orders[k].leg_km_override;
          break;
        }
      }

      if (manualOverride !== null) {
        legKm = manualOverride;
      } else {
        var matDist = lookupMatrix(distanceMatrix, prevStop, grp.stop);
        if (matDist !== null) {
          legKm = matDist;
        } else if (isFiniteNumber(lead.leg_km) && lead.leg_km > 0) {
          legKm = lead.leg_km;
        } else {
          estimated = true;
          hasEstimatedLegs = true;
          if (stepIdx === 0) {
            legKm = isFiniteNumber(lead.direct_km) && lead.direct_km > 0 ? lead.direct_km : 1;
          } else {
            legKm = Math.max(1, Math.abs((lead.direct_km || 0) - prevDirectKm));
          }
        }
      }

      tour_km += legKm;
      legs.push({
        legIndex: stepIdx + 1,
        from: prevStop,
        to: grp.stop,
        leg_km: legKm,
        cum_tour_km: tour_km,
        estimated: estimated,
        unloadOrderIds: grp.orders.map(function (x) { return x.id; }),
        ordersAtStop: grp.orders
      });

      prevStop = grp.stop;
      prevDirectKm = lead.direct_km || prevDirectKm;
    });

    var lastGroup = stopGroups[stopGroups.length - 1];
    var lastStop = lastGroup.stop;
    var returnKm = lookupMatrix(distanceMatrix, lastStop, depotName);
    var returnEstimated = false;
    if (returnKm === null) {
      var lastLead = lastGroup.orders[0];
      returnKm = isFiniteNumber(lastLead.return_km_override) && lastLead.return_km_override > 0
        ? lastLead.return_km_override
        : (isFiniteNumber(lastLead.direct_km) && lastLead.direct_km > 0 ? lastLead.direct_km : 1);
      returnEstimated = true;
      hasEstimatedLegs = true;
    }

    return {
      depot: depotName,
      stopCount: stopGroups.length,
      legs: legs,
      tour_km: tour_km,
      return_km: returnKm,
      returnEstimated: returnEstimated,
      roundtrip_km: tour_km + returnKm,
      hasEstimatedLegs: hasEstimatedLegs
    };
  }

  /**
   * 痛點 1：三方案減碳優先與附加運費比對（自己送貨[含回程併車] vs. 外包整趟包車 vs. 外包逐單零擔）
   */
  function compareDeliveryModes(enrichedOrders, routeInfo, pricingConfig, carbonEf) {
    var cfg = mergePricing(pricingConfig);
    var ef = isFiniteNumber(carbonEf) && carbonEf > 0 ? carbonEf : CARBON_STANDARDS.defra_2024.ef;

    // 計算併車逐段卸貨總噸公里與總碳排（自送 Scope 1 與包車 Scope 3 共用同一路徑之物理實重碳排）
    var unloadedSet = {};
    var consTkm = 0;
    for (var legIdx = 0; legIdx < routeInfo.legs.length; legIdx++) {
      var lg = routeInfo.legs[legIdx];
      var onboardW = 0;
      for (var oi = 0; oi < enrichedOrders.length; oi++) {
        if (!unloadedSet[enrichedOrders[oi].id]) {
          onboardW += enrichedOrders[oi].w_kg;
        }
      }
      consTkm += (onboardW / 1000) * lg.leg_km;
      for (var ui = 0; ui < lg.unloadOrderIds.length; ui++) {
        unloadedSet[lg.unloadOrderIds[ui]] = true;
      }
    }
    var consolidatedCo2e = consTkm * ef;

    // 1. 自己送貨（固定含回程里程）
    var selfCost = cfg.self.dispatchFixedFee + cfg.self.perKmRate * routeInfo.roundtrip_km;

    // 2. 外包逐單零擔（合約費率公式 + 逐單實報價覆寫 + GLEC v3.0 轉運網路碳排係數 1.60x）
    var ltlTkm = 0;
    var ltlBreakdown = enrichedOrders.map(function (o) {
      var hasOverride = isFiniteNumber(o.ltlQuoteOverride) && o.ltlQuoteOverride >= 0;
      var cost = hasOverride
        ? o.ltlQuoteOverride
        : (cfg.outsource_ltl.baseFee +
           Math.max(0, o.cw_kg - cfg.outsource_ltl.baseKg) * cfg.outsource_ltl.perKg +
           o.cw_kg * o.direct_km * cfg.outsource_ltl.perKgKm);
      var tkm = (o.w_kg / 1000) * o.direct_km;
      ltlTkm += tkm;
      return {
        id: o.id,
        stop: o.stop,
        cost: cost,
        co2e: tkm * ef * LTL_CARBON_FACTOR,
        isOverride: hasOverride
      };
    });
    var ltlCost = ltlBreakdown.reduce(function (acc, item) { return acc + item.cost; }, 0);
    var ltlCo2e = ltlTkm * ef * LTL_CARBON_FACTOR;

    // 3. 外包整趟包車（實報價覆寫 + 起跳里程估算）
    var hasCharterOverride = isFiniteNumber(cfg.outsource_charter.quoteOverride) && cfg.outsource_charter.quoteOverride >= 0;
    var charterCost = hasCharterOverride
      ? cfg.outsource_charter.quoteOverride
      : (cfg.outsource_charter.baseFee + cfg.outsource_charter.perKm * routeInfo.tour_km);

    var modes = [
      { mode: "self", label: "自己送貨（含回程併車）", totalCost: selfCost, totalCo2e: consolidatedCo2e, scopeLabel: "Scope 1 自營車隊", isConsolidated: true },
      { mode: "outsource_charter", label: "外包整趟包車", totalCost: charterCost, totalCo2e: consolidatedCo2e, scopeLabel: "Scope 3 委外包車", isConsolidated: true },
      { mode: "outsource_ltl", label: "外包逐單零擔", totalCost: ltlCost, totalCo2e: ltlCo2e, scopeLabel: "Scope 3 轉運網路", isConsolidated: false }
    ];
    var ranked = modes.slice().sort(function (a, b) { return a.totalCost - b.totalCost; });
    var rankedByCarbon = modes.slice().sort(function (a, b) {
      if (Math.abs(a.totalCo2e - b.totalCo2e) > 1e-4) return a.totalCo2e - b.totalCo2e;
      return a.totalCost - b.totalCost;
    });
    var cheapest = ranked[0];
    var lowestCarbon = rankedByCarbon[0];

    return {
      cheapestMode: cheapest.mode,
      cheapestLabel: cheapest.label,
      cheapestCost: cheapest.totalCost,
      lowestCo2Mode: lowestCarbon.mode,
      lowestCo2Label: lowestCarbon.label,
      lowestCo2: lowestCarbon.totalCo2e,
      rankedModes: ranked,
      rankedByCarbon: rankedByCarbon,
      ltlCarbonFactor: LTL_CARBON_FACTOR,
      self: {
        mode: "self",
        label: "自己送貨（含回程併車）",
        totalCost: selfCost,
        totalCo2e: consolidatedCo2e,
        scopeLabel: "Scope 1 自營車隊",
        dispatchFixedFee: cfg.self.dispatchFixedFee,
        perKmRate: cfg.self.perKmRate,
        billedKm: routeInfo.roundtrip_km,
        includesReturn: true
      },
      outsource_ltl: {
        mode: "outsource_ltl",
        label: "外包逐單零擔",
        totalCost: ltlCost,
        totalCo2e: ltlCo2e,
        scopeLabel: "Scope 3 轉運網路",
        carbonFactor: LTL_CARBON_FACTOR,
        breakdown: ltlBreakdown,
        pricing: cfg.outsource_ltl
      },
      outsource_charter: {
        mode: "outsource_charter",
        label: "外包整趟包車",
        totalCost: charterCost,
        totalCo2e: consolidatedCo2e,
        scopeLabel: "Scope 3 委外包車",
        isOverride: hasCharterOverride,
        pricing: cfg.outsource_charter
      },
      savingsVsCharter: charterCost - selfCost,
      savingsPctVsCharter: charterCost > 0 ? (charterCost - selfCost) / charterCost : 0,
      savingsVsLtl: ltlCost - selfCost,
      savingsPctVsLtl: ltlCost > 0 ? (ltlCost - selfCost) / ltlCost : 0,
      co2SavedVsLtl: ltlCo2e - consolidatedCo2e,
      co2SavedPctVsLtl: ltlCo2e > 0 ? (ltlCo2e - consolidatedCo2e) / ltlCo2e : 0
    };
  }

  /**
   * 核心主入口：整合重量標準、人工併單、三方比價、逐段卸貨動態運費分攤與 ISO 14083 物理實重碳排
   * 嚴格單一核心公式（無多法對照切換）
   */
  function allocateTrip(params) {
    if (!params || !Array.isArray(params.orders)) {
      throw new Error("缺少訂單陣列參數 orders。");
    }

    var weightStdKey = params.weightStandard && WEIGHT_STANDARDS[params.weightStandard]
      ? params.weightStandard
      : "eu_road";
    var carbonStdKey = params.carbonStandard && CARBON_STANDARDS[params.carbonStandard]
      ? params.carbonStandard
      : "defra_2024";
    var weightStd = WEIGHT_STANDARDS[weightStdKey];
    var carbonStd = CARBON_STANDARDS[carbonStdKey];

    var activeOrdersRaw = params.orders.filter(function (o) { return o.selected !== false; });
    if (activeOrdersRaw.length === 0) {
      throw new Error("目前沒有已勾選的併單訂單，請至少保留 1 筆訂單。");
    }

    // 1. 計算國際計費重量 (Chargeable Weight)
    var enriched = activeOrdersRaw.map(function (o, idx) {
      assertPositiveNumber(o.direct_km, "訂單 " + o.id + " 直送距離(km)");
      if (!isFiniteNumber(o.gross)) {
        throw new Error("訂單 " + o.id + " 原毛利必須為有效數值。");
      }
      var cw = computeChargeableWeight(o.w_kg, o.vol, weightStdKey, params.customWeightFactor);
      return Object.assign({}, o, {
        seq: isFiniteNumber(o.seq) ? o.seq : idx + 1,
        vol_w_kg: cw.vol_w_kg,
        cw_kg: cw.cw_kg,
        dominantDim: cw.dominantDim,
        allocatedCost: 0,
        co2e: 0,
        cum_km: 0
      });
    });

    // 2. 拆解人工併單巡迴路段
    var routeInfo = resolveRouteLegs(enriched, params.depot || "五股倉", params.distanceMatrix);

    // 3. 痛點 1：三方案減碳優先與附加運費比對
    var ef = carbonStd.ef;
    var comparison = compareDeliveryModes(enriched, routeInfo, params.pricing, ef);
    var ltlCostMap = {};
    comparison.outsource_ltl.breakdown.forEach(function (item) {
      ltlCostMap[item.id] = item.cost;
    });

    var activeMode = (params.modeOverride &&
      (params.modeOverride === "self" || params.modeOverride === "outsource_ltl" || params.modeOverride === "outsource_charter" || params.modeOverride === "hybrid"))
      ? params.modeOverride
      : comparison.cheapestMode;

    var ltlSplitSet = {};
    if (activeMode === "hybrid" && Array.isArray(params.ltlOrderIds)) {
      params.ltlOrderIds.forEach(function (id) { ltlSplitSet[id] = true; });
    }
    var splitCount = Object.keys(ltlSplitSet).length;
    if (activeMode === "hybrid" && (splitCount === 0 || splitCount >= enriched.length)) {
      activeMode = splitCount >= enriched.length ? "outsource_ltl" : comparison.cheapestMode;
    }

    var totalCost = activeMode === "hybrid" ? 0 : comparison[activeMode].totalCost;

    // 4. 依選定配送模式計算各段動態載重、逐段分攤運費與物理實重碳排
    var byId = {};
    enriched.forEach(function (o) {
      o.ltlCost = ltlCostMap[o.id];
      o.deliveryChannel = activeMode === "outsource_ltl" ? "outsource_ltl" : (ltlSplitSet[o.id] ? "outsource_ltl" : activeMode);
      o.ltlCarbonFactor = o.deliveryChannel === "outsource_ltl" ? LTL_CARBON_FACTOR : 1;
      byId[o.id] = o;
    });

    var legSummaries = [];
    var total_tkm = 0;
    var total_co2e = 0;
    var activeModeLabel = activeMode === "hybrid" ? "智慧混合分流（自送併車＋偏遠零擔）" : comparison[activeMode].label;

    if (activeMode === "outsource_ltl") {
      enriched.forEach(function (o) {
        o.allocatedCost = o.ltlCost;
        var tkm = (o.w_kg / 1000) * o.direct_km;
        o.co2e = tkm * ef * LTL_CARBON_FACTOR;
        o.cum_km = o.direct_km;
        total_tkm += tkm;
        total_co2e += o.co2e;
      });
    } else if (activeMode === "hybrid") {
      var ltlOrders = enriched.filter(function (o) { return Boolean(ltlSplitSet[o.id]); });
      var consOrders = enriched.filter(function (o) { return !ltlSplitSet[o.id]; });
      var subRoute = resolveRouteLegs(consOrders, params.depot || "五股倉", params.distanceMatrix);
      routeInfo = subRoute;
      var subComp = compareDeliveryModes(consOrders, subRoute, params.pricing, ef);
      var consMode = subComp.self.totalCost <= subComp.outsource_charter.totalCost ? "self" : "outsource_charter";
      var consCost = subComp[consMode].totalCost;
      var ltlSum = ltlOrders.reduce(function (acc, o) { return acc + o.ltlCost; }, 0);
      totalCost = consCost + ltlSum;
      activeModeLabel = "智慧混合分流（" + (consMode === "self" ? "自送" : "包車") + " " + consOrders.length + " 筆＋零擔 " + ltlOrders.length + " 筆）";

      ltlOrders.forEach(function (o) {
        o.deliveryChannel = "outsource_ltl";
        o.ltlCarbonFactor = LTL_CARBON_FACTOR;
        o.allocatedCost = o.ltlCost;
        var tkm = (o.w_kg / 1000) * o.direct_km;
        o.co2e = tkm * ef * LTL_CARBON_FACTOR;
        o.cum_km = o.direct_km;
        total_tkm += tkm;
        total_co2e += o.co2e;
      });

      var stopUnloadedH = {};
      for (var hj = 0; hj < subRoute.legs.length; hj++) {
        var hleg = subRoute.legs[hj];
        var honboard = consOrders.filter(function (o) { return !stopUnloadedH[o.id]; });
        var hw_on = honboard.reduce(function (acc, o) { return acc + o.w_kg; }, 0);
        var hcw_on = honboard.reduce(function (acc, o) { return acc + o.cw_kg; }, 0);
        var hShare = subRoute.tour_km > 0 ? (hleg.leg_km / subRoute.tour_km) : 0;
        var hLegCost = consCost * hShare;
        var hLegTkm = (hw_on / 1000) * hleg.leg_km;
        var hLegCo2 = hLegTkm * ef;
        total_tkm += hLegTkm;
        total_co2e += hLegCo2;

        honboard.forEach(function (o) {
          o.deliveryChannel = consMode;
          o.allocatedCost += hcw_on > 0 ? hLegCost * (o.cw_kg / hcw_on) : 0;
          o.co2e += hw_on > 0 ? hLegCo2 * (o.w_kg / hw_on) : 0;
          o.cum_km += hleg.leg_km;
        });

        legSummaries.push({
          legIndex: hleg.legIndex,
          from: hleg.from,
          to: hleg.to,
          leg_km: hleg.leg_km,
          cum_tour_km: hleg.cum_tour_km,
          estimated: hleg.estimated,
          unloadOrderIds: hleg.unloadOrderIds,
          onboardOrderIds: honboard.map(function (x) { return x.id; }),
          onboard_w_kg: hw_on,
          onboard_w_ton: hw_on / 1000,
          onboard_cw_kg: hcw_on,
          legCostShare: hShare,
          legCost: hLegCost,
          legTkm: hLegTkm,
          legCo2e: hLegCo2
        });

        hleg.unloadOrderIds.forEach(function (uid) { stopUnloadedH[uid] = true; });
      }
    } else {
      // 併車動態逐段卸貨：建構每段在車訂單集合
      var stopUnloadedIds = {};
      for (var j = 0; j < routeInfo.legs.length; j++) {
        var leg = routeInfo.legs[j];
        var onboard = enriched.filter(function (o) { return !stopUnloadedIds[o.id]; });

        var w_onboard = onboard.reduce(function (acc, o) { return acc + o.w_kg; }, 0);
        var cw_onboard = onboard.reduce(function (acc, o) { return acc + o.cw_kg; }, 0);
        var legCostShare = routeInfo.tour_km > 0 ? (leg.leg_km / routeInfo.tour_km) : 0;
        var legCost = totalCost * legCostShare;
        var legTkm = (w_onboard / 1000) * leg.leg_km;
        var legCo2e = legTkm * ef;

        total_tkm += legTkm;
        total_co2e += legCo2e;

        onboard.forEach(function (o) {
          o.allocatedCost += cw_onboard > 0 ? legCost * (o.cw_kg / cw_onboard) : 0;
          o.co2e += w_onboard > 0 ? legCo2e * (o.w_kg / w_onboard) : 0;
          o.cum_km += leg.leg_km;
        });

        legSummaries.push({
          legIndex: leg.legIndex,
          from: leg.from,
          to: leg.to,
          leg_km: leg.leg_km,
          cum_tour_km: leg.cum_tour_km,
          estimated: leg.estimated,
          unloadOrderIds: leg.unloadOrderIds,
          onboardOrderIds: onboard.map(function (x) { return x.id; }),
          onboard_w_kg: w_onboard,
          onboard_w_ton: w_onboard / 1000,
          onboard_cw_kg: cw_onboard,
          legCostShare: legCostShare,
          legCost: legCost,
          legTkm: legTkm,
          legCo2e: legCo2e
        });

        leg.unloadOrderIds.forEach(function (uid) {
          stopUnloadedIds[uid] = true;
        });
      }
    }

    var total_w_kg = enriched.reduce(function (a, o) { return a + o.w_kg; }, 0);
    var total_vol_cbm = enriched.reduce(function (a, o) { return a + o.vol; }, 0);
    var total_cw_kg = enriched.reduce(function (a, o) { return a + o.cw_kg; }, 0);
    var total_gross = enriched.reduce(function (a, o) { return a + o.gross; }, 0);

    var orderResults = enriched.map(function (o) {
      var netProfit = o.gross - o.allocatedCost;
      var isLoss = netProfit < 0;
      var qtyNum = isFiniteNumber(o.qty) && o.qty > 0 ? o.qty : 1;
      var unitCo2e = o.co2e / qtyNum;
      return Object.assign({}, o, {
        qtyNum: qtyNum,
        unitLabel: o.unitLabel || "件",
        unitCo2e: unitCo2e,
        cw_pct: total_cw_kg > 0 ? o.cw_kg / total_cw_kg : 0,
        w_pct: total_w_kg > 0 ? o.w_kg / total_w_kg : 0,
        netProfit: netProfit,
        isLoss: isLoss,
        costShare: totalCost > 0 ? o.allocatedCost / totalCost : 0,
        co2Share: total_co2e > 0 ? o.co2e / total_co2e : 0
      });
    });

    var sumAllocCost = orderResults.reduce(function (a, o) { return a + o.allocatedCost; }, 0);
    var sumNet = orderResults.reduce(function (a, o) { return a + o.netProfit; }, 0);
    var sumCo2 = orderResults.reduce(function (a, o) { return a + o.co2e; }, 0);
    var totalQty = orderResults.reduce(function (a, o) { return a + o.qtyNum; }, 0);
    var avgUnitCo2e = totalQty > 0 ? total_co2e / totalQty : 0;
    var lossOrders = orderResults.filter(function (o) { return o.isLoss; });
    var hiddenLossSum = lossOrders.reduce(function (a, o) { return a + Math.abs(o.netProfit); }, 0);

    var costDiff = sumAllocCost - totalCost;
    var netDiff = sumNet - (total_gross - totalCost);
    var co2Diff = sumCo2 - total_co2e;

    return {
      weightStandard: weightStd,
      carbonStandard: carbonStd,
      activeMode: activeMode,
      activeModeLabel: activeModeLabel,
      ltlOrderIds: activeMode === "hybrid" ? Object.keys(ltlSplitSet) : [],
      comparison: comparison,
      route: routeInfo,
      routeLegs: legSummaries,
      orders: orderResults,
      totals: {
        orderCount: orderResults.length,
        stopCount: routeInfo.stopCount,
        total_w_kg: total_w_kg,
        total_vol_cbm: total_vol_cbm,
        total_cw_kg: total_cw_kg,
        total_gross: total_gross,
        total_cost: totalCost,
        total_net: total_gross - totalCost,
        total_tkm: total_tkm,
        total_co2e: total_co2e,
        totalQty: totalQty,
        avgUnitCo2e: avgUnitCo2e,
        tour_km: routeInfo.tour_km,
        return_km: routeInfo.return_km,
        roundtrip_km: routeInfo.roundtrip_km,
        lossOrderIds: lossOrders.map(function (o) { return o.id; }),
        hiddenLossCount: lossOrders.length,
        hiddenLossSum: hiddenLossSum
      },
      convergence: {
        costDiff: costDiff,
        netDiff: netDiff,
        co2Diff: co2Diff,
        passed: Math.abs(costDiff) < 1e-6 && Math.abs(netDiff) < 1e-6 && Math.abs(co2Diff) < 1e-6
      }
    };
  }

  /**
   * 解析標準 ERP 匯出 CSV（支援選填配送順序、段距覆寫與外包零擔報價覆寫）
   */
  function parseOrdersCsv(csvText) {
    if (typeof csvText !== "string" || !csvText.trim()) {
      throw new Error("CSV 內容為空，請匯入含標題列與至少 1 筆訂單之 CSV。");
    }
    var lines = csvText.trim().split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
    if (lines.length < 2) {
      throw new Error("CSV 至少需包含標題列與 1 筆訂單。");
    }

    var headers = lines[0].split(",").map(function (h) { return h.trim(); });
    var idxId = headers.findIndex(function (h) { return h.indexOf("訂單") !== -1 && h.indexOf("順序") === -1; });
    var idxStop = headers.findIndex(function (h) { return h.indexOf("目的地") !== -1 || h.indexOf("站點") !== -1; });
    var idxW = headers.findIndex(function (h) { return h.indexOf("重量") !== -1; });
    var idxV = headers.findIndex(function (h) { return h.indexOf("材積") !== -1; });
    var idxD = headers.findIndex(function (h) { return h.indexOf("直送") !== -1 || h.indexOf("直達") !== -1 || (h.indexOf("距離") !== -1 && h.indexOf("段") === -1); });
    var idxG = headers.findIndex(function (h) { return h.indexOf("毛利") !== -1; });
    var idxSeq = headers.findIndex(function (h) { return h.indexOf("順序") !== -1; });
    var idxLeg = headers.findIndex(function (h) { return h.indexOf("段距") !== -1; });
    var idxLtl = headers.findIndex(function (h) { return h.indexOf("零擔") !== -1; });

    if (idxId < 0 || idxStop < 0 || idxW < 0 || idxV < 0 || idxD < 0 || idxG < 0) {
      throw new Error("CSV 缺少必要欄位（訂單、目的地、重量(kg)、材積(CBM)、直送距離(km)、原毛利(元)）。");
    }

    var parsed = [];
    for (var i = 1; i < lines.length; i++) {
      var cols = lines[i].split(",").map(function (c) { return c.trim(); });
      if (cols.length < 6) {
        throw new Error("第 " + (i + 1) + " 列欄位數量不足。");
      }
      var id = cols[idxId];
      var stop = cols[idxStop];
      var w = parseFloat(cols[idxW]);
      var v = parseFloat(cols[idxV]);
      var d = parseFloat(cols[idxD]);
      var g = parseFloat(cols[idxG]);

      if (!id || !stop) {
        throw new Error("第 " + (i + 1) + " 列缺少訂單編號或目的地。");
      }
      if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(v) || v < 0 || !Number.isFinite(d) || d <= 0 || !Number.isFinite(g)) {
        throw new Error("第 " + (i + 1) + " 列數值無效（重量與直送距離必須 > 0，材積須 >= 0）。");
      }

      var item = {
        id: id,
        stop: stop,
        w_kg: w,
        vol: v,
        direct_km: d,
        gross: g,
        seq: idxSeq >= 0 && Number.isFinite(parseFloat(cols[idxSeq])) ? parseFloat(cols[idxSeq]) : i,
        selected: true
      };
      if (idxLeg >= 0 && Number.isFinite(parseFloat(cols[idxLeg])) && parseFloat(cols[idxLeg]) > 0) {
        item.leg_km_override = parseFloat(cols[idxLeg]);
      }
      if (idxLtl >= 0 && Number.isFinite(parseFloat(cols[idxLtl])) && parseFloat(cols[idxLtl]) >= 0) {
        item.ltlQuoteOverride = parseFloat(cols[idxLtl]);
      }
      parsed.push(item);
    }

    if (parsed.length === 0) {
      throw new Error("未解析出有效訂單。");
    }
    return parsed;
  }

  function haversineRoadKmFallback(a, b) {
    if (!a || !b || !isFiniteNumber(a.lat) || !isFiniteNumber(a.lng) || !isFiniteNumber(b.lat) || !isFiniteNumber(b.lng)) {
      return null;
    }
    var R = 6371;
    var toR = function (d) { return (d * Math.PI) / 180; };
    var dLat = toR(b.lat - a.lat);
    var dLng = toR(b.lng - a.lng);
    var s1 = Math.sin(dLat / 2);
    var s2 = Math.sin(dLng / 2);
    var h = s1 * s1 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * s2 * s2;
    var km = 2 * R * Math.asin(Math.min(1, Math.sqrt(h))) * 1.30;
    return Math.max(0.5, Math.round(km * 10) / 10);
  }

  function pairDist(fromNode, toNode, distanceMatrix) {
    if (fromNode.name === toNode.name) return 0;
    var m = lookupMatrix(distanceMatrix, fromNode.name, toNode.name);
    if (m !== null) return m;
    var h = haversineRoadKmFallback(fromNode, toNode);
    if (h !== null) return h;
    if (isFiniteNumber(toNode.direct_km) && isFiniteNumber(fromNode.direct_km)) {
      return Math.max(1, Math.abs(toNode.direct_km - fromNode.direct_km));
    }
    return isFiniteNumber(toNode.direct_km) ? toNode.direct_km : 5.0;
  }

  function buildPairwiseMatrix(depotName, depotCoords, activeOrders, baseMatrix) {
    var nodes = [{ name: depotName, lat: depotCoords && depotCoords.lat, lng: depotCoords && depotCoords.lng, direct_km: 0 }];
    var seen = {};
    seen[depotName] = true;
    activeOrders.forEach(function (o) {
      if (!seen[o.stop]) {
        seen[o.stop] = true;
        nodes.push({ name: o.stop, lat: o.lat, lng: o.lng, direct_km: o.direct_km });
      }
    });
    var mat = {};
    nodes.forEach(function (a) {
      mat[a.name] = {};
      nodes.forEach(function (b) {
        mat[a.name][b.name] = pairDist(a, b, baseMatrix);
      });
    });
    return mat;
  }

  function solveBestRouteOrder(subset, depotName, mat) {
    if (subset.length <= 1) return subset.slice();

    // 減碳優先：評估逐段卸貨總噸公里 (tkm) 與總往返里程 (roundtrip)
    // 優先先卸重貨、減少重貨隨車空跑里程，再以總里程最小化決勝
    function evalOrder(arr) {
      var prev = depotName;
      var tour = 0;
      var tkm = 0;
      var remW = 0;
      for (var w = 0; w < arr.length; w++) remW += (arr[w].w_kg || 0);
      for (var i = 0; i < arr.length; i++) {
        var legKm = mat[prev][arr[i].stop];
        tour += legKm;
        tkm += (remW / 1000) * legKm;
        remW -= (arr[i].w_kg || 0);
        prev = arr[i].stop;
      }
      var ret = mat[prev][depotName];
      return { tour: tour, roundtrip: tour + ret, tkm: tkm };
    }

    // Exact exhaustive search for N <= 7 (at most 5040 permutations — < 3ms)
    if (subset.length <= 7) {
      var best = null;
      var bestTkm = Infinity;
      var bestRt = Infinity;
      var used = new Array(subset.length).fill(false);
      var cur = [];
      function dfs() {
        if (cur.length === subset.length) {
          var ev = evalOrder(cur);
          if (ev.tkm < bestTkm - 1e-4 || (Math.abs(ev.tkm - bestTkm) <= 1e-4 && ev.roundtrip < bestRt - 1e-4)) {
            bestTkm = ev.tkm;
            bestRt = ev.roundtrip;
            best = cur.slice();
          }
          return;
        }
        for (var i = 0; i < subset.length; i++) {
          if (used[i]) continue;
          used[i] = true;
          cur.push(subset[i]);
          dfs();
          cur.pop();
          used[i] = false;
        }
      }
      dfs();
      return best || subset.slice();
    }

    // Heavy-weighted nearest-neighbor + 2-opt fallback for N > 7
    var rem = subset.slice();
    var route = [];
    var curStop = depotName;
    while (rem.length) {
      var bestIdx = 0;
      var bestScore = Infinity;
      for (var k = 0; k < rem.length; k++) {
        var d = mat[curStop][rem[k].stop];
        var sc = d / Math.max(10, rem[k].w_kg || 10);
        if (sc < bestScore) { bestScore = sc; bestIdx = k; }
      }
      var picked = rem.splice(bestIdx, 1)[0];
      route.push(picked);
      curStop = picked.stop;
    }
    var improved = true;
    while (improved) {
      improved = false;
      var baseEv = evalOrder(route);
      for (var a = 0; a < route.length - 1; a++) {
        for (var b = a + 1; b < route.length; b++) {
          var cand = route.slice(0, a).concat(route.slice(a, b + 1).reverse(), route.slice(b + 1));
          var candEv = evalOrder(cand);
          if (candEv.tkm < baseEv.tkm - 1e-4 || (Math.abs(candEv.tkm - baseEv.tkm) <= 1e-4 && candEv.roundtrip < baseEv.roundtrip - 1e-4)) {
            route = cand;
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
    }
    return route;
  }

  /**
   * 減碳優先＋兼顧成本之智慧路線與分流最佳化 (Carbon-First + Cost-Aware)
   * 先以低噸公里順序最小化 WTW 總碳排，再結合影子碳價與總運費平衡極端偏遠空車繞行
   */
  function optimizeTripPlan(params) {
    var activeOrders = (params.orders || []).filter(function (o) { return o.selected !== false; });
    if (activeOrders.length === 0) {
      throw new Error("目前無已勾選訂單可供最佳化。");
    }
    var depotName = params.depot || "五股倉";
    var mat = buildPairwiseMatrix(depotName, params.depotCoords, activeOrders, params.distanceMatrix);

    // Current baseline evaluation
    var currentRes = allocateTrip(params);

    function evaluateCandidate(consSubset, ltlSubset) {
      // Strip manual leg/return overrides so candidate order uses exact pairwise distances
      var orderedCons = solveBestRouteOrder(consSubset, depotName, mat);
      var candidateOrders = [];
      orderedCons.forEach(function (o, idx) {
        var copy = Object.assign({}, o, { seq: idx + 1, selected: true });
        delete copy.leg_km_override;
        delete copy.return_km_override;
        candidateOrders.push(copy);
      });
      var ltlIds = [];
      ltlSubset.forEach(function (o, idx) {
        var copy = Object.assign({}, o, { seq: orderedCons.length + idx + 1, selected: true });
        delete copy.leg_km_override;
        delete copy.return_km_override;
        candidateOrders.push(copy);
        ltlIds.push(o.id);
      });

      var modeOverride = ltlIds.length === 0
        ? null
        : (orderedCons.length === 0 ? "outsource_ltl" : "hybrid");

      var res = allocateTrip({
        orders: candidateOrders,
        depot: depotName,
        distanceMatrix: mat,
        weightStandard: params.weightStandard,
        carbonStandard: params.carbonStandard,
        pricing: params.pricing,
        modeOverride: modeOverride,
        ltlOrderIds: ltlIds
      });

      // Carbon-First: only consider reverse order if it achieves equal/lower CO2e AND better net profit
      if (orderedCons.length >= 2) {
        var revCons = orderedCons.slice().reverse();
        var revOrders = [];
        revCons.forEach(function (o, idx) {
          var copy = Object.assign({}, o, { seq: idx + 1, selected: true });
          delete copy.leg_km_override;
          delete copy.return_km_override;
          revOrders.push(copy);
        });
        ltlSubset.forEach(function (o, idx) {
          var copy = Object.assign({}, o, { seq: revCons.length + idx + 1, selected: true });
          delete copy.leg_km_override;
          delete copy.return_km_override;
          revOrders.push(copy);
        });
        var revRes = allocateTrip({
          orders: revOrders,
          depot: depotName,
          distanceMatrix: mat,
          weightStandard: params.weightStandard,
          carbonStandard: params.carbonStandard,
          pricing: params.pricing,
          modeOverride: modeOverride,
          ltlOrderIds: ltlIds
        });
        var revBetter =
          revRes.totals.total_co2e < res.totals.total_co2e - 0.005 ||
          (Math.abs(revRes.totals.total_co2e - res.totals.total_co2e) <= 0.005 &&
            revRes.totals.total_net > res.totals.total_net + 0.5);
        if (revBetter) {
          res = revRes;
          orderedCons = revCons;
        }
      }

      var ecoScore = res.totals.total_cost + res.totals.total_co2e * CARBON_SHADOW_PRICE_NTD;
      return {
        mode: res.activeMode,
        modeLabel: res.activeModeLabel,
        orderedIds: orderedCons.map(function (o) { return o.id; }),
        orderedStops: orderedCons.map(function (o) { return o.id + " " + o.stop; }),
        ltlOrderIds: ltlIds,
        ltlStops: ltlSubset.map(function (o) { return o.id + " " + o.stop; }),
        totalCost: res.totals.total_cost,
        totalNet: res.totals.total_net,
        totalCo2e: res.totals.total_co2e,
        ecoScore: ecoScore,
        tourKm: res.totals.tour_km,
        roundtripKm: res.totals.roundtrip_km,
        hiddenLossCount: res.totals.hiddenLossCount,
        hiddenLossSum: res.totals.hiddenLossSum,
        lossOrderIds: res.totals.lossOrderIds
      };
    }

    var candidates = [];
    if (activeOrders.length <= 8) {
      var totalMasks = 1 << activeOrders.length;
      for (var mask = 0; mask < totalMasks; mask++) {
        var cons = [];
        var ltl = [];
        for (var i = 0; i < activeOrders.length; i++) {
          if (mask & (1 << i)) cons.push(activeOrders[i]);
          else ltl.push(activeOrders[i]);
        }
        candidates.push(evaluateCandidate(cons, ltl));
      }
    } else {
      // For N > 8: test all-consolidated, all-LTL, and splitting off loss/distant orders
      candidates.push(evaluateCandidate(activeOrders, []));
      candidates.push(evaluateCandidate([], activeOrders));
      var lossSet = {};
      currentRes.totals.lossOrderIds.forEach(function (id) { lossSet[id] = true; });
      if (currentRes.totals.hiddenLossCount > 0 && currentRes.totals.hiddenLossCount < activeOrders.length) {
        candidates.push(evaluateCandidate(
          activeOrders.filter(function (o) { return !lossSet[o.id]; }),
          activeOrders.filter(function (o) { return Boolean(lossSet[o.id]); })
        ));
      }
    }

    candidates.sort(function (a, b) {
      // Carbon-First + Cost-Aware: minimize ecoScore (totalCost + totalCo2e * NT$500/kgCO2e)
      if (Math.abs(a.ecoScore - b.ecoScore) > 1.0) return a.ecoScore - b.ecoScore;
      // Tie-break 1: strictly lower WTW total CO2e
      if (Math.abs(a.totalCo2e - b.totalCo2e) > 0.002) return a.totalCo2e - b.totalCo2e;
      // Tie-break 2: higher total net profit (= lower freight cost)
      if (Math.abs(b.totalNet - a.totalNet) > 0.5) return b.totalNet - a.totalNet;
      // Tie-break 3: fewer hidden losses
      if (a.hiddenLossCount !== b.hiddenLossCount) return a.hiddenLossCount - b.hiddenLossCount;
      return a.hiddenLossSum - b.hiddenLossSum;
    });

    var best = candidates[0];
    var costSaved = currentRes.totals.total_cost - best.totalCost;
    var profitGain = best.totalNet - currentRes.totals.total_net;
    var lossReduced = currentRes.totals.hiddenLossSum - best.hiddenLossSum;
    var co2Saved = currentRes.totals.total_co2e - best.totalCo2e;
    var co2SavedPct = currentRes.totals.total_co2e > 0 ? co2Saved / currentRes.totals.total_co2e : 0;
    var currentEco = currentRes.totals.total_cost + currentRes.totals.total_co2e * CARBON_SHADOW_PRICE_NTD;
    var isAlreadyOptimal =
      co2Saved <= 0.005 &&
      (currentEco - best.ecoScore) <= 1.0;

    return {
      current: {
        mode: currentRes.activeMode,
        totalCost: currentRes.totals.total_cost,
        totalNet: currentRes.totals.total_net,
        totalCo2e: currentRes.totals.total_co2e,
        hiddenLossCount: currentRes.totals.hiddenLossCount,
        hiddenLossSum: currentRes.totals.hiddenLossSum,
        tourKm: currentRes.totals.tour_km,
        roundtripKm: currentRes.totals.roundtrip_km
      },
      best: best,
      co2Saved: co2Saved,
      co2SavedPct: co2SavedPct,
      costSaved: costSaved,
      profitGain: profitGain,
      lossReduced: lossReduced,
      isAlreadyOptimal: isAlreadyOptimal
    };
  }

  return {
    WEIGHT_STANDARDS: WEIGHT_STANDARDS,
    CARBON_STANDARDS: CARBON_STANDARDS,
    LTL_CARBON_FACTOR: LTL_CARBON_FACTOR,
    CARBON_SHADOW_PRICE_NTD: CARBON_SHADOW_PRICE_NTD,
    DEFAULT_PRICING: DEFAULT_PRICING,
    computeChargeableWeight: computeChargeableWeight,
    resolveRouteLegs: resolveRouteLegs,
    compareDeliveryModes: compareDeliveryModes,
    allocateTrip: allocateTrip,
    optimizeTripPlan: optimizeTripPlan,
    parseOrdersCsv: parseOrdersCsv
  };
});
