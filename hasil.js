"use strict";

const element = id => document.getElementById(id);
const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency", currency: "IDR", maximumFractionDigits: 0
});

const roundedPrice = value => rupiah.format(Math.round(value / 1000000) * 1000000);

function predict(model, home, point) {
  const values = model.numeric.map((field, i) => {
    const value = home[field] ?? model.median[i];
    return (Math.log1p(value) - model.mean[i]) / model.scale[i];
  });
  values.push(...model.numeric.map(field => Number(home[field] == null)));
  for (const [field, levels] of Object.entries(model.levels)) {
    const selected = field === "kecamatan" ? point.kecamatan : home[field];
    values.push(...levels.map(level => Number(level === selected)));
  }
  const logPrice = values.reduce((sum, value, i) =>
    sum + value * model.coefficients[i], model.intercept);
  const price = Math.exp(logPrice);
  return { price, lower: price * model.errorFactors[0], upper: price * model.errorFactors[1] };
}

function showSpecs(home) {
  const fields = [
    ["land", "Luas tanah", " m²"], ["building", "Luas bangunan", " m²"],
    ["bedrooms", "Kamar tidur"], ["bathrooms", "Kamar mandi"], ["floors", "Lantai"],
    ["garage", "Garasi", " mobil"], ["carport", "Carport", " mobil"],
  ];
  for (const [key, label, unit = ""] of fields) {
    if (home[key] == null || home[key] === "") continue;
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const value = document.createElement("dd");
    term.textContent = label;
    value.textContent = home[key].toLocaleString("id-ID") + unit;
    row.append(term, value);
    element("specs").append(row);
  }
}

async function showResults() {
  const point = JSON.parse(sessionStorage.getItem("rumahku.selectedLocation"));
  const home = JSON.parse(sessionStorage.getItem("rumahku.houseDetails"));
  if (!point?.kecamatan) return location.replace("index.html");
  if (!home) return location.replace("detail.html");
  const specResponse = await fetch("spec-model.json");
  if (!specResponse.ok) throw new Error("Specification model unavailable");
  const specModel = await specResponse.json();
  for (const field of ["land", "building"]) {
    const value = home[field];
    const { min, max } = specModel.limits[field];
    if (!Number.isFinite(value) || value < min || value > max) return location.replace("detail.html");
  }
  for (const field of specModel.numeric.slice(2)) {
    const value = home[field];
    if (value != null && (!Number.isInteger(value) || value < 0 || value > specModel.maxInputs[field])) {
      return location.replace("detail.html");
    }
  }
  const { price, lower, upper } = predict(specModel, home, point);
  if (![price, lower, upper].every(Number.isFinite)) throw new Error("Invalid estimate");
  element("place").textContent = point.kelurahan || point.kecamatan;
  element("region").textContent = [point.kecamatan, "Zona " + point.zona].join(" · ");
  showSpecs(home);
  element("price").textContent = roundedPrice(price);
  element("range").textContent = roundedPrice(lower) + " – " + roundedPrice(upper);
  element("note").textContent = "Angka dibulatkan ke jutaan rupiah. Kisaran mengikuti selisih yang terlihat saat model diuji pada iklan lain. Harga transaksi dapat berbeda.";
  if (price > 0 && Number.isFinite(home.budget) && home.budget >= 0) {
    const difference = Math.round(home.budget - price);
    const delta = difference === 0 ? "sama dengan estimasi" :
      rupiah.format(Math.abs(difference)) + (difference > 0 ? " di atas estimasi" : " di bawah estimasi");
    element("comparison").textContent = rupiah.format(home.budget) + " · " + delta + ".";
    element("budget-panel").hidden = false;
  }
  const district = specModel.districts.find(item => item.name === point.kecamatan);
  if (district) {
    element("local").textContent = "Median harga penawaran dari " + district.count + " listing di " +
      district.name + " dalam dataset RUMAHKU sebesar " + rupiah.format(district.median) + ".";
    element("local-panel").hidden = false;
  }
  element("method").textContent = "Estimasi prototipe memakai regresi linear berganda (OLS) pada log harga dari " + specModel.records +
    " listing, berdasarkan luas, ruang, parkir, dan kecamatan. Galat absolut rata-rata pada validasi silang lima bagian adalah " +
    rupiah.format(specModel.cvMae) + ".";
  saveHistory(point, home, price);
  setupComparison(point, home, specModel);
  element("status").hidden = true;
  element("report").hidden = false;
}

function saveHistory(point, home, price) {
  const key = "rumahku.history";
  const history = JSON.parse(localStorage.getItem(key) || "[]").filter(item =>
    item.point.latitude !== point.latitude || item.point.longitude !== point.longitude);
  history.unshift({
    point,
    home,
    price: roundedPrice(price),
    location: point.kelurahan || point.kecamatan,
    district: point.kecamatan,
    savedAt: new Date().toISOString()
  });
  localStorage.setItem(key, JSON.stringify(history.slice(0, 8)));
}

function setupComparison(point, home, model) {
  const key = "rumahku.comparison";
  const first = JSON.parse(sessionStorage.getItem(key) || "null");
  const choose = element("compare-home");
  const clear = element("clear-comparison");
  if (first) {
    const table = document.createElement("table");
    table.className = "comparison-table";
    table.innerHTML = `<caption>Ringkasan perbandingan</caption><thead><tr><th scope="col">Komponen</th><th scope="col">Rumah 1</th><th scope="col">Rumah 2</th></tr></thead><tbody></tbody>`;
    const rows = [
      ["Lokasi", item => item.point.kelurahan || item.point.kecamatan],
      ["Kecamatan", item => item.point.kecamatan],
      ["Luas tanah", item => `${item.home.land?.toLocaleString("id-ID") ?? "—"} m²`],
      ["Luas bangunan", item => `${item.home.building?.toLocaleString("id-ID") ?? "—"} m²`],
      ["Estimasi", item => roundedPrice(item.price)],
      ["Kisaran", item => `${roundedPrice(item.lower)} – ${roundedPrice(item.upper)}`],
    ];
    const items = [first, { point, home }].map(item => ({ ...item, ...predict(model, item.home, item.point) }));
    for (const [label, format] of rows) {
      const row = document.createElement("tr");
      const heading = document.createElement("th");
      heading.scope = "row";
      heading.textContent = label;
      row.append(heading, ...items.map(item => {
        const cell = document.createElement("td");
        cell.textContent = format(item);
        return cell;
      }));
      table.querySelector("tbody").append(row);
    }
    element("alternatives").replaceChildren(table);
    clear.hidden = false;
    choose.textContent = "Ganti rumah kedua";
  }
  choose.onclick = () => {
    if (!first) sessionStorage.setItem(key, JSON.stringify({ point, home }));
    sessionStorage.removeItem("rumahku.selectedLocation");
    sessionStorage.removeItem("rumahku.houseDetails");
    sessionStorage.setItem("rumahku.pendingDetails", JSON.stringify({ budget: home.budget }));
    location.assign("index.html");
  };
  clear.onclick = () => {
    sessionStorage.removeItem(key);
    location.reload();
  };
  element("print-result").onclick = () => window.print();
  element("new-estimate").onclick = () => {
    sessionStorage.removeItem("rumahku.selectedLocation");
    sessionStorage.removeItem("rumahku.houseDetails");
    sessionStorage.removeItem("rumahku.pendingDetails");
    sessionStorage.removeItem(key);
    location.assign("index.html");
  };
}

showResults().catch(() => {
  element("status").textContent = "Hasil belum dapat dimuat. Muat ulang halaman atau kembali ke detail rumah.";
});
