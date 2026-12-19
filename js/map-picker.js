/* ==========================================================================
   Green ERP — Address-Driven Map & Real Road Route Viewer (Zero API Key)
   - Primary Tile Layer: Taiwan NLSC EMAP (內政部國土測繪中心臺灣通用電子地圖，免 API Key / 中文街道)
   - Fallback Tile Layer: Esri World Street Map (免 API Key / 支援 file://)
   - Routing: OSRM public driving API (real road polylines & leg distances) + Haversine x 1.30 fallback
   - Address Geocoding: OpenStreetMap Nominatim (Taiwan scoped, zh-TW)
   - Direct Google Maps Multi-Stop Launch URL (free, zero API key)
   - Strictly NO click-on-map move and NO draggable pins (address search driven)
   ========================================================================== */
(function (global) {
  "use strict";

  var ROAD_CIRCUITY = 1.30;

  function toRad(deg) {
    return (deg * Math.PI) / 180;
  }

  function haversineKm(a, b) {
    if (!a || !b || !isFinite(a.lat) || !isFinite(a.lng) || !isFinite(b.lat) || !isFinite(b.lng)) {
      return 5.0;
    }
    var R = 6371;
    var dLat = toRad(b.lat - a.lat);
    var dLng = toRad(b.lng - a.lng);
    var s1 = Math.sin(dLat / 2);
    var s2 = Math.sin(dLng / 2);
    var h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function estimateRoadKm(a, b) {
    var d = haversineKm(a, b) * ROAD_CIRCUITY;
    return Math.max(0.5, Math.round(d * 10) / 10);
  }

  function fetchWithTimeout(url, ms) {
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, ms || 4000) : null;
    var opts = controller ? { signal: controller.signal } : {};
    return fetch(url, opts).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  function fetchOsrmRoute(points) {
    if (!points || points.length < 2 || typeof fetch !== "function") {
      return Promise.resolve(null);
    }
    var coords = points.map(function (p) {
      return Number(p.lng).toFixed(5) + "," + Number(p.lat).toFixed(5);
    }).join(";");
    var url = "https://router.project-osrm.org/route/v1/driving/" + coords + "?overview=full&geometries=geojson";
    return fetchWithTimeout(url, 4000)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (json) {
        if (!json || json.code !== "Ok" || !json.routes || !json.routes[0]) return null;
        var route = json.routes[0];
        var legKms = (route.legs || []).map(function (leg) {
          return Math.max(0.2, Math.round((leg.distance / 1000) * 10) / 10);
        });
        var geom = (route.geometry && route.geometry.coordinates)
          ? route.geometry.coordinates.map(function (c) { return [c[1], c[0]]; })
          : [];
        return { legKms: legKms, geometry: geom };
      })
      .catch(function () { return null; });
  }

  function fetchOsrmDirectKm(fromPt, toPt) {
    return fetchOsrmRoute([fromPt, toPt]).then(function (res) {
      if (res && res.legKms && res.legKms.length === 1) return res.legKms[0];
      return null;
    });
  }

  /**
   * Geocode any Taiwanese address or landmark via Nominatim (with built-in hub fallback)
   */
  function searchPlace(query, knownStops) {
    var q = String(query || "").trim();
    if (!q) return Promise.resolve(null);

    if (knownStops && knownStops[q]) {
      return Promise.resolve({ name: q, lat: knownStops[q].lat, lng: knownStops[q].lng, source: "builtin" });
    }

    if (typeof fetch !== "function") return Promise.resolve(null);
    var url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=tw&accept-language=zh-TW&q=" + encodeURIComponent(q);
    return fetchWithTimeout(url, 4200)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (arr) {
        if (!Array.isArray(arr) || !arr[0]) return null;
        var first = arr[0];
        return {
          name: q.length <= 16 ? q : q.slice(0, 16),
          displayName: first.display_name || q,
          lat: parseFloat(first.lat),
          lng: parseFloat(first.lon),
          source: "nominatim"
        };
      })
      .catch(function () { return null; });
  }

  /**
   * Build official free Google Maps multi-stop driving URL (no API key needed)
   */
  function buildGoogleMapsUrl(depot, orderedSelected) {
    if (!depot || !orderedSelected || orderedSelected.length === 0) {
      return "https://www.google.com/maps";
    }
    var origin = depot.lat.toFixed(5) + "," + depot.lng.toFixed(5);
    var last = orderedSelected[orderedSelected.length - 1];
    var destination = last.lat.toFixed(5) + "," + last.lng.toFixed(5);
    var mid = orderedSelected.slice(0, -1).map(function (o) {
      return o.lat.toFixed(5) + "," + o.lng.toFixed(5);
    });
    var url = "https://www.google.com/maps/dir/?api=1&origin=" + encodeURIComponent(origin) +
      "&destination=" + encodeURIComponent(destination) +
      "&travelmode=driving";
    if (mid.length > 0) {
      url += "&waypoints=" + encodeURIComponent(mid.join("|"));
    }
    return url;
  }

  // Persistent Leaflet instance (read-only route viewer; updates via address search)
  var leafletMap = null;
  var leafletContainer = null;
  var layerGroup = null;
  var activeOpts = null;

  function destroy() {
    if (leafletMap) {
      leafletMap.remove();
      leafletMap = null;
      leafletContainer = null;
      layerGroup = null;
    }
  }

  function makePinIcon(label, kind, isActiveTarget) {
    var cls = "map-pin map-pin-" + kind + (isActiveTarget ? " is-target" : "");
    return global.L.divIcon({
      className: "map-pin-wrapper",
      html: '<div class="' + cls + '"><span>' + label + "</span></div>",
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });
  }

  function renderOfflineSvg(containerEl, opts) {
    var pts = [opts.depot].concat(opts.orders.map(function (o) {
      return { id: o.id, name: o.stop, lat: o.lat, lng: o.lng, seq: o.seq, selected: o.selected, isLoss: o.isLoss };
    }));
    var minLat = 24.96, maxLat = 25.18, minLng = 121.30, maxLng = 121.78;
    pts.forEach(function (p) {
      if (isFinite(p.lat) && isFinite(p.lng)) {
        minLat = Math.min(minLat, p.lat - 0.03);
        maxLat = Math.max(maxLat, p.lat + 0.03);
        minLng = Math.min(minLng, p.lng - 0.04);
        maxLng = Math.max(maxLng, p.lng + 0.04);
      }
    });

    var W = 900, H = 340, pad = 38;
    function projX(lng) { return pad + ((lng - minLng) / (maxLng - minLng)) * (W - 2 * pad); }
    function projY(lat) { return H - pad - ((lat - minLat) / (maxLat - minLat)) * (H - 2 * pad); }

    var selected = opts.orders.filter(function (o) { return o.selected !== false; });
    var tourPts = [opts.depot].concat(selected);
    var poly = tourPts.map(function (p) { return projX(p.lng).toFixed(1) + "," + projY(p.lat).toFixed(1); }).join(" ");
    var last = tourPts[tourPts.length - 1];
    var retLine = tourPts.length > 1
      ? '<line x1="' + projX(last.lng).toFixed(1) + '" y1="' + projY(last.lat).toFixed(1) + '" x2="' + projX(opts.depot.lng).toFixed(1) + '" y2="' + projY(opts.depot.lat).toFixed(1) + '" stroke="var(--series-5)" stroke-width="2" stroke-dasharray="6,5"/>'
      : "";

    var grid = "";
    for (var i = 0; i <= 4; i++) {
      var gx = pad + ((W - 2 * pad) * i) / 4;
      var gy = pad + ((H - 2 * pad) * i) / 4;
      grid += '<line x1="' + gx + '" y1="' + pad + '" x2="' + gx + '" y2="' + (H - pad) + '" stroke="var(--border)" stroke-width="1"/>';
      grid += '<line x1="' + pad + '" y1="' + gy + '" x2="' + (W - pad) + '" y2="' + gy + '" stroke="var(--border)" stroke-width="1"/>';
    }

    var markers = "";
    var dx = projX(opts.depot.lng), dy = projY(opts.depot.lat);
    markers += '<g><circle cx="' + dx.toFixed(1) + '" cy="' + dy.toFixed(1) + '" r="13" fill="var(--espresso)" stroke="var(--bg-card)" stroke-width="3"/>' +
      '<text x="' + dx.toFixed(1) + '" y="' + (dy + 4).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-on-dark)">倉</text>' +
      '<text x="' + dx.toFixed(1) + '" y="' + (dy - 19).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink-primary)">' + opts.depot.name + "</text></g>";

    opts.orders.forEach(function (o, idx) {
      var ox = projX(o.lng), oy = projY(o.lat);
      var fill = o.selected === false ? "var(--oat)" : (o.isLoss ? "var(--crimson)" : "var(--forest)");
      markers += '<g><circle cx="' + ox.toFixed(1) + '" cy="' + oy.toFixed(1) + '" r="12" fill="' + fill + '" stroke="var(--bg-card)" stroke-width="3"/>' +
        '<text x="' + ox.toFixed(1) + '" y="' + (oy + 4).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-on-dark)">' + (idx + 1) + "</text>" +
        '<text x="' + ox.toFixed(1) + '" y="' + (oy - 17).toFixed(1) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink-primary)">' + o.id + " " + o.stop + "</text></g>";
    });

    containerEl.innerHTML = '<svg class="offline-map-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="配送路線位置預覽圖">' +
      '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="var(--bg-inset)"/>' +
      grid +
      '<polyline points="' + poly + '" fill="none" stroke="var(--forest)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      retLine + markers +
      '<text x="14" y="20" font-size="11.5" font-weight="600" fill="var(--ink-muted)">離線路線預覽（連網開啟即自動顯示臺灣中文街道地圖與 OSRM 實際路徑）</text>' +
      "</svg>";
  }

  function mount(containerEl, opts) {
    if (!containerEl) return;
    activeOpts = opts;

    if (!global.L) {
      renderOfflineSvg(containerEl, opts);
      return;
    }

    if (leafletMap && leafletContainer !== containerEl) {
      destroy();
    }

    if (!leafletMap) {
      leafletContainer = containerEl;
      leafletMap = global.L.map(containerEl, {
        zoomControl: true,
        scrollWheelZoom: true
      }).setView([opts.depot.lat, opts.depot.lng], 11);

      // Primary: Taiwan NLSC Free Chinese Electronic Map (ZERO API Key, works on file://)
      var nlscLayer = global.L.tileLayer(
        "https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}",
        {
          attribution: "&copy; 內政部國土測繪中心 NLSC 臺灣通用電子地圖",
          maxZoom: 19
        }
      );

      // Fallback: Esri World Street Map (also zero API key, works on file://)
      var fallbackAdded = false;
      var tileErrors = 0;
      nlscLayer.on("tileerror", function () {
        tileErrors++;
        if (tileErrors >= 4 && !fallbackAdded && leafletMap) {
          fallbackAdded = true;
          global.L.tileLayer(
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
            {
              attribution: "&copy; Esri World Street Map",
              maxZoom: 18
            }
          ).addTo(leafletMap);
        }
      });

      nlscLayer.addTo(leafletMap);
      layerGroup = global.L.layerGroup().addTo(leafletMap);
    }

    layerGroup.clearLayers();

    var selected = opts.orders.filter(function (o) { return o.selected !== false; });
    var allBounds = [[opts.depot.lat, opts.depot.lng]];

    var cs = global.getComputedStyle(document.documentElement);
    var forestCol = (cs.getPropertyValue("--forest") || "").trim() || "green";
    var earthCol = (cs.getPropertyValue("--series-5") || "").trim() || "gray";

    if (opts.routeGeometry && opts.routeGeometry.length > 1) {
      global.L.polyline(opts.routeGeometry, {
        color: forestCol,
        weight: 4,
        opacity: 0.88
      }).addTo(layerGroup);
    } else if (selected.length > 0) {
      var segs = [[opts.depot.lat, opts.depot.lng]].concat(selected.map(function (o) { return [o.lat, o.lng]; }));
      global.L.polyline(segs, {
        color: forestCol,
        weight: 3.5,
        opacity: 0.82
      }).addTo(layerGroup);
    }

    if (selected.length > 0) {
      var lastOrder = selected[selected.length - 1];
      global.L.polyline([[lastOrder.lat, lastOrder.lng], [opts.depot.lat, opts.depot.lng]], {
        color: earthCol,
        weight: 2.5,
        opacity: 0.72,
        dashArray: "7 6"
      }).addTo(layerGroup);
    }

    // Non-draggable Depot Marker (read-only view, click selects for address search)
    var depotMarker = global.L.marker([opts.depot.lat, opts.depot.lng], {
      draggable: false,
      icon: makePinIcon("倉", "depot", opts.activeTarget === "depot"),
      zIndexOffset: 500
    }).addTo(layerGroup);
    depotMarker.bindTooltip("起點：" + opts.depot.name, { direction: "top", offset: [0, -14] });
    depotMarker.on("click", function () {
      if (activeOpts && activeOpts.onSelectTarget) activeOpts.onSelectTarget("depot");
    });

    // Non-draggable Order Markers
    opts.orders.forEach(function (o, idx) {
      if (!isFinite(o.lat) || !isFinite(o.lng)) return;
      allBounds.push([o.lat, o.lng]);
      var kind = o.selected === false ? "muted" : (o.isLoss ? "loss" : "order");
      var m = global.L.marker([o.lat, o.lng], {
        draggable: false,
        icon: makePinIcon(String(idx + 1), kind, opts.activeTarget === o.id),
        zIndexOffset: opts.activeTarget === o.id ? 600 : 200
      }).addTo(layerGroup);
      m.bindTooltip(
        "順序 " + (idx + 1) + " · 訂單 " + o.id + " " + o.stop + "（" + o.direct_km.toFixed(1) + " km）",
        { direction: "top", offset: [0, -14] }
      );
      m.on("click", function () {
        if (activeOpts && activeOpts.onSelectTarget) activeOpts.onSelectTarget(o.id);
      });
    });

    if (opts.fitBounds && allBounds.length > 1) {
      leafletMap.fitBounds(allBounds, { padding: [36, 36], maxZoom: 14 });
    }
    setTimeout(function () {
      if (leafletMap) leafletMap.invalidateSize();
    }, 60);
  }

  global.GreenErpMap = {
    estimateRoadKm: estimateRoadKm,
    fetchOsrmRoute: fetchOsrmRoute,
    fetchOsrmDirectKm: fetchOsrmDirectKm,
    searchPlace: searchPlace,
    buildGoogleMapsUrl: buildGoogleMapsUrl,
    mount: mount,
    destroy: destroy
  };
})(window);
