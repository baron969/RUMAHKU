"use strict";

const PADANG_CENTER = [-0.947, 100.354];
const MAP_VIEW_BOUNDS = [[-1.22, 100.08], [-0.58, 100.72]];
const STORAGE_KEY = "rumahku.selectedLocation";
const HISTORY_KEY = "rumahku.history";
const byId = (id) => document.getElementById(id);

let map;
let marker;
let selectedLocation = null;

function formatCoordinate(value) {
  return value.toFixed(5);
}

function isWithinMapArea(latitude, longitude) {
  return Number.isFinite(latitude) && Number.isFinite(longitude) &&
    latitude >= MAP_VIEW_BOUNDS[0][0] && latitude <= MAP_VIEW_BOUNDS[1][0] &&
    longitude >= MAP_VIEW_BOUNDS[0][1] && longitude <= MAP_VIEW_BOUNDS[1][1];
}

const zoneColors = { Pusat: "#14877c", Penyangga: "#cd981d", Pinggiran: "#8559a6" };
let districts = [];
let villages = [];

async function fetchWithTimeout(url, options = {}, timeout = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...options, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

function districtCenter(feature) {
  const points = [];
  const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  for (const polygon of polygons) for (const [longitude, latitude] of polygon[0]) points.push([latitude, longitude]);
  return points.reduce((sum, point) => [sum[0] + point[0] / points.length, sum[1] + point[1] / points.length], [0, 0]);
}

function setupDistrictFallback() {
  const list = byId("district-options");
  const normalize = value => value.toLocaleLowerCase("id-ID").replace(/[^a-z0-9]/g, "");
  for (const feature of districts) {
    const option = document.createElement("option");
    option.value = feature.properties.WADMKC;
    list.append(option);
  }
  byId("district-form").addEventListener("submit", event => {
    event.preventDefault();
    const query = normalize(byId("district-search").value.trim());
    const feature = districts.find(item => normalize(item.properties.WADMKC) === query) ||
      districts.find(item => normalize(item.properties.WADMKC).includes(query));
    const error = byId("district-error");
    if (!feature) {
      error.hidden = false;
      error.textContent = "Pilih nama kecamatan dari daftar yang tersedia.";
      return;
    }
    const [latitude, longitude] = districtCenter(feature);
    updateSelection(latitude, longitude);
    error.hidden = true;
  });
}

function insideRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

function findArea(features, latitude, longitude) {
  return features.find(({ geometry }) => {
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    return polygons.some(([outer, ...holes]) => insideRing(longitude, latitude, outer)
      && !holes.some(hole => insideRing(longitude, latitude, hole)));
  });
}

function updateSelection(latitude, longitude) {
  const district = findArea(districts, latitude, longitude);
  if (!district) {
    if (marker) { marker.remove(); marker = null; }
    selectedLocation = null;
    sessionStorage.removeItem(STORAGE_KEY);
    byId("selection-title").textContent = "Pilih titik di wilayah berwarna";
    byId("selection-description").textContent = "Kecamatan untuk titik ini belum teridentifikasi.";
    return;
  }
  const { WADMKC: kecamatan, zona } = district.properties;
  const candidates = villages.filter(feature => feature.properties.district === kecamatan);
  const kelurahan = findArea(candidates, latitude, longitude)?.properties.name ?? null;
  selectedLocation = { latitude, longitude, kelurahan, kecamatan, zona };
  byId("selection-title").textContent = (kelurahan ? "Kel. " + kelurahan : "Kelurahan belum teridentifikasi") + " · " + kecamatan + " · Zona " + zona;
  byId("selection-description").textContent = `${formatCoordinate(latitude)}, ${formatCoordinate(longitude)}`;
  if (map) {
    const point = [latitude, longitude];
    if (marker) marker.setLatLng(point);
    else {
      const icon = L.icon({
        iconUrl: "./assets/pin-tanduk-minang.svg",
        iconSize: [48, 48],
        // Ujung SVG ada di (32, 61) pada viewBox 64 × 64.
        iconAnchor: [24, 46]
      });
      marker = L.marker(point, { icon, alt: "Lokasi rumah yang dipilih" }).addTo(map);
    }
    map.panTo(point);
  }
}

async function setupLandmarks(map) {
  const toggle = byId("landmark-toggle");
  try {
    const response = await fetchWithTimeout("./tempat-penting.json");
    if (!response.ok) throw new Error("Landmark data unavailable");
    const layer = L.layerGroup();
    for (const place of await response.json()) {
      const icon = L.icon({
        className: "landmark-icon",
        iconUrl: "./assets/tempat/" + place.ikon + ".svg",
        iconSize: [25, 25],
        iconAnchor: [15, 15],
        popupAnchor: [0, -14]
      });
      const content = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = place.nama;
      const coords = document.createElement("p");
      coords.textContent = place.latitude + ", " + place.longitude;
      const source = document.createElement("a");
      source.href = place.sumber;
      source.textContent = "Sumber koordinat";
      source.target = "_blank";
      source.rel = "noopener";
      content.append(title, coords, source);
      L.marker([place.latitude, place.longitude], { icon, title: place.nama, alt: place.nama,
        bubblingMouseEvents: false, zIndexOffset: -100 }).bindPopup(content).addTo(layer);
    }
    toggle.disabled = false;
    toggle.checked = sessionStorage.getItem("rumahku.landmarks") === "on";
    if (toggle.checked) layer.addTo(map);
    toggle.addEventListener("change", () => {
      if (toggle.checked) layer.addTo(map);
      else layer.remove();
      sessionStorage.setItem("rumahku.landmarks", toggle.checked ? "on" : "off");
    });
  } catch (error) {
    toggle.disabled = false;
    byId("landmark-status").textContent = "Tempat penting gagal dimuat. Coba muat ulang halaman.";
    console.error("Landmark loading failed:", error);
  }
}

function renderHistory() {
  const list = byId("history-list");
  const clear = byId("clear-history");
  const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  clear.hidden = history.length === 0;
  if (!history.length) return;
  list.replaceChildren(...history.map(item => {
    const card = document.createElement("article");
    card.className = "history-card";
    const title = document.createElement("strong");
    title.textContent = item.location;
    const detail = document.createElement("span");
    detail.textContent = `${item.district} · ${item.price}`;
    const open = document.createElement("button");
    open.className = "secondary-button";
    open.type = "button";
    open.textContent = "Buka";
    open.onclick = () => {
      sessionStorage.setItem("rumahku.selectedLocation", JSON.stringify(item.point));
      sessionStorage.setItem("rumahku.houseDetails", JSON.stringify(item.home));
      location.assign("detail.html");
    };
    card.append(title, detail, open);
    return card;
  }));
}

function setupHistory() {
  renderHistory();
  byId("clear-history").addEventListener("click", () => {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
  });
}

function setupGeolocation() {
  const button = byId("use-my-location");
  const status = byId("geolocation-status");
  if (!button || !status) return;
  button.addEventListener("click", () => {
    if (!navigator.geolocation) {
      status.textContent = "Browser tidak mendukung lokasi otomatis.";
      return;
    }
    button.disabled = true;
    status.textContent = "Mencari lokasi…";
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      updateSelection(coords.latitude, coords.longitude);
      if (!selectedLocation) status.textContent = "Lokasi berada di luar wilayah Kota Padang.";
      else status.textContent = "Lokasi ditemukan. Periksa titik lalu klik Gunakan lokasi.";
      button.disabled = false;
    }, () => {
      status.textContent = "Lokasi tidak dapat diakses. Izinkan akses atau gunakan peta.";
      button.disabled = false;
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  });
}

function initializeMap() {
  const container = byId("map");
  if (window.location.protocol === "file:") {
    container.innerHTML = '<div class="map-error"><strong>Peta perlu dijalankan melalui server lokal.</strong><span>Jalankan Jalankan_RUMAHKU.bat di folder PROTOTYPE, lalu gunakan alamat localhost yang terbuka.</span></div>';
    return;
  }
  if (!window.L) {
    container.innerHTML = '<div class="map-error"><strong>Peta belum dapat dimuat.</strong><span>Periksa koneksi internet, atau masukkan koordinat di bawah peta.</span></div>';
    return;
  }

  container.replaceChildren();
  map = L.map(container, { zoomControl: false, scrollWheelZoom: false }).setView(PADANG_CENTER, 11);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  let tileFailures = 0;
  tiles.on("tileerror", () => {
    tileFailures += 1;
    if (tileFailures !== 3) return;
    map.removeLayer(tiles);
    document.querySelector(".map-hint").textContent = "Peta jalan gagal dimuat. Batas kecamatan tetap dapat dipilih.";
  });
  const boundaries = L.geoJSON(districts, {
    attribution: "Batas kecamatan: BIG",
    style: feature => ({
      color: zoneColors[feature.properties.zona], weight: 1.4, fillOpacity: 0.23
    }),
    onEachFeature(feature, layer) {
      layer.bindTooltip(feature.properties.WADMKC + " · " + feature.properties.zona);
    }
  }).addTo(map);
  setupLandmarks(map);
  map.fitBounds(boundaries.getBounds(), { padding: [10, 10] });
  map.on("click", ({ latlng }) => {
    updateSelection(latlng.lat, latlng.lng);
    if (selectedLocation) goToDetailPage();
  });
}

function restoreLocation() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    if (saved && isWithinMapArea(saved.latitude, saved.longitude)) {
      updateSelection(saved.latitude, saved.longitude);
    }
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
  }
}

function goToDetailPage() {
  if (!selectedLocation) return;
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(selectedLocation));
  window.location.assign("./detail.html");
}


byId("coordinate-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const latitude = byId("latitude").valueAsNumber;
  const longitude = byId("longitude").valueAsNumber;
  const error = byId("coordinate-error");
  if (!isWithinMapArea(latitude, longitude)) {
    error.hidden = false;
    error.textContent = "Masukkan koordinat di area sekitar Kota Padang yang ditampilkan pada peta.";
    return;
  }
  updateSelection(latitude, longitude);
  if (!selectedLocation) {
    error.hidden = false;
    error.textContent = "Kecamatan untuk titik ini belum teridentifikasi. Pilih titik di wilayah berwarna.";
    return;
  }
  error.hidden = true;
  goToDetailPage();
});

async function start() {
  setupHistory();
  if (location.protocol === "file:") {
    initializeMap();
    byId("coordinate-form").hidden = true;
    return;
  }
  try {
    const response = await fetchWithTimeout("./padang.geojson");
    if (!response.ok) throw new Error("GeoJSON unavailable");
    districts = (await response.json()).features;
  } catch {
    byId("map").textContent = "Batas kecamatan gagal dimuat. Muat ulang halaman.";
    byId("coordinate-form").hidden = true;
    return;
  }
  try {
    const response = await fetchWithTimeout("./kelurahan.geojson");
    if (response.ok) villages = (await response.json()).features;
  } catch {
    villages = [];
  }
  setupDistrictFallback();
  setupGeolocation();
  initializeMap();
  restoreLocation();
}
start();
