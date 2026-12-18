import { svgEl } from "../utils/dom.js";

export function iconTicket(size = 18) {
  return svgEl(
    "0 0 24 24",
    [
      { tag: "path", attrs: { d: "M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" } },
      { tag: "path", attrs: { d: "M13 5v2M13 17v2M13 11v2" } },
    ],
    { width: size, height: size }
  );
}

export function iconCalendar(size = 16) {
  return svgEl(
    "0 0 24 24",
    [
      { tag: "rect", attrs: { x: "3", y: "4", width: "18", height: "18", rx: "2" } },
      { tag: "path", attrs: { d: "M16 2v4M8 2v4M3 10h18" } },
    ],
    { width: size, height: size }
  );
}

export function iconMapPin(size = 16) {
  return svgEl(
    "0 0 24 24",
    [
      { tag: "path", attrs: { d: "M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" } },
      { tag: "circle", attrs: { cx: "12", cy: "10", r: "3" } },
    ],
    { width: size, height: size }
  );
}

export function iconClock(size = 16) {
  return svgEl(
    "0 0 24 24",
    [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "10" } },
      { tag: "path", attrs: { d: "M12 6v6l4 2" } },
    ],
    { width: size, height: size }
  );
}

export function iconCheck(size = 16) {
  return svgEl(
    "0 0 24 24",
    [{ tag: "path", attrs: { d: "M20 6 9 17l-5-5" } }],
    { width: size, height: size }
  );
}

export function iconAlert(size = 16) {
  return svgEl(
    "0 0 24 24",
    [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "10" } },
      { tag: "path", attrs: { d: "M12 8v4M12 16h.01" } },
    ],
    { width: size, height: size }
  );
}

export function iconClose(size = 16) {
  return svgEl(
    "0 0 24 24",
    [{ tag: "path", attrs: { d: "M18 6 6 18M6 6l12 12" } }],
    { width: size, height: size }
  );
}

export function iconRefresh(size = 16) {
  return svgEl(
    "0 0 24 24",
    [
      { tag: "path", attrs: { d: "M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" } },
      { tag: "path", attrs: { d: "M3 3v5h5" } },
      { tag: "path", attrs: { d: "M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" } },
      { tag: "path", attrs: { d: "M16 16h5v5" } },
    ],
    { width: size, height: size }
  );
}

export function iconLock(size = 16) {
  return svgEl(
    "0 0 24 24",
    [
      { tag: "rect", attrs: { x: "3", y: "11", width: "18", height: "11", rx: "2" } },
      { tag: "path", attrs: { d: "M7 11V7a5 5 0 0 1 10 0v4" } },
    ],
    { width: size, height: size }
  );
}
