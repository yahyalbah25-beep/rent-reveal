import t from "./fr.js";
import { submitReport, isDemo } from "./api.js";

const DISTRICTS = {
  tevragh_zeina: "Tevragh Zeina", ksar: "Ksar", sebkha: "Sebkha",
  teyarett: "Teyarett", dar_naim: "Dar Naim", toujounine: "Toujounine",
  arafat: "Arafat", el_mina: "El Mina", riyadh: "Riyadh",
};

const app = document.querySelector("#app");
const answer = {};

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
  app.replaceChildren(...(isDemo ? [el("p", t.demo, "badge")] : []), ...nodes);
}

function choose(heading, options, onPick, back, help = "", grid = "") {
  const list = el("div", "", `choices ${grid}`);
  for (const [value, label] of options) {
    list.append(button(label, () => onPick(value)));
  }
  show(
    button(`‹ ${t.back}`, back, "link"),
    el("h2", heading),
    ...(help ? [el("p", help, "help")] : []),
    list,
  );
}

function landing() {
  const board = el("div", "", "choices grid board");
  Object.values(DISTRICTS).forEach((name, i) => {
    const tile = el("span", name);
    tile.style.animationDelay = `${i * 0.3}s`;
    board.append(tile);
  });
  show(el("h1", t.headline), board, button(t.start, pickDistrict, "primary"));
}

function pickDistrict() {
  choose(t.district, Object.entries(DISTRICTS), (v) => {
    answer.district = v;
    pickType();
  }, landing, "", "grid");
}

function pickType() {
  choose(t.type, Object.entries(t.types), (v) => {
    answer.type = v;
    pickRange();
  }, pickDistrict);
}

function pickRange() {
  const options = t.ranges.map((label, i) => [i + 1, label]);
  choose(t.range, options, (v) => {
    answer.bracket = v;
    send();
  }, pickType, t.rangeHelp);
}

// The screen is replaced at once, so a double tap cannot send twice.
async function send() {
  show(el("p", t.loading));
  try {
    result(await submitReport(answer.district, answer.type, answer.bracket));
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
  row.append(el("span", label), el("strong", `${percent} %`), track);
  return row;
}

function result(r) {
  const note = r.level === "example"
    ? el("p", t.example, "badge")
    : el("p", t.basedOn.replace("{n}", r.total), "help");
  show(
    el("h2", `${DISTRICTS[answer.district]} · ${t.types[answer.type]}`),
    ...(r.level === "city" ? [el("p", t.cityWide, "help")] : []),
    bar(t.less, r.less, r.total),
    bar(t.same, r.same, r.total),
    bar(t.more, r.more, r.total),
    note,
    button(t.change, pickDistrict),
  );
}

landing();
