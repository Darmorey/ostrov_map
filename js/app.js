const CATEGORIES = [
  ["all", "Все"],
  ["see", "Смотреть"],
  ["eat", "Еда"],
  ["stay", "Жильё"],
  ["do", "Заняться"],
  ["practical", "Практика"]
];

const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);

const state = { district: "all", category: "all", day: null, activeId: null };
let guide = null;
let map = null;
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

function visiblePlaces() {
  return guide.places.filter((place) => {
    if (state.day != null) {
      const day = guide.route.find((item) => item.day === state.day);
      return day && day.placeIds.includes(place.id);
    }
    if (state.district !== "all" && place.district !== state.district) return false;
    if (state.category !== "all" && place.category !== state.category) return false;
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

function renderPrepDetails(section) {
  const details = document.createElement("details");
  details.append(h("summary", null, section.title), renderPrepList(section.items));
  if (section.links) {
    const links = h("p", null, "");
    section.links.forEach((link, linkIndex) => {
      if (linkIndex > 0) links.append(document.createTextNode(" · "));
      links.append(renderExternalLink(link.href, link.label));
    });
    details.append(links);
  }
  return details;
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
  guide.prep.forEach((section) => {
    grid.append(section.guides ? renderPrepCard(section) : renderPrepDetails(section));
  });
  root.append(grid);
}

function renderMapHead() {
  const root = document.getElementById("karta-head");
  clear(root);
  root.append(
    h("p", "kicker", "Метки открываются в Google Maps"),
    h("h2", "section-title", "Карта"),
    h("p", "section-note", "Точки — районы и известные места, не забронированное жильё. Нажмите строку или день маршрута: карта оставит только эти метки.")
  );
}

function renderFilters() {
  const root = document.getElementById("filters");
  clear(root);
  const label = h("label", "field", "Район");
  const select = document.createElement("select");
  select.id = "district-filter";
  [["all", "Весь остров"], ...guide.districts.map((item) => [item.id, item.name]), ["dps", "Аэропорт"]].forEach(([value, name]) => {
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

  CATEGORIES.forEach(([value, name]) => {
    const button = h("button", "chip", name);
    button.type = "button";
    button.setAttribute("aria-pressed", String(state.category === value));
    button.addEventListener("click", () => {
      state.category = value;
      state.day = null;
      sync();
    });
    root.append(button);
  });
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
    h("p", "popup-label", `${CATEGORY_LABEL[place.category]} · ${areaName(place.district)}`),
    h("p", "popup-title", place.name),
    h("p", "popup-note", place.note)
  );
  const link = h("a", "map-link", "Маршрут в Google Maps");
  link.href = googleUrl(place);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  wrap.append(link);
  return wrap;
}

function setupMap() {
  map = L.map("map", { scrollWheelZoom: true }).setView([-8.55, 115.2], 10);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);
  guide.places.forEach((place) => {
    const icon = L.divIcon({
      className: `pin ${place.category}`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
      popupAnchor: [0, -10]
    });
    const marker = L.marker([place.lat, place.lng], { icon, title: place.name });
    marker.bindPopup(popupNode(place));
    marker.on("click", () => {
      state.activeId = place.id;
      paintList();
    });
    markers.set(place.id, marker);
  });
}

function paintList() {
  const list = document.getElementById("place-list");
  clear(list);
  const places = visiblePlaces();
  if (!places.length) {
    list.append(h("p", "empty", "В этом сочетании фильтров меток нет."));
    return;
  }
  places.forEach((place) => {
    const button = h("button", `place${place.id === state.activeId ? " is-on" : ""}`);
    button.type = "button";
    const dot = h("span", `dot ${place.category}`);
    const text = h("span", null, "");
    text.append(h("strong", null, place.name), h("small", null, `${areaName(place.district)} · ${CATEGORY_LABEL[place.category]}`));
    button.append(dot, text);
    button.addEventListener("click", () => openPlace(place.id));
    list.append(button);
  });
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
  paintList();
  syncMarkers(fit);
  document.querySelectorAll(".day").forEach((node) => {
    node.classList.toggle("is-on", Number(node.dataset.day) === state.day);
  });
}

function openPlace(id) {
  state.activeId = id;
  state.day = null;
  state.district = "all";
  state.category = "all";
  sync({ fit: false });
  const marker = markers.get(id);
  map.setView(marker.getLatLng(), Math.max(map.getZoom(), 13));
  marker.openPopup();
  document.getElementById("karta").scrollIntoView({ behavior: "smooth", block: "start" });
}

function showDay(dayNumber) {
  state.day = dayNumber;
  state.district = "all";
  state.category = "all";
  state.activeId = null;
  sync();
  document.getElementById("karta").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderDistricts() {
  const root = document.getElementById("rayony");
  clear(root);
  root.append(
    h("p", "kicker", "Где жить и зачем туда ехать"),
    h("h2", "section-title", "Районы"),
    h("p", "section-note", "На первую поездку хватает двух или трёх баз. Километры на карте короткие, пробки на юге — нет: переезд легко занимает час и больше.")
  );
  guide.districts.forEach((district) => {
    const article = h("article", "district");
    const aside = h("div", null, "");
    aside.append(h("h3", null, district.name), h("p", "meta", district.nights));
    const body = h("div", null, "");
    body.append(h("p", null, district.summary));
    const stay = document.createElement("ul");
    district.stay.forEach((item) => stay.append(h("li", null, item)));
    body.append(stay, h("p", "watchout", district.watchout));
    const groups = h("div", "place-groups");
    guide.places.filter((place) => place.district === district.id).forEach((place) => {
      const button = h("button", "chip", place.name);
      button.type = "button";
      button.addEventListener("click", () => openPlace(place.id));
      groups.append(button);
    });
    body.append(groups);
    article.append(aside, body);
    root.append(article);
  });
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

function renderPractical() {
  const root = document.getElementById("na-meste");
  clear(root);
  root.append(
    h("p", "kicker", "Такси, байк, храмы"),
    h("h2", "section-title", "На месте"),
    h("p", "section-note", "Это правила, которые повторяются в каждом районе. В карточках районов они второй раз не расписаны.")
  );
  const grid = h("div", "notes");
  guide.practical.forEach((note) => {
    const card = h("article", "note");
    card.append(h("h3", null, note.title));
    note.paragraphs.forEach((paragraph) => card.append(h("p", null, paragraph)));
    grid.append(card);
  });
  root.append(grid);
}

function renderFooter() {
  const root = document.getElementById("footer");
  clear(root);
  const wrap = h("div", "wrap");
  wrap.append(
    h("p", null, "Тексты и метки лежат в data/guide.json. Новое место — одна запись с координатами, и оно появляется в списке и на карте."),
    h("p", null, "Сверено в ноябре 2026. Перед оплатой визы и сбора откройте официальную страницу ещё раз: суммы иногда меняют.")
  );
  const list = h("ul", "source-list");
  guide.sources.forEach((source) => {
    const item = document.createElement("li");
    const link = h("a", null, source.name);
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    item.append(link);
    list.append(item);
  });
  wrap.append(list);
  root.append(wrap);
}

function render() {
  renderHero();
  renderPrep();
  renderMapHead();
  renderDistricts();
  renderRoute();
  renderPractical();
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
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value);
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
      left.value = formatFx(from, convert(readAmount(right), to, from));
    } else {
      right.value = formatFx(to, convert(readAmount(left), from, to));
    }
    writing = false;
  }

  left.addEventListener("input", () => paint("left"));
  right.addEventListener("input", () => paint("right"));
  leftCode.addEventListener("change", () => paint("left"));
  rightCode.addEventListener("change", () => paint("left"));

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

setupConverter();

fetch("data/guide.json?v=17")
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
