import en from "./en.js";
import fr from "./fr.js";
import { submitReport, getSummary, getCount, isDemo } from "./api.js";

const LANGS = { en, fr };

// Saved choice first, then the phone's language, then English.
let lang = localStorage.getItem("lang");
if (!LANGS[lang]) lang = navigator.language?.startsWith("fr") ? "fr" : "en";
let t = LANGS[lang];

const DISTRICTS = {
  tevragh_zeina: "Tevragh Zeina", ksar: "Ksar", sebkha: "Sebkha",
  teyarett: "Teyarett", dar_naim: "Dar Naim", toujounine: "Toujounine",
  arafat: "Arafat", el_mina: "El Mina", riyadh: "Riyadh",
};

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

function setLang(code) {
  lang = code;
  t = LANGS[code];
  localStorage.setItem("lang", code);
  document.documentElement.lang = code;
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
  const switcher = el("div", "", "langs");
  for (const code of Object.keys(LANGS)) {
    const node = button(LANGS[code].name, () => setLang(code));
    node.setAttribute("aria-pressed", String(code === lang));
    switcher.append(node);
  }
  app.replaceChildren(switcher, ...(isDemo ? [el("p", t.demo, "badge")] : []), ...nodes);
}

// Filled in when the number arrives; stays empty if the request fails.
function counter() {
  const node = el("p", "", "help");
  getCount()
    .then((n) => { node.textContent = t.count.replace("{n}", n); })
    .catch(() => {});
  return node;
}

function choose(heading, options, onPick, back, help = "", grid = "", extra = []) {
  const list = el("div", "", `choices ${grid}`);
  for (const [value, label] of options) {
    const [main, small] = [].concat(label);
    const node = button(main, () => onPick(value));
    if (small) node.append(el("small", small));
    list.append(node);
  }
  show(
    button(`‹ ${t.back}`, back, "link"),
    el("h2", heading),
    ...(help ? [el("p", help, "help")] : []),
    list,
    ...extra,
  );
}

function landing() {
  redraw = landing;
  const board = el("div", "", "choices grid board");
  Object.values(DISTRICTS).forEach((name, i) => {
    const tile = el("span", name);
    tile.style.animationDelay = `${i * 0.3}s`;
    board.append(tile);
  });
  show(el("h1", t.headline), board, button(t.start, pickDistrict, "primary"), counter());
}

function pickDistrict() {
  redraw = pickDistrict;
  choose(t.district, Object.entries(DISTRICTS), (v) => {
    answer.district = v;
    pickType();
  }, landing, "", "grid");
}

function pickType() {
  redraw = pickType;
  choose(t.type, Object.entries(t.types), (v) => {
    answer.type = v;
    pickRange();
  }, pickDistrict);
}

function pickRange(guess = false) {
  redraw = () => pickRange(guess);
  const options = [1, 2, 3, 4, 5, 6].map((b) => [b, rangeLabel(answer.type, b)]);
  choose(guess ? t.guessRange : t.range, options, (v) => {
    answer.bracket = v;
    answer.guess = guess;
    send();
  }, guess ? () => pickRange() : pickType, guess ? t.guessNote : t.rangeHelp, "",
  guess ? [] : [button(t.guess, () => pickRange(true))]);
}

// The screen is replaced at once, so a double tap cannot send twice.
async function send() {
  show(el("p", t.loading));
  try {
    const request = answer.guess ? getSummary : submitReport;
    result(await request(answer.district, answer.type, answer.bracket));
  } catch (error) {
    if (error.message === "too_many_changes") {
      show(el("p", t.tooMany), button(t.back, landing));
    } else {
      show(el("p", t.error), button(t.retry, send, "primary"));
    }
  }
}

function bar(label, count, total) {
  const percent = total ? Math.round((count / total) * 100) : 0;
  const row = el("div", "", "bar");
  const fill = el("div", "", "fill");
  fill.style.width = `${percent}%`;
  const track = el("div", "", "track");
  track.append(fill);
  row.append(el("span", label), el("strong", t.percent.replace("{n}", percent)), track);
  return row;
}

function result(r) {
  redraw = () => result(r);
  const note = r.level === "example"
    ? el("p", t.example, "badge")
    : el("p", t.basedOn.replace("{n}", r.total), "help");
  show(
    el("h2", `${DISTRICTS[answer.district]} · ${t.types[answer.type]}`),
    el("p", rangeLabel(answer.type, answer.bracket)[0], "help"),
    ...(r.level === "city" ? [el("p", t.cityWide, "help")] : []),
    bar(answer.guess ? t.guessLess : t.less, r.less, r.total),
    bar(answer.guess ? t.guessSame : t.same, r.same, r.total),
    bar(answer.guess ? t.guessMore : t.more, r.more, r.total),
    note,
    ...(answer.guess ? [el("p", t.guessNote, "help")] : []),
    counter(),
    button(answer.guess ? t.back : t.change, pickDistrict),
  );
}

document.documentElement.lang = lang;
landing();
