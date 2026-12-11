"use strict";

const element = id => document.getElementById(id);
const draftKey = "rumahku.houseDetails";

async function initializeDetails() {
  const point = JSON.parse(sessionStorage.getItem("rumahku.selectedLocation") || "null");
  if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) {
    location.replace("./index.html");
    return;
  }
  element("place").textContent = point.kelurahan ? "Kel. " + point.kelurahan : point.kecamatan;
  element("region").textContent = [point.kecamatan, point.zona && "Zona " + point.zona].filter(Boolean).join(" · ");
  element("coords").textContent = [point.latitude, point.longitude].map(n => n.toFixed(5)).join(", ");
  const response = await fetch("./spec-model.json");
  if (!response.ok) throw new Error("Model unavailable");
  const { limits, maxInputs } = await response.json();
  for (const id of ["land", "building"]) {
    const { min, max } = limits[id];
    element(id).min = min;
    element(id).max = max;
    element(id + "-help").textContent = [min, max].map(n => n.toLocaleString("id-ID")).join("–") + " m²";
  }
  for (const [field, max] of Object.entries(maxInputs)) element(field).max = max;
  const draft = JSON.parse(sessionStorage.getItem(draftKey) || "{}");
  const pending = JSON.parse(sessionStorage.getItem("rumahku.pendingDetails") || "null") ?? draft;
  const defaults = { bedrooms: 1, bathrooms: 1, floors: 1, garage: 0, carport: 0 };
  const fields = element("details").querySelectorAll("input[id], select[id]");
  for (const field of fields) field.value = pending[field.id] ?? defaults[field.id] ?? "";
  for (const field of fields) {
    const message = document.createElement("small");
    message.id = field.id + "-error";
    message.setAttribute("aria-live", "polite");
    field.closest("label").append(message);
    field.setAttribute("aria-describedby", [field.getAttribute("aria-describedby"), message.id].filter(Boolean).join(" "));
    field.addEventListener("invalid", () => {
      field.setAttribute("aria-invalid", "true");
      message.textContent = field.validationMessage;
    });
    field.addEventListener("input", () => {
      field.removeAttribute("aria-invalid");
      message.textContent = "";
    });
  }
  element("save").disabled = false;
  element("details").addEventListener("input", () => {
    const pendingValues = Object.fromEntries(Array.from(fields, field => [field.id, field.value]));
    sessionStorage.setItem("rumahku.pendingDetails", JSON.stringify(pendingValues));
    element("feedback").textContent = "";
  });
  element("details").addEventListener("submit", event => {
    event.preventDefault();
    const values = {};
    for (const field of fields) {
      const value = field.type === "number" ? field.valueAsNumber : field.value;
      values[field.id] = field.value === "" ? null : value;
    }
    sessionStorage.setItem(draftKey, JSON.stringify(values));
    location.assign("./hasil.html");
  });
}

initializeDetails().catch(() => {
  element("feedback").textContent = "Detail rumah belum dapat dimuat. Muat ulang halaman.";
});
