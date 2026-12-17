import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const drafts = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/arabic-grammar-review/grammar-drafts.json"), "utf8"));
const generator = fs.readFileSync(path.join(ROOT, "scripts/build-learn-pages.mjs"), "utf8");
const runtime = fs.readFileSync(path.join(ROOT, "assets/js/grammar-check.js"), "utf8");
const learnCss = fs.readFileSync(path.join(ROOT, "assets/css/learn.css"), "utf8");
const globalCss = fs.readFileSync(path.join(ROOT, "assets/css/styles.css"), "utf8");

test("the published catalogue still contains exactly 66 four-choice grammar questions", () => {
  assert.equal(drafts.lessons.length, 8);
  assert.equal(drafts.lessons.reduce((sum, lesson) => sum + lesson.check.length, 0), 66);
  for (const lesson of drafts.lessons) {
    for (const [index, question] of lesson.check.entries()) {
      assert.equal(question.choices.length, 4, `${lesson.slug} question ${index + 1}`);
      assert.ok(Number.isInteger(question.answerIndex));
      assert.ok(question.answerIndex >= 0 && question.answerIndex < 4);
      assert.ok(question.prompt.trim());
      assert.ok(question.explain.trim());
    }
  }
});

test("the generator retains static fallbacks and emits validated question metadata", () => {
  assert.match(generator, /data-gcheck-question/);
  assert.match(generator, /data-gcheck-prompt/);
  assert.match(generator, /data-answer-index="\$\{k\.answerIndex\}"/);
  assert.match(generator, /data-gcheck-fallback-choices/);
  assert.match(generator, /data-gcheck-fallback-answer/);
  assert.match(generator, /<summary>Show the answer<\/summary>/);
  assert.match(generator, /data-gcheck-tools/);
  assert.match(generator, /data-gcheck-reset/);
});

test("only standalone grammar pages load the independent grammar-check script", () => {
  assert.match(generator, /assets\/js\/grammar-check\.js/);
  assert.match(generator, /const isGrammar = e\.kind === "grammar"/);
  assert.match(generator, /if \(isGrammar &&/);
  assert.doesNotMatch(generator, /assets\/js\/learn\/grammar-check\.js/);
});

test("the runtime clones existing choice DOM and validates the static answer before hiding fallback", () => {
  assert.match(runtime, /cloneNode\(true\)/);
  assert.match(runtime, /directChild\(question, "p\[data-gcheck-prompt\]"\)/);
  assert.match(runtime, /rawAnswerIndex === null/);
  assert.match(runtime, /Number\.isInteger\(answerIndex\)/);
  assert.match(runtime, /normalize\(staticAnswer\.textContent\) !== normalize\(choiceItems\[answerIndex\]\.textContent\)/);
  assert.match(runtime, /correctMarkup/);
  assert.match(runtime, /aria-describedby/);
  assert.match(runtime, /aria-labelledby/);
  assert.match(runtime, /options\.setAttribute\("role", "group"\)/);
  assert.match(runtime, /document\.createElement\("div"\)/);
  assert.match(runtime, /fallbackChoices\.hidden = true/);
  assert.match(runtime, /fallbackAnswer\.hidden = true/);
});

test("every generated grammar page keeps its own fallback and loads one standalone controller", () => {
  for (const lesson of drafts.lessons) {
    const file = path.join(ROOT, "learn-arabic", "grammar", lesson.slug, "index.html");
    const html = fs.readFileSync(file, "utf8");
    const rows = [...html.matchAll(/<li data-gcheck-question data-answer-index="(\d+)" data-question-index="(\d+)">/g)];
    assert.equal(rows.length, lesson.check.length, lesson.slug);
    assert.equal((html.match(/<p class="lx-q" data-gcheck-prompt>/g) || []).length, lesson.check.length, lesson.slug);
    assert.deepEqual(rows.map((row) => Number(row[1])), lesson.check.map((question) => question.answerIndex), lesson.slug);
    assert.equal((html.match(/data-gcheck-fallback-choices/g) || []).length, lesson.check.length, lesson.slug);
    assert.equal((html.match(/data-gcheck-fallback-answer/g) || []).length, lesson.check.length, lesson.slug);
    assert.equal((html.match(/src="\.\.\/\.\.\/\.\.\/assets\/js\/grammar-check\.js" defer/g) || []).length, 1, lesson.slug);
    assert.doesNotMatch(html, /<script src="[^"]*assets\/js\/learn\//, lesson.slug);
  }
});

test("the runtime provides feedback, score, retry, reset and focus restoration", () => {
  for (const pattern of [
    /aria-live", "polite"/,
    /✓ Correct\./,
    /✗ Not quite\./,
    /Score: \$\{correct\} correct out of \$\{attempted\} attempted\./,
    /data-gcheck-retry/,
    /data-gcheck-reset/,
    /record\.attempted = false/,
    /record\.retry\.focus\(\)/,
    /\.focus\(\)/,
    /aria-pressed/,
    /button\.disabled = true/
  ]) assert.match(runtime, pattern);
});

test("the runtime does not use browser storage, cookies, timers, analytics or network APIs", () => {
  assert.doesNotMatch(runtime, /\b(?:localStorage|sessionStorage|indexedDB|document\.cookie|fetch|XMLHttpRequest|sendBeacon|navigator\.sendBeacon|setTimeout|setInterval|dataLayer|gtag)\b/);
});

test("interactive controls reuse existing touch-target and keyboard-focus styles", () => {
  assert.match(learnCss, /\.lx-opt\s*\{[^}]*min-height:\s*60px/);
  assert.match(learnCss, /\.lx-opts\s*\{[^}]*display:\s*grid/);
  assert.match(learnCss, /\.lx-btn\s*\{[^}]*min-height:\s*44px/);
  assert.match(globalCss, /:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--gold\)/);
});
