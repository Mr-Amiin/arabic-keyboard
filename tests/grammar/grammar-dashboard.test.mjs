import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const lessons = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/arabic-grammar-review/grammar-drafts.json"), "utf8")).lessons;
const dash = fs.readFileSync(path.join(ROOT, "learn-arabic/index.html"), "utf8");
const app = fs.readFileSync(path.join(ROOT, "assets/js/learn/app.js"), "utf8");
const Journey = require(path.join(ROOT, "assets/js/learn/journey.js"));

test("static dashboard Browse all lessons includes the eight published grammar links", () => {
  assert.match(dash, /All 70 lesson pages across 6 categories/);
  assert.match(dash, /Grammar lessons \(8\)/);
  for (const lesson of lessons) assert.ok(dash.includes(`href="grammar/${lesson.slug}/"`), lesson.slug);
  const json = /<script type="application\/json" id="learnGrammarLinks">([^<]*)<\/script>/.exec(dash);
  assert.ok(json);
  assert.deepEqual(JSON.parse(json[1]), lessons.map((lesson) => ({ title: lesson.title, summary: lesson.summary, url: `/learn-arabic/grammar/${lesson.slug}/` })));
});

test("the #/journey view renders the generated grammar list as a separate browse-only library", () => {
  assert.ok(app.includes('getElementById("learnGrammarLinks")'));
  assert.match(app, /id="lxGrammarLibrary"/);
  assert.match(app, /do not affect your course progress or daily review/);
  assert.match(app, /typeof item\.url === "string"/);
});

test("grammar links do not add a journey stage or progress record", () => {
  assert.equal(Journey.STAGES.length, 8);
  assert.equal(Journey.STAGES.some((stage) => stage.id === "grammar"), false);
  const state = Journey.build({ lessonDone: () => false, unitDone: () => false, unit: () => null, srsEntry: () => null });
  assert.equal(state.stages.length, 8);
  assert.equal(state.stages.some((stage) => stage.id === "grammar"), false);
});
