// The canonical drafts file is the ONLY source of the grammar lessons. These tests prove that the Node-side catalogue is exactly that file,
// that no lesson data is duplicated in any other source file, and that the file loading happens only in Node, never in a browser.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { ROOT, G, learn } from "./fixtures.mjs";

const DRAFTS = "docs/arabic-grammar-review/grammar-drafts.json";
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const bundle = JSON.parse(read(DRAFTS));
const walk = (dir, accept, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, accept, out); else if (accept(p)) out.push(p);
  }
  return out;
};
const EXPECTED = [
  ["gram-article", "definite-article-sun-moon-letters", "Definite article: sun and moon letters"],
  ["gram-nominal", "nominal-sentences-pronouns", "Pronouns and nominal sentences"],
  ["gram-gender", "masculine-feminine-gender", "Masculine and feminine forms"],
  ["gram-adjectives", "adjective-agreement", "Adjective agreement"],
  ["gram-possession", "possessive-idafa", "Possessive constructions (الإضافة)"],
  ["gram-questions", "arabic-question-words", "Arabic question words"],
  ["gram-present", "present-tense-verbs", "Present-tense verbs"],
  ["gram-negation", "negation-prepositions", "Basic negation and prepositions"]
];

test("the catalogue is exactly the eight lessons of the drafts file, all valid", () => {
  assert.equal(bundle.status, "PUBLISHED");
  assert.equal(bundle.lessons.length, 8);
  assert.deepEqual(bundle.lessons.map((l) => [l.id, l.slug, l.title]), EXPECTED);
  assert.deepEqual(G.RAW, bundle.lessons, "grammar.js hands out the drafts file's lessons unchanged");
  assert.deepEqual(G.LESSONS, bundle.lessons);
  assert.deepEqual(G.ERRORS, []);
  assert.deepEqual(G.validateCatalogue(G.RAW), { ok: true, errors: [] });
  for (const l of G.LESSONS) { assert.deepEqual(G.validateLesson(l), { ok: true, errors: [] }, l.id); assert.equal(G.byId[l.id], l); assert.equal(G.bySlug[l.slug], l); }
  assert.deepEqual(Object.keys(G.byId).sort(), EXPECTED.map(([id]) => id).sort());
  for (const l of G.LESSONS) assert.deepEqual(Object.keys(l).filter((k) => ![...G.SCHEMA.lesson.required, ...G.SCHEMA.lesson.optional].includes(k)), [], l.id + ": nothing the schema does not define");
});

test("no lesson data is duplicated in another source file", () => {
  const files = [...walk(path.join(ROOT, "assets"), (p) => /\.(js|mjs|css|json)$/.test(p)), ...walk(path.join(ROOT, "scripts"), (p) => /\.(mjs|js|py|json)$/.test(p)), path.join(ROOT, "sw.js"), path.join(ROOT, "manifest.json")].filter((f) => fs.existsSync(f));
  assert.ok(files.length > 20);
  const needles = bundle.lessons.flatMap((l) => [l.id, l.slug, l.title, l.summary, l.examples[0].ar, l.examples[1].en, l.check[0].prompt, l.explanation[0].text.slice(0, 60)]);
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8").normalize("NFC");
    for (const n of needles) assert.ok(!text.includes(n.normalize("NFC")), `${path.relative(ROOT, f)} contains lesson data: ${n.slice(0, 50)}`);
  }
  assert.doesNotMatch(read("assets/js/learn/grammar.js"), /const RAW = \[\s*\{/, "grammar.js holds no lesson literal");
  assert.doesNotMatch(read("assets/js/learn/grammar.js"), /catalogue:start|gram-article/);
});

test("the file loading is Node-only: the browser branch gets an empty catalogue and cannot read files", () => {
  const src = read("assets/js/learn/grammar.js");
  const nodeBranch = src.slice(src.indexOf('if (typeof module === "object" && module.exports) {'), src.indexOf("} else root.LearnGrammar"));
  assert.ok(nodeBranch.includes('require("fs")') && nodeBranch.includes("grammar-drafts.json") && nodeBranch.includes("readFileSync"));
  assert.equal((src.match(/require\("fs"\)/g) || []).length, 1, "file access appears once, inside the Node branch");
  assert.equal((src.match(/readFileSync/g) || []).length, 1);
  assert.equal((src.match(/__dirname/g) || []).length, 1);
  // run the real source the way a browser does: no module, no require, no process
  const win = { LearnVocab: learn("vocab-data.js") };
  const ctx = { self: win };
  vm.runInNewContext(src, ctx);
  assert.equal(typeof ctx.require, "undefined"); assert.equal(typeof ctx.process, "undefined");
  assert.deepEqual(JSON.parse(JSON.stringify([win.LearnGrammar.RAW, win.LearnGrammar.LESSONS, win.LearnGrammar.ERRORS])), [[], [], []]);   // JSON round-trip: arrays made inside the vm belong to another realm
  assert.equal(typeof win.LearnGrammar.validateLesson, "function"); assert.equal(typeof win.LearnGrammar.validateCatalogue, "function");
  assert.equal(win.LearnGrammar.validateCatalogue(bundle.lessons).ok, true, "the validators still work in a browser");
});

test("the browser registry is unchanged: without grammar.js urls.js still lists exactly the 62 original lessons", () => {
  const win = { LearnData: learn("data.js"), LearnVocab: learn("vocab-data.js"), LearnConversations: learn("conversations.js"), LearnReading: learn("reading.js") };
  vm.runInNewContext(read("assets/js/learn/urls.js"), { self: win });
  assert.equal(win.LearnUrls.entries.length, 62);
  assert.equal(win.LearnUrls.pathFor("grammar/gram-article"), null);
  assert.equal(learn("urls.js").entries.length, 70, "the Node registry (the generator and the tests) has the eight grammar entries");
});

test("no page and no service worker loads grammar.js or the drafts file", () => {
  const pages = walk(ROOT, (p) => p.endsWith(".html") && !p.includes(`${path.sep}tests${path.sep}`) && !p.includes(`${path.sep}docs${path.sep}`) && !p.includes(`${path.sep}.build-output${path.sep}`));
  assert.ok(pages.length > 70);
  for (const f of pages) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /grammar\.js|grammar-drafts/, path.relative(ROOT, f));
  assert.doesNotMatch(read("sw.js"), /grammar/i);
});

test("a missing or broken drafts file stops the module from loading, with a clear error and no silent empty catalogue", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "grammar-src-"));
  try {
    fs.mkdirSync(path.join(dir, "assets/js/learn"), { recursive: true });
    for (const f of ["grammar.js", "vocab-data.js"]) fs.copyFileSync(path.join(ROOT, "assets/js/learn", f), path.join(dir, "assets/js/learn", f));
    const load = () => spawnSync(process.execPath, ["-e", `require(${JSON.stringify(path.join(dir, "assets/js/learn/grammar.js"))})`], { encoding: "utf8" });
    let r = load();
    assert.notEqual(r.status, 0); assert.match(r.stderr, /Cannot load the grammar drafts/);
    fs.mkdirSync(path.join(dir, "docs/arabic-grammar-review"), { recursive: true });
    fs.writeFileSync(path.join(dir, "docs/arabic-grammar-review/grammar-drafts.json"), "{ not json");
    r = load();
    assert.notEqual(r.status, 0); assert.match(r.stderr, /Cannot load the grammar drafts/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
