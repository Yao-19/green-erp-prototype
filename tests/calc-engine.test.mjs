import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const calc = require("../js/calc-engine.js");
const data = require("../js/data.js");

function near(actual, expected, eps = 1e-6, msg = "") {
  assert.ok(Math.abs(actual - expected) <= eps, `${msg} expected ${expected}, got ${actual}`);
}

test("data.js 採用德麥 113 年 32.36% 真實毛利率推算基準，移除車種/溫度/環境部欄位並含 7x7 矩陣與座標", () => {
  assert.equal("vehicle" in data, false);
  assert.equal("cold_chain_co2e" in data, false);
  assert.equal("capacity_cbm" in data, false);
  assert.equal("ef" in data, false);
  assert.equal("moenv" in data.carbonStandards, false);
  assert.equal(data.grossMarginRate, 0.3236);
  assert.equal(Object.keys(data.distanceMatrix).length, 7);
  assert.equal(data.orders.length, 6);
  data.orders.forEach((o) => {
    assert.equal(typeof o.lat, "number");
    assert.equal(typeof o.lng, "number");
    assert.equal(o.gross, Math.round(o.salesAmount * data.grossMarginRate));
  });
});

test("6 站真實品項基準三方比價：自送 NT$ 2,814.0 最便宜且誤差為 0", () => {
  const res = calc.allocateTrip({
    orders: data.orders,
    depot: data.depot,
    distanceMatrix: data.distanceMatrix,
    weightStandard: "eu_road",
    carbonStandard: "defra_2024",
    pricing: data.defaultPricing
  });

  near(res.route.tour_km, 46.5, 1e-9, "tour_km");
  near(res.route.return_km, 38.0, 1e-9, "return_km");
  near(res.route.roundtrip_km, 84.5, 1e-9, "roundtrip_km");

  near(res.comparison.self.totalCost, 2814.0, 1e-9, "selfCost");
  near(res.comparison.outsource_charter.totalCost, 3600.0, 1e-9, "charterCost");
  assert.equal(res.comparison.cheapestMode, "self");
  assert.equal(res.activeMode, "self");
  near(res.comparison.savingsVsCharter, 786.0, 1e-9);
  assert.equal(res.convergence.passed, true);
});

test("6 站逐段卸貨動態運費分攤（真實烘焙品項）：揭露遠距輕泡單 F 隱性虧損 -825.1 元", () => {
  const res = calc.allocateTrip({
    orders: data.orders,
    depot: data.depot,
    distanceMatrix: data.distanceMatrix,
    weightStandard: "eu_road",
    carbonStandard: "defra_2024",
    pricing: data.defaultPricing
  });

  const byId = Object.fromEntries(res.orders.map((o) => [o.id, o]));
  near(byId.B.cw_kg, 300.0, 1e-6);
  near(byId.A.cw_kg, 400.0, 1e-6);
  near(byId.C.cw_kg, 125.0, 1e-6);
  near(byId.D.cw_kg, 30.0, 1e-6);
  near(byId.E.cw_kg, 146.52, 1e-6);
  near(byId.F.cw_kg, 83.25, 1e-6);

  near(byId.B.allocatedCost, 115.5, 0.2);
  near(byId.A.allocatedCost, 376.1, 0.2);
  near(byId.C.allocatedCost, 257.1, 0.2);
  near(byId.D.allocatedCost, 100.1, 0.2);
  near(byId.E.allocatedCost, 736.1, 0.2);
  near(byId.F.allocatedCost, 1229.1, 0.2);

  near(byId.F.netProfit, -824.1, 0.2);
  assert.deepEqual(res.totals.lossOrderIds, ["F"]);
  near(res.convergence.costDiff, 0, 1e-9);
  near(res.convergence.netDiff, 0, 1e-9);
  near(res.convergence.co2Diff, 0, 1e-9);
});

test("三種國際重量標準切換僅影響計費重與運費，不改變物理實重碳排", () => {
  const eu = calc.allocateTrip({ orders: data.orders, depot: data.depot, distanceMatrix: data.distanceMatrix, weightStandard: "eu_road" });
  const intl = calc.allocateTrip({ orders: data.orders, depot: data.depot, distanceMatrix: data.distanceMatrix, weightStandard: "intl_road" });
  const iata = calc.allocateTrip({ orders: data.orders, depot: data.depot, distanceMatrix: data.distanceMatrix, weightStandard: "iata_air" });

  assert.ok(eu.totals.total_cw_kg > intl.totals.total_cw_kg);
  assert.ok(intl.totals.total_cw_kg > iata.totals.total_cw_kg);
  near(eu.totals.total_co2e, intl.totals.total_co2e, 1e-9);
  near(intl.totals.total_co2e, iata.totals.total_co2e, 1e-9);
});

test("人工併單：取消勾選只留單筆 D 單時，自動推薦外包逐單零擔", () => {
  const onlyD = data.orders.map((o) => ({ ...o, selected: o.id === "D" }));
  const res = calc.allocateTrip({
    orders: onlyD,
    depot: data.depot,
    distanceMatrix: data.distanceMatrix,
    pricing: { outsource_charter: { quoteOverride: null } }
  });
  assert.equal(res.comparison.cheapestMode, "outsource_ltl");
  assert.equal(res.activeMode, "outsource_ltl");
  assert.equal(res.convergence.passed, true);
});

test("地圖選點段距覆寫與自訂地點收斂驗證", () => {
  const customOrders = [
    { id: "X1", stop: "新莊副都心", seq: 1, w_kg: 200, vol: 0.4, direct_km: 4.5, leg_km_override: 4.5, gross: 1800 },
    { id: "X2", stop: "林口三井", seq: 2, w_kg: 80, vol: 0.5, direct_km: 12.8, leg_km_override: 11.2, return_km_override: 13.0, gross: 1200 }
  ];
  const res = calc.allocateTrip({
    orders: customOrders,
    depot: "林口倉",
    distanceMatrix: data.distanceMatrix,
    modeOverride: "self"
  });
  assert.equal(res.routeLegs.length, 2);
  near(res.routeLegs[0].leg_km, 4.5, 1e-9);
  near(res.routeLegs[1].leg_km, 11.2, 1e-9);
  near(res.route.return_km, 13.0, 1e-9);
  assert.equal(res.convergence.passed, true);
});

test("智慧路線與分流最佳化：基準 6 筆自動找出利潤最高且虧損歸零路線", () => {
  const opt = calc.optimizeTripPlan({
    orders: data.orders,
    depot: data.depot,
    depotCoords: data.depotCoords,
    distanceMatrix: data.distanceMatrix,
    weightStandard: "eu_road",
    carbonStandard: "defra_2024",
    pricing: data.defaultPricing
  });
  assert.equal(opt.isAlreadyOptimal, false);
  assert.equal(opt.current.hiddenLossCount, 1);
  assert.equal(opt.best.hiddenLossCount, 0);
  assert.ok(opt.best.totalNet > opt.current.totalNet);
  near(opt.best.totalCost, 2804.4, 0.2);
});

test("智慧混合分流：極遠偏遠小單自動分流改派外包零擔以最大化利潤", () => {
  const withFarOutlier = data.orders.slice(0, 3).concat([
    {
      id: "Z", stop: "台中遠距點", seq: 4, selected: true,
      lat: 24.1477, lng: 120.6736, // ~130 km away from Taipei!
      w_kg: 10, vol: 0.05, direct_km: 155.0, gross: 1200, ltlQuoteOverride: 280
    }
  ]);
  const opt = calc.optimizeTripPlan({
    orders: withFarOutlier,
    depot: data.depot,
    depotCoords: data.depotCoords,
    distanceMatrix: data.distanceMatrix,
    weightStandard: "eu_road",
    carbonStandard: "defra_2024",
    pricing: data.defaultPricing
  });
  assert.equal(opt.best.mode, "hybrid");
  assert.deepEqual(opt.best.ltlOrderIds, ["Z"]);
  assert.ok(opt.profitGain > 100);
});

test("CSV 解析與錯誤檢查", () => {
  const parsed = calc.parseOrdersCsv(data.sampleCsv);
  assert.equal(parsed.length, 6);
  assert.equal(parsed[0].id, "B");
  assert.throws(() => calc.parseOrdersCsv(data.invalidCsv), /缺少必要欄位/);
});
