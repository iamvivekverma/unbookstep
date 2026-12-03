import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guards for the page layout rules that are easy to break without noticing.
 * They read the source files, so they are instant and need no browser.
 */
const root = join(__dirname, "..");
const css = readFileSync(join(root, "src", "app", "globals.css"), "utf8");
const navbar = readFileSync(join(root, "src", "components", "Navbar.tsx"), "utf8");

const cssVar = (name: string) => {
  const m = new RegExp(`${name}\\s*:\\s*(\\d+)px`).exec(css);
  assert.ok(m, `${name} is not defined in globals.css`);
  return Number(m![1]);
};
const navbarConst = (name: string) => {
  const m = new RegExp(`const ${name} = (\\d+);`).exec(navbar);
  assert.ok(m, `${name} not found in Navbar.tsx`);
  return Number(m![1]);
};

test("the shared navbar zone matches the navbar itself", () => {
  // Pinned panels and pages keep clear of --nav-reserve. If the navbar's size changes, this fails until they agree again.
  assert.equal(cssVar("--nav-h"), navbarConst("NAVBAR_H"));
  assert.equal(cssVar("--nav-reserve"), navbarConst("NAVBAR_H") + navbarConst("CARD_TOP"));
});

test("pinned and sticky UI is positioned from the navbar zone, not from a guess", () => {
  const rule = (selector: string) => {
    const i = css.indexOf(selector);
    assert.ok(i >= 0, `${selector} not found`);
    return css.slice(i, css.indexOf("}", i));
  };
  assert.match(rule(".sa-panel {"), /top: calc\(var\(--nav-reserve\)/, "the student panel must start below the navbar");
  assert.match(rule(".ax {"), /var\(--nav-reserve\)/, "the admin chat page must start below the navbar");
  assert.match(rule(".sy-nav{"), /var\(--nav-reserve\)/, "the syllabus sidebar must stick below the navbar");
  assert.match(rule(".admin-course-list { position: sticky"), /var\(--nav-reserve\)/);
  assert.doesNotMatch(rule(".admin-editor {"), /overflow:\s*hidden/, ".admin-editor must use overflow: clip so sticky toolbars keep working");
  assert.doesNotMatch(css, /\.sy-nav\{[^}]*top:\s*92px/, "no hand-guessed navbar offsets");
});

test("on a phone the student panel is a full sheet above the navbar", () => {
  const phone = css.slice(css.indexOf("@media (max-width: 720px) {\n  /* On a phone the assistant"));
  const panel = phone.slice(phone.indexOf(".sa-panel {"), phone.indexOf("}", phone.indexOf(".sa-panel {")));
  assert.match(panel, /inset: 0/);
  const z = Number(/z-index:\s*(\d+)/.exec(panel)?.[1]);
  const barZ = Math.max(...[...navbar.matchAll(/z-\[(9\d)\]/g)].map((m) => Number(m[1])));
  assert.ok(z > barZ, `sheet z-index ${z} must be above the navbar bar (${barZ})`);
});

test("the page is never turned into a scroll container, which would break position: sticky everywhere", () => {
  assert.doesNotMatch(css, /\nbody\s*\{\s*overflow-y:\s*auto/, "body { overflow-y: auto } makes sticky stop working");
  const body = css.slice(css.lastIndexOf("\nbody {\n  overflow-x"), css.indexOf("}", css.lastIndexOf("\nbody {\n  overflow-x")));
  assert.match(body, /overflow-x:\s*clip/, "sideways overflow on <body> must use clip, not hidden alone");
});

test("the admin area has no text smaller than 11px", () => {
  const start = css.indexOf(".admin-page");
  const end = css.indexOf("/* ===== Sign-in notice");
  const small = css.slice(start, end).match(/font-size:\s*(\d+(?:\.\d+)?)px/g) ?? [];
  const tooSmall = small.filter((s) => Number(/(\d+(?:\.\d+)?)/.exec(s)![1]) < 11);
  assert.deepEqual(tooSmall, []);
});
