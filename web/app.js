import en from "./en.js";
import fr from "./fr.js";
import ar from "./ar.js";
import { submitReport, getSummary, getCount, isDemo } from "./api.js";

const LANGS = { en, fr, ar };

// Saved choice first, then the phone's language, then English.
let lang = localStorage.getItem("lang");
if (!LANGS[lang]) {
  const phone = (globalThis.navigator?.language || "").slice(0, 2);
  lang = LANGS[phone] ? phone : "en";
}
let t = LANGS[lang];

// District codes as stored in the database, with each one's size on the
// landing map: Tevragh Zeina at the top of the pyramid.
const DISTRICTS = {
  tevragh_zeina: 92, ksar: 76, teyarett: 70,
  sebkha: 60, el_mina: 55, dar_naim: 50,
  toujounine: 40, arafat: 36, riyadh: 32,
};

// Rough position of each district on the landing map (viewBox 300 x 260,
// north up, Atlantic coast on the left). Not survey-accurate.
const MAP = {
  tevragh_zeina: [98, 90], teyarett: [134, 42], dar_naim: [206, 58],
  ksar: [154, 108], toujounine: [250, 118], sebkha: [88, 156],
  el_mina: [106, 208], arafat: [170, 172], riyadh: [182, 230],
};
const LINKS = [
  ["tevragh_zeina", "ksar"], ["teyarett", "tevragh_zeina"], ["ksar", "dar_naim"],
  ["ksar", "toujounine"], ["ksar", "arafat"], ["tevragh_zeina", "sebkha"],
  ["sebkha", "el_mina"], ["arafat", "el_mina"], ["arafat", "riyadh"],
];
const COAST = "M58,0 C48,60 44,120 52,180 S66,250 70,260";

// Range limits in MRU (new ouguiya), 6 ranges per home type.
// Apartments average about 10 000 MRU (100 000 old); Tevragh Zeina houses
// reach about 20 000 MRU (200 000 old). Room limits are a guess.
const RANGES = {
  room: [2000, 3000, 4000, 5000, 6000],
  apartment: [6000, 8000, 10000, 12000, 15000],
  house: [8000, 11000, 14000, 17000, 20000],
};

function money(n) {
  return n.toLocaleString(t.locale);
}

// Returns [new ouguiya text, old ouguiya text] for range 1..6.
function rangeLabel(type, bracket) {
  const limits = RANGES[type];
  const text = (scale, unit) => {
    const a = limits[bracket - 2], b = limits[bracket - 1];
    const words = bracket === 1 ? t.under : bracket === 6 ? t.over : t.between;
    return words.replace("{a}", money((a ?? b) * scale))
      .replace("{b}", money((b ?? 0) * scale)).replace("{u}", unit);
  };
  return [text(1, t.newUnit), text(10, t.oldUnit)];
}

const app = document.querySelector("#app");
const answer = {};
let redraw = landing; // draws the current screen again after a language change

function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = t.dir;
}

function setLang(code) {
  lang = code;
  t = LANGS[code];
  localStorage.setItem("lang", code);
  applyLang();
  redraw();
}

function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function button(text, onClick, className = "") {
  const node = el("button", text, className);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

function show(...nodes) {
  const top = el("div", "", "top");
  const switcher = el("div", "", "langs");
  for (const code of Object.keys(LANGS)) {
    const node = button(LANGS[code].name, () => setLang(code));
    node.lang = code;
    node.setAttribute("aria-pressed", String(code === lang));
    switcher.append(node);
  }
  top.append(el("span", "🏠 Rent Reveal", "brand"), switcher);
  app.replaceChildren(top, ...(isDemo ? [el("p", t.demo, "badge")] : []), ...nodes);
  globalThis.scrollTo?.(0, 0);
}

// Filled in when the number arrives; stays empty if the request fails.
function counter() {
  const node = el("p", "", "counter");
  getCount()
    .then((n) => { node.textContent = t.count.replace("{n}", n); })
    .catch(() => {});
  return node;
}

// Back link, "Step n of 3" and a three-part progress bar.
function progress(step, back) {
  const nav = el("div", "", "nav");
  nav.append(button(t.back, back, "link"), el("span", t.step.replace("{n}", step), "stepno"));
  const bar = el("div", "", "steps");
  for (let i = 1; i <= 3; i++) bar.append(el("span", "", i <= step ? "done" : ""));
  return [nav, bar];
}

function choose({ step, heading, options, onPick, back, help = "", grid = "", extra = [] }) {
  const list = el("div", "", `choices ${grid}`);
  for (const [value, label] of options) {
    const [main, small] = [].concat(label);
    const node = button(main, () => onPick(value));
    if (small) node.append(el("small", small));
    list.append(node);
  }
  show(
    ...progress(step, back),
    el("h2", heading),
    ...(help ? [el("p", help, "help")] : []),
    list,
    ...extra,
  );
}

// Landing map: glowing districts, flowing links, a radar sweep (CSS) and
// random pings. The pings are decoration, not live data.
function cityMap() {
  const wrap = el("div", "", "map");
  const links = LINKS.map(([a, b], i) => {
    const [x1, y1] = MAP[a], [x2, y2] = MAP[b];
    const bend = `${(x1 + x2) / 2},${(y1 + y2) / 2 - 18}`;
    return `<path class="link" style="animation-delay:${i * -0.6}s" d="M${x1},${y1} Q${bend} ${x2},${y2}"/>`;
  }).join("");
  const nodes = Object.entries(MAP).map(([code, [x, y]], i) => {
    const r = 3 + DISTRICTS[code] / 25;
    const top = code === "tevragh_zeina" ? " top" : "";
    return `<g class="node${top}" transform="translate(${x} ${y})" style="--delay:${(i * -0.37).toFixed(2)}s">
      <circle class="halo" r="${r * 3.2}"/><circle class="ring" r="${r}"/>
      <circle class="core" r="${(r * 0.6).toFixed(1)}"/>
      <text y="${(r + 12).toFixed(1)}">${t.districts[code]}</text></g>`;
  }).join("");
  wrap.innerHTML = `<svg viewBox="0 0 300 260" role="img" aria-label="${t.mapLabel}">
    <defs>
      <pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r=".8"/></pattern>
      <radialGradient id="glow"><stop offset="0" stop-color="#00a95c" stop-opacity=".5"/><stop offset="1" stop-color="#00a95c" stop-opacity="0"/></radialGradient>
      <radialGradient id="glow-top"><stop offset="0" stop-color="#e3b341" stop-opacity=".55"/><stop offset="1" stop-color="#e3b341" stop-opacity="0"/></radialGradient>
    </defs>
    <path class="ocean" d="M0,0 H58 C48,60 44,120 52,180 S66,250 70,260 H0 Z"/>
    <path class="land" d="${COAST} H300 V0 Z"/>
    <path class="coast" d="${COAST}"/>
    <text class="ocean-label" transform="translate(28 130) rotate(-90)">${t.ocean}</text>
    ${links}${nodes}<g class="pings"></g>
  </svg>`;

  const layer = wrap.querySelector?.(".pings");
  const calm = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (layer && !calm) {
    const codes = Object.keys(MAP);
    const timer = setInterval(() => {
      if (!wrap.isConnected) return clearInterval(timer); // left the landing
      const [x, y] = MAP[codes[Math.floor(Math.random() * codes.length)]];
      const ping = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      ping.setAttribute("cx", (x + Math.random() * 16 - 8).toFixed(1));
      ping.setAttribute("cy", (y + Math.random() * 16 - 8).toFixed(1));
      ping.setAttribute("r", "2");
      ping.setAttribute("class", "ping");
      ping.addEventListener("animationend", () => ping.remove());
      layer.append(ping);
    }, 650);
  }
  return wrap;
}

function landing() {
  redraw = landing;
  show(
    el("h1", t.headline),
    el("p", t.lede, "lede"),
    cityMap(),
    button(t.start, pickDistrict, "primary"),
    counter(),
  );
}

function pickDistrict() {
  redraw = pickDistrict;
  choose({
    step: 1,
    heading: t.district,
    options: Object.keys(DISTRICTS).map((code) => [code, t.districts[code]]),
    onPick: (v) => { answer.district = v; pickType(); },
    back: landing,
    grid: "grid",
  });
}

function pickType() {
  redraw = pickType;
  choose({
    step: 2,
    heading: t.type,
    options: Object.entries(t.types),
    onPick: (v) => { answer.type = v; pickRange(); },
    back: pickDistrict,
  });
}

function pickRange(guess = false) {
  redraw = () => pickRange(guess);
  choose({
    step: 3,
    heading: guess ? t.guessRange : t.range,
    help: guess ? t.guessNote : t.rangeHelp,
    options: [1, 2, 3, 4, 5, 6].map((b) => [b, rangeLabel(answer.type, b)]),
    onPick: (v) => { answer.bracket = v; answer.guess = guess; send(); },
    back: guess ? () => pickRange() : pickType,
    extra: guess ? [] : [button(t.guess, () => pickRange(true), "secondary")],
  });
}

// The screen is replaced at once, so a double tap cannot send twice.
async function send() {
  show(el("p", t.loading, "help"));
  try {
    const request = answer.guess ? getSummary : submitReport;
    result(await request(answer.district, answer.type, answer.bracket));
  } catch (error) {
    if (error.message === "too_many_changes") {
      show(el("p", t.tooMany), button(t.back, landing, "secondary"));
    } else {
      show(el("p", t.error), button(t.retry, send, "primary"));
    }
  }
}

function result(r) {
  redraw = () => result(r);
  const percent = (n) => (r.total ? Math.round((n / r.total) * 100) : 0);
  const parts = [
    ["less", answer.guess ? t.guessLess : t.less, r.less],
    ["same", answer.guess ? t.guessSame : t.same, r.same],
    ["more", answer.guess ? t.guessMore : t.more, r.more],
  ];

  // One bar split in three, then a legend that carries the same numbers in words.
  const stack = el("div", "", "stack");
  stack.setAttribute("aria-hidden", "true");
  const legend = el("ul", "", "legend");
  for (const [key, label, n] of parts) {
    const part = el("span", "", key);
    part.style.width = `${percent(n)}%`;
    stack.append(part);
    const row = el("li", "", key);
    row.append(el("span", label), el("strong", t.percent.replace("{n}", percent(n))));
    legend.append(row);
  }

  const card = el("section", "", "card");
  card.append(
    el("p", t.typeRange.replace("{type}", t.types[answer.type])
      .replace("{range}", rangeLabel(answer.type, answer.bracket)[0]), "help"),
    el("h2", t.districts[answer.district]),
    stack,
    legend,
    r.level === "example"
      ? el("p", t.example, "badge")
      : el("p", t.basedOn.replace("{n}", r.total), "help"),
    ...(r.level === "city" ? [el("p", t.cityWide, "help")] : []),
    ...(answer.guess ? [el("p", t.guessNote, "help")] : []),
  );
  show(card, counter(), button(answer.guess ? t.back : t.change, pickDistrict, "secondary"));
}

applyLang();
landing();
