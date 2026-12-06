const BOUNDS = [[54.85, 14.50], [55.38, 15.30]];
const SHIPS = new Set(["Slusegård", "Lillevang", "Melsted"]);
const SLUSE = { site: "Slusegård", lat: 54.9999442, lon: 14.99841934 };
const RADII = [500, 1000, 2000];
const SEASONS = [
  ["Winter (DJF)", "Win"],
  ["Spring (MAM)", "Spr"],
  ["Summer (JJA)", "Sum"],
  ["Autumn (SON)", "Aut"],
];

const beltEl = document.getElementById("toggle-belt");
const opacityEl = document.getElementById("opacity-slider");
const rowsEl = document.getElementById("rows");
const radiusButtons = [...document.querySelectorAll("#radius button")];
const basemapButtons = [...document.querySelectorAll("#basemap-group button")];
const filterButtons = [...document.querySelectorAll("#site-filter button")];

const kpiAbove = document.getElementById("kpi-above");
const kpiShips = document.getElementById("kpi-ships");
const kpiTmcv = document.getElementById("kpi-tmcv");
const radiusTag = document.getElementById("radius-tag");

const spotName = document.getElementById("spot-name");
const spotBadges = document.getElementById("spot-badges");
const spotRadii = document.getElementById("spot-radii");
const spotSeasonScale = document.getElementById("spot-season-scale");
const seasonBars = document.getElementById("season-bars");

// Map + Basemaps
const map = L.map("map", { zoomControl: true }).fitBounds([[54.93, 14.60], [55.33, 15.22]]);

const BASEMAPS = {
  sat: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    attribution: "© Esri World Imagery",
    maxZoom: 18,
  }),
  topo: L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap · © OpenTopoMap",
    maxZoom: 17,
  }),
  osm: L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap",
    maxZoom: 18,
  }),
};

let activeBasemap = BASEMAPS.sat.addTo(map);
const flowLayer = L.imageOverlay("assets/annual_flow.png", BOUNDS, {
  opacity: Number(opacityEl.value) / 100,
}).addTo(map);

const beltGroup = L.layerGroup().addTo(map);
const ringGroup = L.layerGroup().addTo(map);
const markers = L.layerGroup().addTo(map);

let radiusM = 500;
let focusSite = "Slusegård";
let filterMode = "all";
let sites = [];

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
      <div class="radius-chip ${active}" data-r="${r}" title="Switch catchment to ${radiusLabel(r)}">
        <div class="rc-label">${radiusLabel(r)}</div>
        <div class="rc-val ${cls}">${fmtDelta(rm.mean_difference)}</div>
      </div>`;
  }).join("");

  spotRadii.querySelectorAll(".radius-chip").forEach((el) => {
    el.onclick = () => setRadius(Number(el.dataset.r));
  });

  spotSeasonScale.textContent = `${radiusLabel()} vs ≤1 km`;
  const seas = siteCell(entry).seasonal_omnidirectional || {};
  const maxAbs = Math.max(
    0.5,
    ...SEASONS.map(([k]) => Math.abs(seas[k]?.mean_difference || 0))
  );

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

function draw() {
  markers.clearLayers();
  ringGroup.clearLayers();
  rowsEl.innerHTML = "";

  // Sort all cemeteries by Δ descending
  const ranked = [...sites].sort(
    (a, b) => siteStats(b).mean_difference - siteStats(a).mean_difference
  );

  const aboveAll = ranked.filter((s) => siteStats(s).mean_difference >= 0);
  const shipsAbove = aboveAll.filter((s) => SHIPS.has(s.site)).length;
  const tmcv = ranked.length ? siteStats(ranked[0]).mean_tmcv : 0;

  kpiAbove.textContent = `${aboveAll.length} / ${ranked.length}`;
  kpiShips.textContent = `${shipsAbove} / ${SHIPS.size}`;
  kpiTmcv.textContent = tmcv.toFixed(2);
  radiusTag.textContent = radiusM === 500 ? "500 m primary" : `${radiusLabel()} check`;

  const maxAbsDelta = Math.max(
    1.0,
    ...ranked.map((s) => Math.abs(siteStats(s).mean_difference))
  );

  // Draw map markers for all sites
  ranked.forEach((entry) => {
    const m = siteStats(entry);
    const up = m.mean_difference >= 0;
    const isShip = SHIPS.has(entry.site);
    const active = focusSite === entry.site;

    if (active) {
      L.circle([entry.lat, entry.lon], {
        radius: radiusM,
        color: "#f0b33c",
        weight: 2.2,
        dashArray: "5 4",
        fillColor: "#f0b33c",
        fillOpacity: 0.14,
      }).addTo(ringGroup);
    }

    if (isShip) {
      L.circleMarker([entry.lat, entry.lon], {
        radius: active ? 14 : 11,
        color: "#f0b33c",
        weight: 2.5,
        fillOpacity: 0,
        interactive: false,
      }).addTo(markers);
    }

    const marker = L.circleMarker([entry.lat, entry.lon], {
      radius: active ? 9.5 : 7,
      color: "#ffffff",
      weight: active ? 3 : 2.2,
      fillColor: up ? "#34d399" : "#f87171",
      fillOpacity: 1,
    }).addTo(markers);

    const tipText = `${entry.site}${isShip ? " ★" : ""} · Δ ${fmtDelta(m.mean_difference)} (IMCV ${m.mean_imcv.toFixed(2)})`;
    marker.bindTooltip(tipText, { className: "site-tip", direction: "top", offset: [0, -8] });

    if (isShip) {
      const dir = entry.site === "Slusegård" ? "bottom" : "right";
      const off = entry.site === "Slusegård" ? [0, 12] : (entry.site === "Lillevang" ? [12, -10] : [12, 10]);
      L.tooltip({
        permanent: true,
        direction: dir,
        offset: off,
        className: "ship-label",
      })
        .setLatLng([entry.lat, entry.lon])
        .setContent(`${entry.site} ★`)
        .addTo(markers);
    }

    marker.on("click", () => {
      focusSite = entry.site;
      draw();
    });
  });

  // Filtered table rows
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
      map.panTo([entry.lat, entry.lon], { animate: true, duration: 0.45 });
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
    if (!BASEMAPS[key] || BASEMAPS[key] === activeBasemap) return;
    map.removeLayer(activeBasemap);
    activeBasemap = BASEMAPS[key].addTo(map);
    activeBasemap.bringToBack();
    basemapButtons.forEach((b) => b.classList.toggle("on", b === btn));
  };
});

filterButtons.forEach((btn) => {
  btn.onclick = () => {
    filterMode = btn.dataset.f;
    filterButtons.forEach((b) => b.classList.toggle("on", b === btn));
    draw();
  };
});

beltEl.onchange = () => {
  if (beltEl.checked) beltGroup.addTo(map);
  else map.removeLayer(beltGroup);
};

opacityEl.oninput = () => {
  flowLayer.setOpacity(Number(opacityEl.value) / 100);
};

// Load data + coastal belt overlay (modern harbors always excluded)
Promise.all([
  fetch("data/slusegaard_adriatic_multiradius_landing_speed_16.json").then((r) => r.json()),
  fetch("data/coastal_sites_landing_speed_16.json").then((r) => r.json()),
  fetch("data/tmcv_coastal_belts.geojson").then((r) => r.json()).catch(() => null),
]).then(([sluse, pack, beltsGeo]) => {
  sites = [{ ...SLUSE, variants: sluse.variants }, ...pack.sites];

  if (beltsGeo) {
    const belt1k = beltsGeo.features.filter(
      (f) => f.properties?.band_m === 1000 && f.properties?.kind === "edge"
    );
    L.geoJSON({ type: "FeatureCollection", features: belt1k }, {
      style: { color: "#ffffff", weight: 1.8, opacity: 0.78, dashArray: "6 5" },
      interactive: false,
    }).addTo(beltGroup);
  }

  draw();
}).catch((err) => {
  document.getElementById("table-sub").textContent =
    "Could not load nearshore data. Serve the webapp folder over HTTP.";
  console.error(err);
});
