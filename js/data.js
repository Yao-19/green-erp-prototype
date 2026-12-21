/* ==========================================================================
   Green ERP Single Source of Truth Data Module (Verified Public Data Edition)
   - Carbon Standards (Primary): ISO 14083:2023 WTW
     * DEFRA 2024 All HGVs Average WTW: 0.12715 kgCO2e/tkm (TTW 0.10356 + WTT 0.02359)
     * GLEC Framework v3.0 Road Mix WTW: 0.101 kgCO2e/tkm
     * GLEC v3.0 Hub-and-Spoke LTL Network Multiplier: 1.60x
   - Enterprise Benchmark: Tehmag Foods (1264) FY2025 (114 年度) Consolidated Financials
     (FY2025 Revenue ~NT$ 6.780B, Gross Margin = 32.21%, Selling Expense ~NT$ 5.69B / 8.40%;
      2025 Sustainability Report: 17,572 annual clients, ~10,000 monthly, ~50 fleet trucks)
   - Order Specs: Real Taiwanese bakery wholesale items, box weights/volumes & prices
     Gross Profit (Add-on Reference) = Unit Wholesale Price * Qty * 32.21%
   - Freight Benchmarks (Add-on Business Reference):
     * Self: CPC Super Diesel ~NT$ 29.9/L / 7.5 km/L (~NT$ 4/km fuel + NT$ 8/km maint/depr = NT$ 12/km) + NT$ 1,800 dispatch fixed
     * Outsource Charter: Lalamove TW 3.49T base/km & Taipei multi-stop charter benchmark (NT$ 3,600 override)
     * Outsource LTL: Kerry TJ / HCT volumetric-vs-weight ("1 才 = 10 kg") formula structure
   - Coordinates (WGS84) & 7x7 Google Maps Road Distance Matrix for Interactive Map Picker
   ========================================================================== */
(function (global) {
  "use strict";

  var data = {
    company: "德麥食品股份有限公司",
    stockCode: "1264",
    grossMarginRate: 0.3221,
    grossMarginSource: "德麥食品 (1264) 114 年度（2025）合併財報營業毛利率 32.21%（年營收 67.80 億、推銷費用約 5.69 億／8.40%；2025 永續報告書揭露約 50 台車隊服務 17,572 家客戶）",
    depot: "五股倉",
    depotAddress: "新北市五股區五權五路 31 號（德麥五股倉）",
    depotCoords: { lat: 25.0672, lng: 121.4526 },
    defaultWeightStandard: "eu_road",
    defaultCarbonStandard: "defra_2024",
    dataSources: [
      {
        category: "國際碳排標準與轉運係數（核心）",
        detail: "ISO 14083:2023 WTW 方法學；UK DESNZ / DEFRA (2024) All HGVs WTW 0.12715 kgCO2e/tkm（TTW 0.10356 + WTT 0.02359）；GLEC Framework v3.0 0.101 kgCO2e/tkm；委外零擔經集貨→轉運站→幹線→配站多段轉運依 GLEC v3.0 採 ×1.60 網路係數",
        usage: "物理實重逐段卸貨碳排核算、三方案減碳比對、單位產品配送碳足跡（kgCO2e/件）與 ISO 14083 訂單憑證"
      },
      {
        category: "個案企業 2025 財報與永續基準",
        detail: "德麥食品 (1264) 114 年度（2025）合併財報：全年營收約 67.80 億、營業毛利率 32.21%、推銷費用約 5.69 億（佔營收 8.40%）；2025 永續報告書揭露年交易客戶 17,572 家、月均約 10,000 家、自有車隊約 50 台",
        usage: "對應個案真實配送情境，並作為附加毛利回寫參考（原毛利 ＝ 台灣批發價 × 數量 × 32.21%）"
      },
      {
        category: "品項規格與批發基準",
        detail: "國產高筋麵粉 25kg/袋 (~$650)、日本進口蛋糕粉 25kg/袋 (~$1,850)、法國愛樂薇奶油 10kg/箱 (~$3,400)、8吋透明蓋蛋糕盒 100入/箱 (~$1,800, 0.22 m³)、6吋瓦楞蛋糕紙盒 100入/箱 (~$1,250, 0.25 m³)",
        usage: "以單位重×數量自動計算活動數據（免司機補登），並支援細算各產品單件配送碳足跡"
      },
      {
        category: "道路距離與互動地圖",
        detail: "預設 7×7 站點採 Google Maps 道路實測；手動輸入或搜尋新地點時，自動呼叫 OSRM 真實道路導航 API（離線自動降級為 Haversine × 1.30 估算）",
        usage: "即時連動逐段里程、回程里程、全車碳排與附加運費"
      },
      {
        category: "附加參考：自送與外包費率",
        detail: "中油超級柴油牌價 ~29.9 元/L ÷ 3.5T 實測油耗 7.5 km/L（油資 4 元 + 保養折舊 8 元 = 12 元/km，出車固定 1,800 元）；Lalamove 3.49T 公開費率與多點包車 3,600 元；嘉里大榮／新竹物流 1 才 = 10 kg 計費重邏輯",
        usage: "附加運費比價與毛利侵蝕提醒（企業導入可覆寫自家合約價）"
      }
    ],
    weightStandards: {
      eu_road: { key: "eu_road", label: "歐陸公路標準 (÷3000)", factor: 333, divisor: 3000 },
      intl_road: { key: "intl_road", label: "國際公路／快遞標準 (÷5000)", factor: 200, divisor: 5000 },
      iata_air: { key: "iata_air", label: "IATA 國際空運標準 (÷6000)", factor: 167, divisor: 6000 }
    },
    carbonStandards: {
      defra_2024: {
        key: "defra_2024",
        label: "UK DESNZ / DEFRA (2024) All HGVs Average WTW",
        ef: 0.12715,
        ttw: 0.10356,
        wtt: 0.02359,
        unit: "kgCO2e/tkm",
        source: "UK DESNZ & DEFRA (2024)"
      },
      glec_v3: {
        key: "glec_v3",
        label: "GLEC Framework v3.0 國際公路混合基準 WTW",
        ef: 0.101,
        unit: "kgCO2e/tkm",
        source: "Smart Freight Centre (2023)"
      }
    },
    defaultPricing: {
      self: {
        dispatchFixedFee: 1800,
        perKmRate: 12
      },
      outsource_ltl: {
        baseFee: 150,
        baseKg: 20,
        perKg: 2.5,
        perKgKm: 0.03
      },
      outsource_charter: {
        baseFee: 2000,
        perKm: 35,
        quoteOverride: 3600
      }
    },
    stopCoords: {
      "五股倉": { lat: 25.0672, lng: 121.4526 },
      "板橋車站": { lat: 25.0143, lng: 121.4638 },
      "台北車站": { lat: 25.0478, lng: 121.5170 },
      "台北101": { lat: 25.0339, lng: 121.5645 },
      "南港車站": { lat: 25.0531, lng: 121.6070 },
      "汐止車站": { lat: 25.0681, lng: 121.6615 },
      "基隆車站": { lat: 25.1317, lng: 121.7393 }
    },
    presetLandmarks: [
      { name: "五股倉", lat: 25.0672, lng: 121.4526 },
      { name: "板橋車站", lat: 25.0143, lng: 121.4638 },
      { name: "台北車站", lat: 25.0478, lng: 121.5170 },
      { name: "台北101", lat: 25.0339, lng: 121.5645 },
      { name: "南港車站", lat: 25.0531, lng: 121.6070 },
      { name: "汐止車站", lat: 25.0681, lng: 121.6615 },
      { name: "基隆車站", lat: 25.1317, lng: 121.7393 },
      { name: "新莊副都心", lat: 25.0598, lng: 121.4461 },
      { name: "林口三井", lat: 25.0709, lng: 121.3647 },
      { name: "淡水老街", lat: 25.1695, lng: 121.4426 },
      { name: "內湖科技園區", lat: 25.0797, lng: 121.5750 },
      { name: "桃園車站", lat: 24.9892, lng: 121.3135 }
    ],
    distanceMatrix: {
      "五股倉": {
        "五股倉": 0, "板橋車站": 6.9, "台北車站": 7.3, "台北101": 21.2,
        "南港車站": 24.2, "汐止車站": 26.6, "基隆車站": 37.2
      },
      "板橋車站": {
        "五股倉": 6.9, "板橋車站": 0, "台北車站": 7.2, "台北101": 14.3,
        "南港車站": 19.8, "汐止車站": 26.2, "基隆車站": 39.6
      },
      "台北車站": {
        "五股倉": 7.3, "板橋車站": 7.2, "台北車站": 0, "台北101": 7.1,
        "南港車站": 12.6, "汐止車站": 19.0, "基隆車站": 32.4
      },
      "台北101": {
        "五股倉": 21.2, "板橋車站": 14.3, "台北車站": 7.1, "台北101": 0,
        "南港車站": 5.5, "汐止車站": 11.9, "基隆車站": 25.3
      },
      "南港車站": {
        "五股倉": 24.2, "板橋車站": 19.8, "台北車站": 12.6, "台北101": 5.5,
        "南港車站": 0, "汐止車站": 6.4, "基隆車站": 19.8
      },
      "汐止車站": {
        "五股倉": 26.6, "板橋車站": 26.2, "台北車站": 19.0, "台北101": 11.9,
        "南港車站": 6.4, "汐止車站": 0, "基隆車站": 13.4
      },
      "基隆車站": {
        "五股倉": 38.0, "板橋車站": 39.6, "台北車站": 32.4, "台北101": 25.3,
        "南港車站": 19.8, "汐止車站": 13.4, "基隆車站": 0
      }
    },
    skuCatalog: [
      {
        id: "sku-flour-tw",
        name: "國產高筋麵粉 (25kg/袋)",
        unitLabel: "袋",
        unitWeightKg: 25,
        lengthCm: 50,
        widthCm: 40,
        heightCm: 20,
        unitVolCbm: 0.04,
        unitPrice: 650,
        builtin: true
      },
      {
        id: "sku-cake-jp",
        name: "日本進口蛋糕粉 (25kg/袋)",
        unitLabel: "袋",
        unitWeightKg: 25,
        lengthCm: 50,
        widthCm: 40,
        heightCm: 20,
        unitVolCbm: 0.04,
        unitPrice: 1850,
        builtin: true
      },
      {
        id: "sku-butter-fr",
        name: "法國愛樂薇奶油 (10kg/箱)",
        unitLabel: "箱",
        unitWeightKg: 10,
        lengthCm: 40,
        widthCm: 25,
        heightCm: 20,
        unitVolCbm: 0.02,
        unitPrice: 3400,
        builtin: true
      },
      {
        id: "sku-box-8",
        name: "8吋透明蓋蛋糕盒 (100入/箱)",
        unitLabel: "箱",
        unitWeightKg: 8,
        lengthCm: 61,
        widthCm: 60,
        heightCm: 60,
        unitVolCbm: 0.22,
        unitPrice: 1800,
        builtin: true
      },
      {
        id: "sku-box-6",
        name: "6吋瓦楞蛋糕紙盒 (100入/箱)",
        unitLabel: "箱",
        unitWeightKg: 11,
        lengthCm: 65,
        widthCm: 64,
        heightCm: 60,
        unitVolCbm: 0.25,
        unitPrice: 1250,
        builtin: true
      }
    ],
    orders: [
      {
        id: "B", skuId: "sku-flour-tw", stop: "板橋車站", district: "新北市板橋區", seq: 1, selected: true,
        lat: 25.0143, lng: 121.4638,
        item: "國產高筋麵粉 (25kg/袋)", qty: 12, unitLabel: "袋", unitPrice: 650, salesAmount: 7800,
        unitWeightKg: 25, unitVolCbm: 0.04, lengthCm: 50, widthCm: 40, heightCm: 20,
        w_kg: 300, vol: 0.48, direct_km: 6.9, gross: 2512, grossOverride: false
      },
      {
        id: "A", skuId: "sku-flour-tw", stop: "台北車站", district: "臺北市中正區", seq: 2, selected: true,
        lat: 25.0478, lng: 121.5170,
        item: "國產高筋麵粉 (25kg/袋)", qty: 16, unitLabel: "袋", unitPrice: 650, salesAmount: 10400,
        unitWeightKg: 25, unitVolCbm: 0.04, lengthCm: 50, widthCm: 40, heightCm: 20,
        w_kg: 400, vol: 0.64, direct_km: 7.3, gross: 3350, grossOverride: false
      },
      {
        id: "C", skuId: "sku-cake-jp", stop: "台北101", district: "臺北市信義區", seq: 3, selected: true,
        lat: 25.0339, lng: 121.5645,
        item: "日本進口蛋糕粉 (25kg/袋)", qty: 5, unitLabel: "袋", unitPrice: 1850, salesAmount: 9250,
        unitWeightKg: 25, unitVolCbm: 0.04, lengthCm: 50, widthCm: 40, heightCm: 20,
        w_kg: 125, vol: 0.20, direct_km: 21.2, gross: 2979, grossOverride: false
      },
      {
        id: "D", skuId: "sku-butter-fr", stop: "南港車站", district: "臺北市南港區", seq: 4, selected: true,
        lat: 25.0531, lng: 121.6070,
        item: "法國愛樂薇奶油 (10kg/箱)", qty: 3, unitLabel: "箱", unitPrice: 3400, salesAmount: 10200,
        unitWeightKg: 10, unitVolCbm: 0.02, lengthCm: 40, widthCm: 25, heightCm: 20,
        w_kg: 30, vol: 0.06, direct_km: 24.2, gross: 3285, grossOverride: false
      },
      {
        id: "E", skuId: "sku-box-8", stop: "汐止車站", district: "新北市汐止區", seq: 5, selected: true,
        lat: 25.0681, lng: 121.6615,
        item: "8吋透明蓋蛋糕盒 (100入/箱)", qty: 2, unitLabel: "箱", unitPrice: 1800, salesAmount: 3600,
        unitWeightKg: 8, unitVolCbm: 0.22, lengthCm: 61, widthCm: 60, heightCm: 60,
        w_kg: 16, vol: 0.44, direct_km: 26.6, gross: 1160, grossOverride: false
      },
      {
        id: "F", skuId: "sku-box-6", stop: "基隆車站", district: "基隆市仁愛區", seq: 6, selected: true,
        lat: 25.1317, lng: 121.7393,
        item: "6吋瓦楞蛋糕紙盒 (100入/箱)", qty: 1, unitLabel: "箱", unitPrice: 1250, salesAmount: 1250,
        unitWeightKg: 11, unitVolCbm: 0.25, lengthCm: 65, widthCm: 64, heightCm: 60,
        w_kg: 11, vol: 0.25, direct_km: 37.2, gross: 403, grossOverride: false
      }
    ],
    sampleCsv: [
      "訂單,目的地,配送順序,重量(kg),材積(CBM),直送距離(km),原毛利(元)",
      "B,板橋車站,1,300,0.48,6.9,2512",
      "A,台北車站,2,400,0.64,7.3,3350",
      "C,台北101,3,125,0.20,21.2,2979",
      "D,南港車站,4,30,0.06,24.2,3285",
      "E,汐止車站,5,16,0.44,26.6,1160",
      "F,基隆車站,6,11,0.25,37.2,403"
    ].join("\n"),
    invalidCsv: "訂單,目的地,重量(kg)\nA,台北車站,-500\nB,板橋車站,0"
  };

  if (typeof module === "object" && module.exports) {
    module.exports = data;
  } else {
    global.GREEN_ERP_DATA = data;
  }
})(typeof window !== "undefined" ? window : globalThis);
