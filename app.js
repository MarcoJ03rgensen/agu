// Bornholm 5th-Century Coastal Mobility — MapLibre GL JS Companion App
const FLOW_COORDS = [
  [14.50, 55.38], // top-left
  [15.30, 55.38], // top-right
  [15.30, 54.85], // bottom-right
  [14.50, 54.85], // bottom-left
];
const FIT_BOUNDS = [[14.60, 54.93], [15.22, 55.33]];
const SHIPS = new Set(["Slusegård", "Lillevang", "Melsted"]);
const SLUSE = { site: "Slusegård", lat: 54.9999442, lon: 14.99841934 };
const RADII = [500, 1000, 2000];
const SEASONS = [
  ["Winter (DJF)", "Win"],
  ["Spring (MAM)", "Spr"],
  ["Summer (JJA)", "Sum"],
  ["Autumn (SON)", "Aut"],
];

const opacityEl = document.getElementById("opacity-slider");
const rowsEl = document.getElementById("rows");
const radiusButtons = [...document.querySelectorAll("#radius button")];
const basemapButtons = [...document.querySelectorAll("#basemap-group button")];
const filterButtons = [...document.querySelectorAll("#site-filter button")];

const kpiAbove = document.getElementById("kpi-above");
const kpiShips = document.getElementById("kpi-ships");
const radiusTag = document.getElementById("radius-tag");

const spotName = document.getElementById("spot-name");
const spotBadges = document.getElementById("spot-badges");
const spotRadii = document.getElementById("spot-radii");
const spotSeasonScale = document.getElementById("spot-season-scale");
const seasonBars = document.getElementById("season-bars");

let radiusM = 500;
let focusSite = "Slusegård";
let filterMode = "all";
let sites = [];
let mapReady = false;
let dataReady = false;
let siteMarkers = [];
let shipMarkers = [];

const emptyFC = { type: "FeatureCollection", features: [] };

let map = null;
let hoverPopup = null;

try {
  map = new maplibregl.Map({
    container: "map",
    style: {
      version: 8,
      sources: {
        sat: {
          type: "raster",
          tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256,
          attribution: "© Esri World Imagery",
        },
        topo: {
          type: "raster",
          tiles: ["https://a.tile.opentopomap.org/{z}/{x}/{y}.png"],
          tileSize: 256,
          attribution: "© OpenStreetMap · © OpenTopoMap",
        },
        osm: {
          type: "raster",
          tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
          tileSize: 256,
          attribution: "© OpenStreetMap",
        },
        flow: {
          type: "image",
          url: "./assets/annual_flow.png",
          coordinates: FLOW_COORDS,
        },
        ring: { type: "geojson", data: emptyFC },
      },
      layers: [
        { id: "bm-sat", type: "raster", source: "sat", layout: { visibility: "visible" } },
        { id: "bm-topo", type: "raster", source: "topo", layout: { visibility: "none" } },
        { id: "bm-osm", type: "raster", source: "osm", layout: { visibility: "none" } },
        {
          id: "flow-layer",
          type: "raster",
          source: "flow",
          paint: {
            "raster-opacity": Number(opacityEl.value) / 100,
            "raster-fade-duration": 0,
          },
        },
        {
          id: "ring-fill",
          type: "fill",
          source: "ring",
          paint: { "fill-color": "#f0b33c", "fill-opacity": 0.20 },
        },
        {
          id: "ring-line",
          type: "line",
          source: "ring",
          paint: {
            "line-color": "#f0b33c",
            "line-width": 2.4,
            "line-dasharray": [3, 2],
          },
        },
      ],
    },
    bounds: FIT_BOUNDS,
    fitBoundsOptions: { padding: 24 },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: false,
  });

  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

  hoverPopup = new maplibregl.Popup({
    closeButton: false,
    closeOnClick: false,
    offset: 12,
  });

  map.on("style.load", initMapLayers);
  map.on("load", initMapLayers);
  map.once("render", initMapLayers);
  map.on("error", (e) => console.warn("MapLibre error:", e?.error || e));
} catch (err) {
  console.error("MapLibre init failed:", err);
  document.getElementById("map").innerHTML =
    '<div style="padding:24px;color:#b9d9e6;font-size:13px;">Interactive WebGL map could not initialize on this device. All cemetery data remains available below.</div>';
}

function radiusLabel(m = radiusM) {
  return m < 1000 ? `${m} m` : `${m / 1000} km`;
}

function fmtDelta(v) {
  if (Math.abs(v) < 0.005) return "0.00";
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
}

function siteCell(entry, r = radiusM) {
  return entry.variants.exclude_modern_harbors.by_imcv_m[String(r)]["1000"];
}

function siteStats(entry, r = radiusM) {
  return siteCell(entry, r).months_omnidirectional;
}

function circleGeoJSON(lon, lat, radiusMeters, steps = 64) {
  const coords = [];
  const dLat = radiusMeters / 111320;
  const dLon = radiusMeters / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    coords.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [coords] }, properties: {} }],
  };
}

function renderSpotlight(entry) {
  if (!entry) return;
  const m = siteStats(entry);
  const up = m.mean_difference >= 0;
  const isShip = SHIPS.has(entry.site);

  spotName.innerHTML = `${entry.site}${isShip ? ' <span class="star">★</span>' : ""}`;
  spotBadges.innerHTML =
    `${isShip ? '<span class="badge ship">★ Ship representation</span>' : ""}` +
    `<span class="badge ${up ? "up" : "down"}">${up ? "Above baseline" : "Below baseline"}</span>`;

  spotRadii.innerHTML = RADII.map((r) => {
    const rm = siteStats(entry, r);
    const cls = rm.mean_difference >= 0 ? "up" : "down";
    const active = r === radiusM ? "active" : "";
    return `
      <div class="radius-chip ${active}" data-r="${r}" title="Switch buffer radius to ${radiusLabel(r)}">
        <div class="rc-label">${radiusLabel(r)}</div>
        <div class="rc-val ${cls}">${fmtDelta(rm.mean_difference)}</div>
      </div>`;
  }).join("");

  spotRadii.querySelectorAll(".radius-chip").forEach((el) => {
    el.onclick = () => setRadius(Number(el.dataset.r));
  });

  spotSeasonScale.textContent = `${radiusLabel()} vs ≤1 km`;
  const seas = siteCell(entry).seasonal_omnidirectional || {};
  const maxAbs = Math.max(0.5, ...SEASONS.map(([k]) => Math.abs(seas[k]?.mean_difference || 0)));

  seasonBars.innerHTML = SEASONS.map(([key, short]) => {
    const d = seas[key]?.mean_difference ?? 0;
    const cls = d >= 0 ? "up" : "down";
    const pct = Math.min(100, Math.round((Math.abs(d) / maxAbs) * 100));
    return `
      <div class="season-item">
        <div class="season-lbl">${short}</div>
        <div class="season-val ${cls}">${fmtDelta(d)}</div>
        <div class="season-track"><div class="season-fill ${cls}" style="width:${pct}%"></div></div>
      </div>`;
  }).join("");
}

function syncShipPills() {
  shipMarkers.forEach((m) => m.remove());
  shipMarkers = [];
  if (!mapReady) return;
  sites.filter((s) => SHIPS.has(s.site)).forEach((entry) => {
    const el = document.createElement("div");
    el.className = "ship-pill";
    el.textContent = `${entry.site} ★`;
    const offset =
      entry.site === "Slusegård" ? [0, 22] :
      entry.site === "Lillevang" ? [48, -12] : [46, 12];
    const mk = new maplibregl.Marker({ element: el, offset })
      .setLngLat([entry.lon, entry.lat])
      .addTo(map);
    shipMarkers.push(mk);
  });
}

function draw() {
  if (!dataReady) return;
  rowsEl.innerHTML = "";

  const ranked = [...sites].sort(
    (a, b) => siteStats(b).mean_difference - siteStats(a).mean_difference
  );

  const aboveAll = ranked.filter((s) => siteStats(s).mean_difference >= 0);
  const shipsAbove = aboveAll.filter((s) => SHIPS.has(s.site)).length;
  const tmcv = ranked.length ? siteStats(ranked[0]).mean_tmcv : 0;

  kpiAbove.textContent = `${aboveAll.length} / ${ranked.length}`;
  kpiShips.textContent = `${shipsAbove} / ${SHIPS.size}`;
  radiusTag.textContent = radiusM === 500 ? "500 m primary" : `${radiusLabel()} check`;

  const maxAbsDelta = Math.max(1.0, ...ranked.map((s) => Math.abs(siteStats(s).mean_difference)));

  // Update MapLibre markers + active buffer ring
  if (mapReady) {
    siteMarkers.forEach((mk) => mk.remove());
    siteMarkers = [];
    // Draw inactive sites first, active site last so it stays on top
    const ordered = [...ranked].sort((a, b) => (a.site === focusSite ? 1 : b.site === focusSite ? -1 : 0));
    ordered.forEach((entry) => {
      const m = siteStats(entry);
      const up = m.mean_difference >= 0;
      const isShip = SHIPS.has(entry.site);
      const active = focusSite === entry.site;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `site-marker ${up ? "up" : "down"}${isShip ? " ship" : ""}${active ? " active" : ""}`;
      btn.setAttribute("aria-label", `${entry.site}, delta ${fmtDelta(m.mean_difference)}`);
      btn.innerHTML = '<span class="site-dot"></span>';

      btn.addEventListener("mouseenter", () => {
        hoverPopup
          .setLngLat([entry.lon, entry.lat])
          .setHTML(`${entry.site}${isShip ? " ★" : ""} · Δ ${fmtDelta(m.mean_difference)} (IMCV ${m.mean_imcv.toFixed(2)})`)
          .addTo(map);
      });
      btn.addEventListener("mouseleave", () => hoverPopup.remove());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        focusSite = entry.site;
        draw();
      });

      const mk = new maplibregl.Marker({ element: btn })
        .setLngLat([entry.lon, entry.lat])
        .addTo(map);
      siteMarkers.push(mk);
    });

    const activeEntry = sites.find((s) => s.site === focusSite);
    const ringSrc = map.getSource("ring");
    if (ringSrc) {
      ringSrc.setData(
        activeEntry ? circleGeoJSON(activeEntry.lon, activeEntry.lat, radiusM) : emptyFC
      );
    }
  }

  // Render filtered table
  const visible = ranked.filter((entry) => {
    if (filterMode === "above") return siteStats(entry).mean_difference >= 0;
    if (filterMode === "ships") return SHIPS.has(entry.site);
    return true;
  });

  let insertedDivider = false;
  visible.forEach((entry, idx) => {
    const m = siteStats(entry);
    const d = m.mean_difference;
    const up = d >= 0;
    const isShip = SHIPS.has(entry.site);
    const active = focusSite === entry.site;

    if (filterMode === "all" && !up && !insertedDivider && idx > 0) {
      insertedDivider = true;
      const sep = document.createElement("tr");
      sep.className = "baseline-row";
      sep.innerHTML = `<td colspan="4">Coastal baseline · TMCV = ${tmcv.toFixed(2)} (Δ = 0)</td>`;
      rowsEl.appendChild(sep);
    }

    const widthPct = Math.max(4, Math.min(50, (Math.abs(d) / maxAbsDelta) * 50));
    const tr = document.createElement("tr");
    tr.className = `site-row${isShip ? " ship-row" : ""}${active ? " active" : ""}`;
    tr.innerHTML = `
      <td>${entry.site}${isShip ? '<span class="star">★</span>' : ""}</td>
      <td class="num">${m.mean_imcv.toFixed(2)}</td>
      <td class="num ${up ? "up" : "down"}">${fmtDelta(d)}</td>
      <td>
        <div class="div-bar" title="Δ = ${fmtDelta(d)}">
          <div class="div-fill ${up ? "up" : "down"}" style="width:${widthPct.toFixed(1)}%"></div>
        </div>
      </td>`;
    tr.onclick = () => {
      focusSite = entry.site;
      draw();
      if (mapReady) {
        map.easeTo({ center: [entry.lon, entry.lat], duration: 450 });
      }
    };
    rowsEl.appendChild(tr);
  });

  const activeEntry = sites.find((s) => s.site === focusSite) || ranked[0];
  renderSpotlight(activeEntry);
}

function setRadius(r) {
  radiusM = r;
  radiusButtons.forEach((b) => b.classList.toggle("on", Number(b.dataset.m) === r));
  draw();
}

radiusButtons.forEach((btn) => {
  btn.onclick = () => setRadius(Number(btn.dataset.m));
});

basemapButtons.forEach((btn) => {
  btn.onclick = () => {
    const key = btn.dataset.bm;
    basemapButtons.forEach((b) => b.classList.toggle("on", b === btn));
    if (!mapReady) return;
    ["sat", "topo", "osm"].forEach((id) => {
      map.setLayoutProperty(`bm-${id}`, "visibility", id === key ? "visible" : "none");
    });
  };
});

filterButtons.forEach((btn) => {
  btn.onclick = () => {
    filterMode = btn.dataset.f;
    filterButtons.forEach((b) => b.classList.toggle("on", b === btn));
    draw();
  };
});

opacityEl.oninput = () => {
  if (mapReady) {
    map.setPaintProperty("flow-layer", "raster-opacity", Number(opacityEl.value) / 100);
  }
};

function initMapLayers() {
  if (mapReady || !map) return;
  mapReady = true;
  map.resize();
  map.fitBounds(FIT_BOUNDS, { padding: 20, duration: 0 });
  if (dataReady) {
    syncShipPills();
    draw();
  }
}

window.addEventListener("resize", () => { if (map) map.resize(); });

Promise.all([
  fetch("./data/slusegaard_adriatic_multiradius_landing_speed_16.json").then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status} loading Slusegård data`);
    return r.json();
  }),
  fetch("./data/coastal_sites_landing_speed_16.json").then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status} loading sites data`);
    return r.json();
  }),
]).then(([sluse, pack]) => {
  sites = [{ ...SLUSE, variants: sluse.variants }, ...pack.sites];
  dataReady = true;
  if (mapReady) syncShipPills();
  draw();
}).catch((err) => {
  document.getElementById("table-sub").textContent = `Load error: ${err.message}`;
  console.error(err);
});
