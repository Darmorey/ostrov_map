const CATEGORIES = [
  ["all", "Все"],
  ["see", "Виды"],
  ["sight", "Достопримечательности"],
  ["eat", "Еда"],
  ["stay", "Жильё"],
  ["beach", "Пляжи"],
  ["surf", "Серфинг"],
  ["yoga", "Йога"],
  ["fun", "Развлечения"],
  ["practical", "Другое"]
];

const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);

const state = { district: "all", categories: new Set(), day: null, activeId: null };
let categoryMenuOpen = false;
const STORAGE_KEY = "ostrov-places";
let guide = null;
let map = null;
let customPlaces = [];
const markers = new Map();

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function clear(node) {
  node.replaceChildren();
}

function areaName(id) {
  if (id === "dps") return "Аэропорт";
  const district = guide.districts.find((item) => item.id === id);
  return district ? district.name : id;
}

function googleUrl(place) {
  return `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`;
}

function loadCustom() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    customPlaces = Array.isArray(saved) ? saved.filter((place) => place && place.id && place.name) : [];
  } catch {
    customPlaces = [];
  }
}

function saveCustom() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(customPlaces));
    return true;
  } catch {
    return false;
  }
}

function allPlaces() {
  return guide.places.concat(customPlaces);
}

function categoryId(value) {
  const text = String(value || "").trim();
  if (!text || text === "all" || text === "Все") return "";
  if (knownCategory(text)) return text;
  const lower = text.toLowerCase();
  if (lower === "достопремечательности") return "sight";
  const found = CATEGORIES.find(([, label]) => label.toLowerCase() === lower);
  return found ? found[0] : "";
}

function placeCategories(place) {
  const source = Array.isArray(place.categories) && place.categories.length ? place.categories : [place.category];
  return source.map(categoryId).filter(Boolean);
}

function categoryLine(place) {
  return placeCategories(place).map((id) => CATEGORY_LABEL[id] || id).join(", ");
}

function visiblePlaces() {
  return allPlaces().filter((place) => {
    if (state.day != null) {
      const day = guide.route.find((item) => item.day === state.day);
      return day && day.placeIds.includes(place.id);
    }
    if (state.district !== "all" && place.district !== state.district) return false;
    if (state.categories.size && !placeCategories(place).some((id) => state.categories.has(id))) return false;
    return true;
  });
}

function renderHero() {
  const root = document.getElementById("hero");
  clear(root);
  root.append(h("h1", null, guide.trip.title));
  const facts = h("div", "facts");
  (guide.trip.flights || []).forEach((flight) => facts.append(renderFlight(flight)));
  (guide.trip.facts || []).forEach((fact) => {
    const card = h("article", "fact");
    card.append(h("b", null, fact.value), renderFactLabel(fact.label));
    facts.append(card);
  });
  root.append(facts);
}

function renderFactLabel(label) {
  if (!Array.isArray(label)) return h("span", null, label);
  const list = document.createElement("ul");
  list.className = "fact-list";
  label.forEach((item) => list.append(h("li", null, item)));
  return list;
}

function renderStop(stop) {
  const row = h("div", "stop");
  const when = h("div", "stop-when");
  when.append(h("time", null, stop.time), h("span", null, stop.date));
  const where = h("div", "stop-where");
  where.append(h("strong", null, stop.city), h("span", null, stop.place));
  row.append(when, where);
  return row;
}

function renderFlight(flight) {
  const card = h("article", "flight");
  card.append(h("p", "flight-dir", flight.direction), h("h2", "flight-airline", flight.airline));
  flight.legs.forEach((leg) => {
    const block = h("div", "leg");
    const meta = h("p", "leg-meta");
    const parts = String(leg.meta).split(/, (?=рейс )/);
    meta.append(document.createTextNode(parts[0]));
    if (parts[1]) {
      meta.append(document.createElement("br"));
      meta.append(document.createTextNode(parts[1]));
    }
    block.append(meta);
    const route = h("div", "leg-route");
    route.append(renderStop(leg.from), renderStop(leg.to));
    block.append(route);
    if (leg.baggage) block.append(h("p", "baggage", leg.baggage));
    card.append(block);
    if (leg.after) card.append(h("p", "layover", leg.after));
  });
  return card;
}

function renderPrepList(items) {
  const list = document.createElement("ul");
  items.forEach((item) => list.append(h("li", null, item)));
  return list;
}

function renderExternalLink(href, label) {
  const anchor = h("a", null, label);
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  return anchor;
}

function fillPrepBody(body, section) {
  if (section.items) body.append(renderPrepList(section.items));
  (section.blocks || []).forEach((block) => body.append(renderGuideBlock(block)));
  if (!section.links) return;
  const links = h("p", null, "");
  section.links.forEach((link, linkIndex) => {
    if (linkIndex > 0) links.append(document.createTextNode(" · "));
    links.append(renderExternalLink(link.href, link.label));
  });
  body.append(links);
}

function renderPrepFold(sections) {
  const fold = h("div", "prep-fold");
  const row = h("div", "prep-row");
  const panel = h("div", "prep-panel");
  panel.hidden = true;
  sections.forEach((section, index) => {
    const button = h("button", "prep-pill", section.title);
    button.type = "button";
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", () => {
      const same = !panel.hidden && panel.dataset.open === String(index);
      row.querySelectorAll(".prep-pill").forEach((node) => node.setAttribute("aria-expanded", "false"));
      if (same) {
        panel.hidden = true;
        delete panel.dataset.open;
        return;
      }
      clear(panel);
      fillPrepBody(panel, section);
      panel.hidden = false;
      panel.dataset.open = String(index);
      button.setAttribute("aria-expanded", "true");
    });
    row.append(button);
  });
  fold.append(row, panel);
  return fold;
}

function renderGuideLine(line) {
  const row = h("p", "guide-line");
  if (line.lead) {
    row.append(h("b", null, line.lead));
    row.append(document.createTextNode(": "));
  }
  if (line.text) row.append(document.createTextNode(line.text));
  if (line.link) row.append(renderExternalLink(line.link.href, line.link.label));
  if (line.after) row.append(document.createTextNode(line.after));
  return row;
}

function renderGuideBlock(block) {
  const node = h("div", "guide-block");
  if (block.title) node.append(h("h4", null, block.title));
  (block.lines || []).forEach((line) => node.append(renderGuideLine(line)));
  if (block.stepsTitle) node.append(h("h4", null, block.stepsTitle));
  if (block.steps && block.steps.length) {
    const list = document.createElement("ol");
    list.className = "guide-steps";
    block.steps.forEach((step) => {
      const item = document.createElement("li");
      item.append(renderGuideLine(step));
      list.append(item);
    });
    node.append(list);
  }
  if (block.note) node.append(h("p", "guide-note", block.note));
  return node;
}

function renderPrepCard(section) {
  const card = h("article", "prep-card");
  card.append(h("h3", "prep-card-title", section.title), renderPrepList(section.items));
  section.guides.forEach((entry) => {
    const details = document.createElement("details");
    details.className = "prep-guide";
    details.append(h("summary", null, entry.title));
    (entry.blocks || []).forEach((block) => details.append(renderGuideBlock(block)));
    card.append(details);
  });
  return card;
}

function renderPrep() {
  const root = document.getElementById("podgotovka");
  clear(root);
  root.append(h("h2", "section-title", "Подготовка"));
  const grid = h("div", "prep-grid");
  let pending = [];
  const flush = () => {
    if (!pending.length) return;
    grid.append(renderPrepFold(pending));
    pending = [];
  };
  guide.prep.forEach((section) => {
    if (section.guides) {
      flush();
      grid.append(renderPrepCard(section));
    } else {
      pending.push(section);
    }
  });
  flush();
  root.append(grid);
}

function renderMapHead() {
  const root = document.getElementById("karta-head");
  clear(root);
  root.append(h("h2", "section-title", "Карта"));
}

function renderFilters() {
  const root = document.getElementById("filters");
  clear(root);
  const label = h("label", "field", "Район");
  const select = document.createElement("select");
  select.id = "district-filter";
  [["all", "Весь остров"], ...guide.districts.map((item) => [item.id, item.name]).sort((a, b) => a[1].localeCompare(b[1], "ru")), ["dps", "Аэропорт"]].forEach(([value, name]) => {
    const option = h("option", null, name);
    option.value = value;
    select.append(option);
  });
  select.value = state.district;
  select.addEventListener("change", () => {
    state.district = select.value;
    state.day = null;
    sync();
  });
  label.append(select);
  root.append(label);

  root.append(renderCategoryFilter());

  CATEGORIES.forEach(([value, name]) => {
    const button = h("button", "chip", name);
    button.type = "button";
    button.setAttribute("aria-pressed", String(categoryChosen(value)));
    button.addEventListener("click", () => toggleCategory(value));
    root.append(button);
  });
}

function categoryChosen(value) {
  if (value === "all") return state.categories.size === 0;
  return state.categories.has(value);
}

function categorySummary() {
  if (!state.categories.size) return "Все";
  return CATEGORIES.filter(([value]) => state.categories.has(value)).map(([, name]) => name).join(", ");
}

function toggleCategory(value) {
  state.day = null;
  if (value === "all") state.categories.clear();
  else if (state.categories.has(value)) state.categories.delete(value);
  else state.categories.add(value);
  sync();
}

function renderCategoryFilter() {
  const wrap = h("div", "field category-field");
  wrap.append(h("span", null, "Категория"));
  const multi = h("div", "multi");
  const summary = categorySummary();
  const button = h("button", "multi-button");
  button.type = "button";
  button.setAttribute("aria-expanded", String(categoryMenuOpen));
  button.append(h("span", "multi-label", summary), h("span", "multi-caret", ""));
  button.title = summary;
  const menu = h("div", "multi-menu");
  menu.hidden = !categoryMenuOpen;
  CATEGORIES.forEach(([value, name]) => {
    const row = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = categoryChosen(value);
    box.addEventListener("change", () => {
      categoryMenuOpen = true;
      toggleCategory(value);
    });
    row.append(box, document.createTextNode(name));
    menu.append(row);
  });
  button.addEventListener("click", () => {
    categoryMenuOpen = menu.hidden;
    menu.hidden = !categoryMenuOpen;
    button.setAttribute("aria-expanded", String(categoryMenuOpen));
  });
  multi.addEventListener("click", (event) => event.stopPropagation());
  multi.append(button, menu);
  wrap.append(multi);
  return wrap;
}

function renderDayBanner() {
  const banner = document.getElementById("day-banner");
  if (state.day == null) {
    banner.hidden = true;
    banner.textContent = "";
    return;
  }
  const day = guide.route.find((item) => item.day === state.day);
  banner.hidden = false;
  clear(banner);
  banner.append(document.createTextNode(`День ${day.day}: ${day.title}. `));
  const button = h("button", "text-btn", "Показать все метки");
  button.type = "button";
  button.addEventListener("click", () => {
    state.day = null;
    sync();
  });
  banner.append(button);
}

function popupNode(place) {
  const wrap = h("div", null, "");
  wrap.append(
    h("p", "popup-label", `${categoryLine(place)} · ${areaName(place.district)}`),
    h("p", "popup-title", place.name),
    h("p", "popup-note", place.note)
  );
  if (place.facts) wrap.append(placeFacts(place));
  const link = h("a", "map-link", "Маршрут в Google Maps");
  link.href = googleUrl(place);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.addEventListener("click", (event) => event.stopPropagation());
  wrap.append(link);
  wrap.addEventListener("click", () => revealCard(place.id));
  return wrap;
}

function setupMap() {
  map = L.map("map", { scrollWheelZoom: true }).setView([-8.55, 115.2], 10);
  const scheme = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  });
  const relief = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: 'Рельеф: Esri, USGS, NOAA'
  });
  const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: 'Спутник: Esri, Maxar, Earthstar Geographics'
  });
  scheme.addTo(map);
  L.control.layers(
    { "Схема": scheme, "Рельеф": relief, "Спутник": satellite },
    null,
    { collapsed: true }
  ).addTo(map);
  allPlaces().forEach(addMarker);
}

function addMarker(place) {
  const icon = L.divIcon({
    className: `pin ${placeCategories(place)[0] || "see"}`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -10]
  });
  const marker = L.marker([place.lat, place.lng], { icon, title: place.name });
  marker.bindPopup(popupNode(place));
  marker.on("click", () => {
    state.activeId = place.id;
    sync({ fit: false });
  });
  markers.set(place.id, marker);
  return marker;
}

function rebuildMarkers() {
  markers.forEach((marker) => marker.remove());
  markers.clear();
  allPlaces().forEach(addMarker);
}

function placeMedia(place) {
  const frame = h("div", `place-card-media ${placeCategories(place)[0] || "see"}`);
  if (!place.image) return frame;
  const image = document.createElement("img");
  image.alt = "";
  image.src = place.image;
  if (place.imageFit === "contain") image.className = "contain";
  image.addEventListener("error", () => image.remove());
  frame.append(image);
  return frame;
}

function paintCards() {
  const strip = document.getElementById("place-strip");
  const left = strip.scrollLeft;
  clear(strip);
  const places = visiblePlaces();
  if (!places.length) {
    strip.append(h("p", "empty", "В этом сочетании фильтров мест нет."));
    return;
  }
  places.forEach((place) => {
    const card = h("article", `place-card${place.id === state.activeId ? " is-on" : ""}`);
    card.dataset.place = place.id;
    const hit = h("button", "place-card-hit");
    hit.type = "button";
    const where = `${areaName(place.district)} · ${categoryLine(place)}`;
    const note = h("p", null, place.note);
    hit.append(placeMedia(place), h("strong", null, place.name), h("span", "place-card-where", where), note);
    hit.addEventListener("click", () => openPlace(place.id));
    card.append(hit);
    const links = h("div", "place-card-links");
    const link = h("a", "place-card-link", "Маршрут в Google Maps");
    link.href = googleUrl(place);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    links.append(link);
    if (place.local) {
      const remove = h("button", "place-card-remove", "Удалить");
      remove.type = "button";
      remove.addEventListener("click", () => removeCustom(place.id));
      links.append(remove);
    }
    card.append(links);
    strip.append(card);
    const clipped = note.scrollHeight > note.clientHeight + 1;
    const detail = detailModel(place, clipped);
    if (detail) card.insertBefore(renderPlaceMore(card, detail), links);
  });
  strip.style.scrollBehavior = "auto";
  strip.scrollLeft = left;
  strip.style.scrollBehavior = "";
}

function centerCard(card) {
  const strip = document.getElementById("place-strip");
  const stripRect = strip.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const delta = (cardRect.left + cardRect.width / 2) - (stripRect.left + strip.clientWidth / 2);
  strip.scrollBy({ left: delta, behavior: "smooth" });
}

function placeFacts(place) {
  const list = h("ul", "place-facts");
  place.facts.forEach((item) => list.append(h("li", null, item)));
  return list;
}

function detailModel(place, includeNote) {
  const blocks = [];
  if (includeNote && place.note) blocks.push({ text: place.note });
  if (place.facts && place.facts.length) blocks.push({ items: place.facts });
  const source = place.more;
  if (source) {
    if (source.blocks) blocks.push(...source.blocks);
    else if (source.title || (source.items && source.items.length)) blocks.push({ title: source.title, items: source.items });
  }
  const url = (source && source.url) || place.moreUrl || "";
  if (!blocks.length && !url) return null;
  return { blocks, url };
}

function appendMoreBlock(body, block) {
  if (block.text) body.append(h("p", "place-more-text", block.text));
  if (block.title) body.append(h("p", null, block.title));
  if (block.items && block.items.length) {
    const list = document.createElement("ul");
    block.items.forEach((item) => list.append(h("li", null, item)));
    body.append(list);
  }
}

function renderPlaceMore(card, more) {
  const wrap = h("div", "place-more-wrap");
  const button = h("button", "place-more", "Подробнее");
  button.type = "button";
  button.setAttribute("aria-expanded", "false");
  const body = h("div", "place-more-body");
  body.hidden = true;
  (more.blocks || [more]).forEach((block) => appendMoreBlock(body, block));
  if (more.url) {
    const host = (() => {
      try { return new URL(more.url).hostname.replace(/^www\./, ""); }
      catch { return ""; }
    })();
    const label = host === "bali-gid.com" ? "Статья на bali-gid" : `Статья на ${host || "сайте"}`;
    const link = h("a", null, label);
    link.href = more.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    body.append(link);
  }
  button.addEventListener("click", () => {
    body.hidden = !body.hidden;
    const open = !body.hidden;
    button.setAttribute("aria-expanded", String(open));
    card.classList.toggle("is-open", open);
  });
  wrap.append(button, body);
  return wrap;
}

function parsePoint(text) {
  const source = String(text || "").trim();
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /(?:q|query|destination|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/
  ];
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) return { lat, lng };
  }
  return null;
}

function knownDistrict(id) {
  return id === "dps" || guide.districts.some((item) => item.id === id);
}

function knownCategory(id) {
  return CATEGORIES.some(([value]) => value === id && value !== "all");
}

function normalizePlace(raw, fallbackId) {
  const point = Number.isFinite(Number(raw.lat)) && Number.isFinite(Number(raw.lng))
    ? { lat: Number(raw.lat), lng: Number(raw.lng) }
    : parsePoint(raw.maps || raw.link || "");
  const name = String(raw.name || "").trim();
  if (!name || !point) return null;
  const id = String(raw.id || fallbackId);
  if (guide.places.some((place) => place.id === id)) return null;
  return {
    id,
    name,
    district: knownDistrict(raw.district) ? raw.district : "ubud",
    category: categoryId(raw.category) || "see",
    lat: point.lat,
    lng: point.lng,
    note: String(raw.note || "").trim(),
    image: String(raw.image || "").trim(),
    local: true
  };
}

function setPlaceStatus(text) {
  const status = document.getElementById("place-status");
  if (status) status.textContent = text;
}

function removeCustom(id) {
  customPlaces = customPlaces.filter((place) => place.id !== id);
  saveCustom();
  const marker = markers.get(id);
  if (marker) {
    marker.remove();
    markers.delete(id);
  }
  if (state.activeId === id) state.activeId = null;
  sync({ fit: false });
}

function rememberPlaces(incoming) {
  let added = 0;
  incoming.forEach((raw, index) => {
    const place = normalizePlace(raw, `local-${Date.now()}-${index}`);
    if (!place) return;
    const existing = customPlaces.findIndex((item) => item.id === place.id);
    if (existing >= 0) customPlaces[existing] = place;
    else customPlaces.push(place);
    added += 1;
  });
  saveCustom();
  rebuildMarkers();
  sync({ fit: false });
  return added;
}

function downloadPlaces() {
  if (!customPlaces.length) {
    setPlaceStatus("Пока нечего сохранять: сначала добавьте место.");
    return false;
  }
  const blob = new Blob([JSON.stringify({ places: customPlaces }, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "mesta.json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
  setPlaceStatus("Файл mesta.json скачан. Его можно отправить себе и загрузить на другом устройстве.");
  return true;
}

function renderPlaceTools() {
  const addSlot = document.getElementById("place-add");
  const root = document.getElementById("place-tools");
  clear(addSlot);
  clear(root);
  const add = h("button", "chip", "Добавить место");
  add.type = "button";
  addSlot.append(add);
  const load = h("button", "chip", "Загрузить");
  load.type = "button";
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "application/json,.json";
  file.hidden = true;
  const form = document.createElement("form");
  form.className = "place-form";
  form.hidden = true;
  form.append(
    field("Название", "text", "place-name", false),
    selectField("Район", "place-district", [...guide.districts.map((item) => [item.id, item.name]), ["dps", "Аэропорт"]]),
    selectField("Раздел", "place-category", CATEGORIES.filter(([value]) => value !== "all")),
    field("Что посмотреть", "textarea", "place-note-input", false, true),
    field("Ссылка на картинку", "url", "place-image", false, true),
    field("Ссылка Google Maps", "text", "place-maps", false, true)
  );
  const actions = h("div", "place-form-actions wide");
  const save = h("button", "text-btn", "Сохранить");
  save.type = "submit";
  actions.append(save, load, file);
  form.append(h("p", "place-note wide", "Карточка останется в этом браузере. «Сохранить» записывает её и скачивает файл. «Загрузить» открывает такой файл здесь."));
  form.append(actions);
  const status = h("p", "place-status", "");
  status.id = "place-status";
  root.append(form, status);

  add.addEventListener("click", () => {
    form.hidden = !form.hidden;
    add.setAttribute("aria-pressed", String(!form.hidden));
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = document.getElementById("place-name").value.trim();
    const maps = document.getElementById("place-maps").value.trim();
    const note = document.getElementById("place-note-input").value.trim();
    const image = document.getElementById("place-image").value.trim();
    let addedName = "";
    if (name || maps || note || image) {
      if (!name) {
        setPlaceStatus("Нужно название места.");
        return;
      }
      const point = parsePoint(maps);
      if (!point) {
        setPlaceStatus("В ссылке нет координат. Откройте место в Google Maps и скопируйте адрес из строки браузера: в нём есть @ и два числа.");
        return;
      }
      const place = normalizePlace({
        name,
        district: document.getElementById("place-district").value,
        category: document.getElementById("place-category").value,
        note,
        image,
        lat: point.lat,
        lng: point.lng
      }, `local-${Date.now()}`);
      if (!place) {
        setPlaceStatus("Нужно название места.");
        return;
      }
      customPlaces.push(place);
      if (!saveCustom()) {
        setPlaceStatus(`«${place.name}» показано, но браузер не дал его сохранить.`);
        addMarker(place);
        openPlace(place.id);
        return;
      }
      addMarker(place);
      form.reset();
      addedName = place.name;
      openPlace(place.id);
    }
    if (!downloadPlaces()) return;
    if (addedName) setPlaceStatus(`«${addedName}» добавлено. Файл mesta.json скачан.`);
  });
  load.addEventListener("click", () => file.click());
  file.addEventListener("change", () => {
    const chosen = file.files && file.files[0];
    file.value = "";
    if (!chosen) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        const list = Array.isArray(data) ? data : data.places;
        if (!Array.isArray(list)) throw new Error("format");
        const added = rememberPlaces(list);
        setPlaceStatus(added ? `Загружено мест: ${added}.` : "В файле нет новых мест с координатами.");
      } catch {
        setPlaceStatus("Этот файл не получилось прочитать. Нужен JSON со списком places.");
      }
    };
    reader.readAsText(chosen);
  });
}

function field(label, type, id, required, wide) {
  const wrap = document.createElement("label");
  if (wide) wrap.className = "wide";
  wrap.append(document.createTextNode(label));
  const input = type === "textarea" ? document.createElement("textarea") : document.createElement("input");
  if (type !== "textarea") input.type = type;
  input.id = id;
  input.required = Boolean(required);
  wrap.append(input);
  return wrap;
}

function selectField(label, id, options) {
  const wrap = document.createElement("label");
  wrap.append(document.createTextNode(label));
  const select = document.createElement("select");
  select.id = id;
  options.forEach(([value, name]) => {
    const option = h("option", null, name);
    option.value = value;
    select.append(option);
  });
  wrap.append(select);
  return wrap;
}

function syncMarkers(fit) {
  const visible = new Set(visiblePlaces().map((place) => place.id));
  const bounds = [];
  markers.forEach((marker, id) => {
    if (visible.has(id)) {
      if (!map.hasLayer(marker)) marker.addTo(map);
      bounds.push(marker.getLatLng());
    } else if (map.hasLayer(marker)) {
      map.removeLayer(marker);
    }
  });
  if (!fit) return;
  if (bounds.length === 1) map.setView(bounds[0], 13);
  else if (bounds.length > 1) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 12 });
}

function sync(options) {
  const fit = !options || options.fit !== false;
  renderFilters();
  renderDayBanner();
  paintCards();
  syncMarkers(fit);
  document.querySelectorAll(".day").forEach((node) => {
    node.classList.toggle("is-on", Number(node.dataset.day) === state.day);
  });
}

function revealCard(id) {
  if (!visiblePlaces().some((place) => place.id === id)) {
    state.day = null;
    state.district = "all";
    state.categories.clear();
  }
  state.activeId = id;
  sync({ fit: false });
  const card = document.querySelector(`.place-card[data-place="${CSS.escape(id)}"]`);
  if (card) centerCard(card);
  const strip = document.getElementById("place-strip");
  const rect = strip.getBoundingClientRect();
  if (rect.bottom < 80 || rect.top > window.innerHeight - 80) {
    strip.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function openPlace(id) {
  revealCard(id);
  const marker = markers.get(id);
  if (!marker) return;
  if (!map.hasLayer(marker)) marker.addTo(map);
  map.setView(marker.getLatLng(), Math.max(map.getZoom(), 14));
  marker.openPopup();
  const mapEl = document.getElementById("map");
  const rect = mapEl.getBoundingClientRect();
  if (rect.bottom < 80 || rect.top > window.innerHeight - 80) {
    mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function showDistrict(id) {
  state.district = id;
  state.day = null;
  state.categories.clear();
  state.activeId = null;
  sync();
  const mapEl = document.getElementById("map");
  mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
  if (map) map.invalidateSize();
}

function showDay(dayNumber) {
  state.day = dayNumber;
  state.district = "all";
  state.categories.clear();
  state.activeId = null;
  sync();
  document.getElementById("karta").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderDistricts() {
  const root = document.getElementById("rayony");
  clear(root);
  const picture = document.createElement("img");
  picture.className = "district-map";
  picture.src = "images/rayony.jpg";
  picture.alt = "Иллюстрированная карта Бали с районами";
  root.append(
    h("p", "kicker", "Где жить и зачем туда ехать"),
    h("h2", "section-title", "Районы"),
    picture
  );
  [
    ["south", "Юг острова", "(самые туристические районы)"],
    ["east", "Восток острова", ""],
    ["north", "Север острова", ""]
  ].forEach(([id, title, note]) => {
    const group = h("div", "district-group");
    group.append(h("h3", null, title));
    if (note) group.append(h("p", "meta", note));
    root.append(group);
    guide.districts.filter((district) => district.group === id).forEach((district) => {
      root.append(districtArticle(district));
    });
  });
  guide.districts.filter((district) => !district.group).forEach((district) => {
    root.append(districtArticle(district));
  });
  const islands = h("div", "district-group");
  islands.append(h("h3", null, "Острова рядом"));
  root.append(islands);
  guide.districts.filter((district) => district.group === "islands").forEach((district) => {
    root.append(districtArticle(district));
  });
}

function districtArticle(district) {
  const article = h("article", "district");
  const aside = h("div", null, "");
  const title = h("button", "district-link", district.name);
  title.type = "button";
  title.addEventListener("click", () => showDistrict(district.id));
  aside.append(title);
  if (district.nights) aside.append(h("p", "meta", district.nights));
  const body = h("div", null, "");
  body.append(h("p", null, district.summary));
  if (district.stay && district.stay.length) {
    const stay = document.createElement("ul");
    district.stay.forEach((item) => stay.append(h("li", null, item)));
    body.append(stay);
  }
  if (district.watchout) body.append(h("p", "watchout", district.watchout));
  const groups = h("div", "place-groups");
  allPlaces().filter((place) => place.district === district.id).forEach((place) => {
    const button = h("button", "chip", place.name);
    button.type = "button";
    button.addEventListener("click", () => openPlace(place.id));
    groups.append(button);
  });
  body.append(groups);
  article.append(aside, body);
  return article;
}

function renderRoute() {
  const root = document.getElementById("marshrut");
  clear(root);
  root.append(
    h("p", "kicker", "Один спокойный каркас на 10 дней"),
    h("h2", "section-title", "Маршрут"),
    h("p", "section-note", guide.routeNote)
  );
  guide.route.forEach((day) => {
    const article = h("article", "day");
    article.dataset.day = String(day.day);
    article.append(h("div", "day-num", String(day.day).padStart(2, "0")));
    const body = h("div", null, "");
    body.append(h("h3", null, day.title), h("p", "meta", day.base), h("p", null, day.text));
    const button = h("button", "text-btn", "Показать день на карте");
    button.type = "button";
    button.addEventListener("click", () => showDay(day.day));
    body.append(button);
    article.append(body);
    root.append(article);
  });
}

const TOPIC_TITLES = ["Такси", "Транспорт", "Храмы и улица", "Еда и вода", "Связь и тишина", "Серфинг"];

function renderTopics() {
  const root = document.getElementById("temy");
  clear(root);
  root.append(h("h2", "section-title", "Темы"));
  const card = h("article", "prep-card");
  guide.practical.forEach((note, index) => {
    const details = document.createElement("details");
    details.className = "prep-guide";
    details.append(h("summary", null, TOPIC_TITLES[index] || note.title));
    if (note.lead) details.append(h("p", "guide-lead", note.lead));
    (note.paragraphs || []).forEach((paragraph) => details.append(h("p", "guide-line", paragraph)));
    if (note.items && note.items.length) {
      const list = document.createElement("ul");
      note.items.forEach((item) => list.append(h("li", null, item)));
      details.append(list);
    }
    card.append(details);
  });
  root.append(card);
}

function renderFooter() {
  const root = document.getElementById("footer");
  clear(root);
  root.hidden = true;
}

function render() {
  loadCustom();
  renderHero();
  renderPrep();
  renderTopics();
  renderMapHead();
  renderPlaceTools();
  renderDistricts();
  renderRoute();
  renderFooter();
  setupMap();
  sync();
  requestAnimationFrame(() => {
    map.invalidateSize();
    syncMarkers(true);
  });
  window.addEventListener("resize", () => map.invalidateSize());
}

function formatFx(code, value) {
  const digits = code === "IDR" && Math.abs(value) >= 1 ? 0 : 2;
  return new Intl.NumberFormat("ru-RU", {
    useGrouping: true,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value).replace(/[\u00a0\u202f\u2009]/g, " ");
}

function groupTyped(code, raw) {
  const negative = /^\s*-/.test(raw);
  const body = String(raw).replace(/\s/g, "").replace(/\./g, ",").replace("-", "");
  const comma = body.indexOf(",");
  const intDigits = (comma === -1 ? body : body.slice(0, comma)).replace(/\D/g, "");
  const grouped = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  let text = (negative ? "-" : "") + grouped;
  if (comma !== -1 && code !== "IDR") text += "," + body.slice(comma + 1).replace(/\D/g, "").slice(0, 2);
  return text;
}

function writeGrouped(input, code) {
  const caret = input.selectionStart ?? input.value.length;
  const digitsBefore = input.value.slice(0, caret).replace(/\D/g, "").length;
  const next = groupTyped(code, input.value);
  if (next === input.value) return;
  input.value = next;
  let seen = 0;
  let pos = 0;
  for (let i = 0; i < next.length; i++) {
    if (/\d/.test(next[i])) seen += 1;
    if (seen >= digitsBefore) {
      pos = i + 1;
      break;
    }
  }
  if (!digitsBefore) pos = next.startsWith("-") ? 1 : 0;
  input.setSelectionRange(pos, pos);
}

function readAmount(input) {
  const value = Number(String(input.value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(value) ? value : 0;
}

function setupConverter() {
  const left = document.getElementById("fx-left");
  const right = document.getElementById("fx-right");
  const leftCode = document.getElementById("fx-left-code");
  const rightCode = document.getElementById("fx-right-code");
  const swap = document.getElementById("fx-swap");
  const note = document.getElementById("fx-note");
  let rates = null;
  let writing = false;

  function convert(amount, from, to) {
    return amount * rates[from] / rates[to];
  }

  function paint(source) {
    if (!rates || writing) return;
    writing = true;
    const from = leftCode.value;
    const to = rightCode.value;
    if (source === "right") {
      writeGrouped(right, to);
      left.value = formatFx(from, convert(readAmount(right), to, from));
    } else {
      writeGrouped(left, from);
      right.value = formatFx(to, convert(readAmount(left), from, to));
    }
    writing = false;
  }

  left.addEventListener("input", () => paint("left"));
  right.addEventListener("input", () => paint("right"));
  leftCode.addEventListener("change", () => paint("left"));
  rightCode.addEventListener("change", () => paint("left"));
  swap.addEventListener("click", () => {
    const code = leftCode.value;
    const amount = left.value;
    leftCode.value = rightCode.value;
    left.value = right.value;
    rightCode.value = code;
    right.value = amount;
    paint("left");
  });

  fetch("https://www.cbr-xml-daily.ru/daily_json.js")
    .then((response) => {
      if (!response.ok) throw new Error("rate");
      return response.json();
    })
    .then((data) => {
      const unit = (code) => data.Valute[code].Value / data.Valute[code].Nominal;
      rates = { RUB: 1, USD: unit("USD"), IDR: unit("IDR") };
      const date = new Date(data.Date);
      const label = date.toLocaleDateString("ru-RU");
      note.replaceChildren(document.createTextNode(`Курс ЦБ на ${label}. `));
      const link = h("a", null, "Сверить на РБК");
      link.href = "https://cash.rbc.ru/converter.html";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      note.append(link);
      paint("left");
    })
    .catch(() => {
      note.textContent = "Курс не загрузился. Обновите страницу.";
    });
}

document.addEventListener("click", () => {
  categoryMenuOpen = false;
  const menu = document.querySelector(".multi-menu");
  const button = document.querySelector(".multi-button");
  if (menu) menu.hidden = true;
  if (button) button.setAttribute("aria-expanded", "false");
});

setupConverter();

fetch("data/guide.json?v=82")
  .then((response) => {
    if (!response.ok) throw new Error("guide.json");
    return response.json();
  })
  .then((data) => {
    guide = data;
    render();
  })
  .catch(() => {
    document.getElementById("hero").append(h("p", null, "Не удалось загрузить путеводитель. Обновите страницу."));
  });
