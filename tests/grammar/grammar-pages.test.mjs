// Tests of the eight GENERATED grammar lesson pages as they exist on disk. They are public, indexable lessons listed in the sitemap, with no
// draft or review wording for learners, no claim of teacher approval, and no Learn application.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, G, learn } from "./fixtures.mjs";

const SITE = "https://www.arabic-keyboard.live";
const INTERNAL = /\bdraft\b|unreviewed|awaiting (qualified )?(arabic )?teacher|teacher review|noindex/i;
const drafts = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/arabic-grammar-review/grammar-drafts.json"), "utf8")).lessons;
const U = learn("urls.js");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const pageOf = (l) => read(`learn-arabic/grammar/${l.slug}/index.html`);
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const articleOf = (html) => html.slice(html.indexOf('<div id="learnApp"'), html.indexOf('<div class="lx lx-after"'));
const bodyText = (html) => decode(articleOf(html).replace(/<[^>]+>/g, "")).replace(/\s+/g, " ");
const has = (text, needle) => text.includes(needle.replace(/\s+/g, " "));
const stripMarks = (s) => s.replace(/[\u064B-\u0652\u0670]/g, "");
const scripts = (html) => [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1].replace(/^(\.\.\/)+/, ""));
// The Analytics and AdSense tags exactly as an existing lesson page carries them (they come from the shared page head and are not touched).
const tracking = (html) => [...html.matchAll(/<(?:meta|script|link)[^>]*(?:google-adsense-account|adsbygoogle|googletagmanager|gtag\/js)[^>]*>|gtag\([^)]*\);?/g)].map((m) => m[0]);

const headTail = (html) => html.slice(html.indexOf('<meta name="theme-color"'), html.indexOf("</head>"));

test("exactly eight pages exist, one per draft, at the approved URLs", () => {
  assert.equal(drafts.length, 8);
  const dirs = fs.readdirSync(path.join(ROOT, "learn-arabic/grammar"), { withFileTypes: true });
  assert.ok(dirs.every((d) => d.isDirectory()), "no stray file in the grammar folder");
  assert.deepEqual(dirs.map((d) => d.name).sort(), drafts.map((l) => l.slug).sort());
  for (const l of drafts) assert.ok(fs.existsSync(path.join(ROOT, `learn-arabic/grammar/${l.slug}/index.html`)), l.slug);
  assert.deepEqual(U.entries.filter((e) => e.category === "grammar").map((e) => e.url), drafts.map((l) => `/learn-arabic/grammar/${l.slug}/`));
});

test("every page is a normal public page: unique metadata, self-referencing canonical, no robots meta, breadcrumb", () => {
  const all = { title: new Set(), description: new Set(), h1: new Set() };
  for (const l of drafts) {
    const html = pageOf(l), canonical = `${SITE}/learn-arabic/grammar/${l.slug}/`;
    const title = decode(/<title>([^<]+)<\/title>/.exec(html)[1]), desc = decode(/<meta name="description" content="([^"]+)"/.exec(html)[1]);
    const h1s = [...html.matchAll(/<h1[ >][^]*?<\/h1>/g)];
    assert.equal(h1s.length, 1, l.slug + ": one h1");
    const h1 = decode(h1s[0][0].replace(/<[^>]+>/g, ""));
    assert.equal(title, `Arabic Grammar: ${l.title} | Learn Arabic`);
    assert.equal(h1, `Arabic grammar: ${l.title}`);
    assert.ok(l.summary.startsWith(desc.replace(/…$/, "")), l.slug + ": the description is the lesson summary");
    assert.ok(desc.length >= 70 && desc.length <= 160, `${l.slug}: description length ${desc.length}`);
    for (const [k, v] of [["title", title], ["description", desc], ["h1", h1]]) { assert.ok(!all[k].has(v), `${l.slug}: duplicate ${k}`); all[k].add(v); }
    assert.ok(!html.includes('name="robots"') && !/noindex/i.test(html), l.slug + ": indexable");
    assert.equal([...html.matchAll(/rel="canonical"/g)].length, 1);
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`), l.slug + ": canonical");
    const ld = JSON.parse(/<script type="application\/ld\+json">([^<]+)<\/script>/.exec(html)[1]);
    assert.equal(ld["@type"], "BreadcrumbList");
    assert.deepEqual(ld.itemListElement.map((i) => i.item), [SITE + "/", SITE + "/learn-arabic/", canonical]);
    assert.equal(ld.itemListElement[2].name, l.title);
    assert.ok(html.includes(`data-route="grammar/${l.id}"`));
  }
  // no ordinary lesson page gained a robots meta
  for (const e of U.entries.filter((x) => x.category !== "grammar")) assert.ok(!read(`learn-arabic/${e.path}index.html`).includes('name="robots"'), e.path);
});

test("no student-facing page shows a draft or review warning, and no page claims approval or verification", () => {
  const claim = /\b(teacher[- ]approved|approved by|verified by|linguistically (correct|verified)|fully reviewed|review(ed)? complete|has been (approved|verified))\b/i;
  const negated = /\b(not|nothing|no|never|none|without)\b/i;
  for (const e of U.entries) assert.doesNotMatch(read(`learn-arabic/${e.path}index.html`), /\bDRAFT\b|UNREVIEWED|AWAITING [A-Z ]*TEACHER REVIEW|PENDING TEACHER DECISION/, e.path);
  assert.doesNotMatch(read("learn-arabic/index.html"), /\bDRAFT\b|UNREVIEWED|AWAITING [A-Z ]*TEACHER REVIEW/);
  for (const l of drafts) {
    const html = pageOf(l), text = bodyText(html);
    assert.doesNotMatch(html, INTERNAL, l.slug);
    assert.match(html, /Grammar · Lesson \d of 8</);
    for (const sentence of text.split(/(?<=[.!?])\s+/)) if (claim.test(sentence)) assert.match(sentence, negated, `${l.slug}: positive claim: ${sentence.slice(0, 90)}`);
  }
});

test("a grammar page is a static document: no Learn application script, audio bar, typing panel or keyboard host", () => {
  const reference = scripts(read("learn-arabic/letters/alif/index.html")).filter((s) => !s.startsWith("assets/js/learn/"));
  assert.ok(reference.length >= 3, "the site-wide scripts exist on a normal lesson page: " + reference);
  for (const l of drafts) {
    const html = pageOf(l);
    assert.ok(!/assets\/js\/learn\//.test(html), l.slug + ": no Learn script (the app would replace the lesson with the dashboard)");
    assert.deepEqual(scripts(html), [...reference, "assets/js/grammar-check.js"], l.slug + ": site-wide scripts unchanged, followed by exactly one grammar controller");
    for (const id of ["lxSpeech", "lxTypePanel", "lx-kbhost", "data-keyboard-src", "urls.js", "grammar.js"]) assert.ok(!html.includes(id), `${l.slug}: ${id}`);
    assert.ok(!/<script/.test(articleOf(html)), l.slug + ": the lesson body contains no script");
    assert.ok(html.includes('id="learnApp"') && html.includes('<div class="lx lx-after"'));
  }
});

test("the existing Google Analytics and AdSense loading is untouched and identical to an existing lesson page", () => {
  const reference = tracking(read("learn-arabic/letters/alif/index.html"));
  assert.ok(reference.length >= 3, "the reference page has analytics and AdSense tags: " + reference.length);
  assert.ok(reference.some((t) => t.includes("google-adsense-account")) && reference.some((t) => t.includes("adsbygoogle")) && reference.some((t) => /googletagmanager|gtag/.test(t)));
  for (const l of drafts) {
    const html = pageOf(l);
    assert.deepEqual(tracking(html), reference, l.slug);
    assert.equal(headTail(html), headTail(read("learn-arabic/letters/alif/index.html")), l.slug + ": the shared head with Analytics and AdSense is byte-identical");
    assert.ok(!/<ins\b|data-ad-slot|data-ad-client/.test(html), l.slug + ": no ad unit is rendered");
  }
});

test("every page contains the whole lesson: explanations, vowelled examples, plain spelling, mistakes, mini-check questions and answers", () => {
  for (const [i, l] of drafts.entries()) {
    const html = pageOf(l), text = bodyText(html);
    assert.ok(has(text, `Grammar lesson ${i + 1} of 8: ${l.title}`));
    for (const b of l.explanation) { assert.ok(has(text, b.heading), `${l.slug}: heading ${b.heading}`); for (const line of b.text.split("\n")) assert.ok(has(text, line), `${l.slug}: ${line.slice(0, 40)}`); }
    for (const x of l.examples) for (const part of [x.ar, x.translit, x.en, stripMarks(x.ar)]) assert.ok(has(text, part), `${l.slug}: ${part}`);
    assert.equal([...html.matchAll(/Plain spelling:/g)].length, l.examples.length);
    for (const m of l.mistakes) { assert.ok(has(text, m.text), `${l.slug}: ${m.text.slice(0, 40)}`); if (m.ar) assert.ok(has(text, m.ar)); }
    for (const q of l.check) {
      assert.ok(has(text, q.prompt), `${l.slug}: ${q.prompt.slice(0, 40)}`);
      for (const c of q.choices) assert.ok(has(text, c), `${l.slug}: choice ${c}`);
      assert.ok(has(text, q.explain), `${l.slug}: explanation`);
    }
    assert.ok(text.split(" ").length >= 450, `${l.slug}: substantial content (${text.split(" ").length} words)`);
  }
});

test("the mini-check retains static choices and native answer disclosures without JavaScript", () => {
  for (const l of drafts) {
    const html = pageOf(l), article = articleOf(html);

    const choices = [...article.matchAll(/<ul\b[^>]*data-gcheck-fallback-choices[^>]*>([^]*?)<\/ul>/g)];
    assert.equal(choices.length, l.check.length, l.slug + ": one static choices list per question");

    choices.forEach((m, k) => {
      const q = l.check[k];
      assert.doesNotMatch(m[0], /\shidden(?:\s|>)/, l.slug + ": static choices are available without JavaScript");
      const options = [...m[1].matchAll(/<li>([^]*?)<\/li>/g)];
      assert.equal(options.length, 4, l.slug + ": exactly four static choices");
      options.forEach((option, j) => {
        assert.equal(decode(option[1].replace(/<[^>]+>/g, "")), q.choices[j], l.slug + ": static choice " + j);
      });
    });

    assert.equal([...article.matchAll(/<summary>Show the answer<\/summary>/g)].length, l.check.length,
      l.slug + ": one native answer disclosure per question");

    const reveals = [...article.matchAll(/<details\b[^>]*data-gcheck-fallback-answer[^>]*>\s*<summary>Show the answer<\/summary>\s*<p><b>([^]*?)<\/b> — ([^]*?)<\/p>\s*<\/details>/g)];
    assert.equal(reveals.length, l.check.length, l.slug + ": one complete fallback answer per question");

    reveals.forEach((m, k) => {
      const q = l.check[k];
      assert.doesNotMatch(m[0], /\shidden(?:\s|>)/, l.slug + ": answer disclosure is available without JavaScript");
      assert.equal(decode(m[1].replace(/<[^>]+>/g, "")), q.choices[q.answerIndex]);
      assert.equal(decode(m[2].replace(/<[^>]+>/g, "")), q.explain);
    });

    assert.ok(has(bodyText(html), "Choose an answer for immediate feedback when interactive checks are available, or open “Show the answer” to review it."));
    assert.ok(has(bodyText(html), "Any interactive score stays in memory on this page and is not saved."));
  }
});
test("Arabic keeps its own direction: inline runs are wrapped as RTL, example text is RTL, and no Arabic is left bare", () => {
  for (const l of drafts) {
    const html = pageOf(l), body = articleOf(html);
    assert.ok(/<span class="lx-ar[^"]*" lang="ar" dir="rtl">/.test(body));
    assert.equal([...body.matchAll(/<li class="lx-ex"><span class="lx-ar lx-ex-ar" lang="ar" dir="rtl">/g)].length, l.examples.length, l.slug + ": every example is an RTL element");
    const without = body.replace(/<span[^>]*lang="ar"[^>]*>[^<]*<\/span>/g, "");
    assert.ok(!/[\u0600-\u06FF]/.test(without.replace(/<[^>]+>/g, "")), `${l.slug}: unwrapped Arabic text`);
    assert.match(html, /<div class="lx lx-main" lang="en" dir="ltr" data-i18n-skip>/);
  }
  // the title with Arabic in it keeps the Arabic term RTL in the page heading
  const idafa = drafts.find((l) => l.id === "gram-possession");
  assert.ok(/<h1[^>]*>Arabic grammar: Possessive constructions \(<span class="lx-ar" lang="ar" dir="rtl">الإضافة<\/span>\)<\/h1>/.test(pageOf(idafa)));
});

test("navigation: previous/next, prerequisites and the dashboard link; every internal link resolves", () => {
  for (const [i, l] of drafts.entries()) {
    const html = pageOf(l);
    assert.ok(html.includes('href="/learn-arabic/"'), l.slug + ": dashboard link");
    if (drafts[i - 1]) assert.ok(html.includes(`href="/learn-arabic/grammar/${drafts[i - 1].slug}/"`), l.slug + ": previous");
    if (drafts[i + 1]) assert.ok(html.includes(`href="/learn-arabic/grammar/${drafts[i + 1].slug}/"`), l.slug + ": next");
    for (const id of l.prerequisites || []) assert.ok(html.includes(`href="/learn-arabic/grammar/${G.byId[id].slug}/"`), `${l.slug}: prerequisite ${id}`);
    for (const m of html.matchAll(/href="(\/learn-arabic\/[^"#]*)"/g)) assert.ok(fs.existsSync(path.join(ROOT, m[1], m[1].endsWith("/") ? "index.html" : "")), `${l.slug}: broken link ${m[1]}`);
  }
});

test("the sitemap holds 86 URLs: the original 78 unchanged plus each grammar lesson exactly once", () => {
  const xml = read("sitemap.xml").replace(/\r\n/g, "\n");
  const sm = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(sm.length, 86); assert.equal(new Set(sm).size, 86);
  for (const l of drafts) assert.equal(sm.filter((u) => u === `${SITE}/learn-arabic/grammar/${l.slug}/`).length, 1, l.slug);
  const without = xml.split("\n").filter((line) => !line.includes("/learn-arabic/grammar/")).join("\n");
  assert.equal(crypto.createHash("sha256").update(without).digest("hex"), "c6ffa596980fccb11e1674485d32d252139123151ec9b50cfcae164d2fe2aad9", "the original 78 entries are byte-identical");
});

test("the dashboard and Journey view expose all eight grammar lessons without changing the existing course pages", () => {
  const dash = read("learn-arabic/index.html");
  assert.match(dash, /All 70 lesson pages across 6 categories/);
  assert.match(dash, /Grammar lessons \(8\)/);
  for (const l of drafts) assert.ok(dash.includes(`href="grammar/${l.slug}/"`), l.slug + ": dashboard browse link");
  const json = /<script type="application\/json" id="learnGrammarLinks">([^<]*)<\/script>/.exec(dash);
  assert.ok(json, "Journey view link data is generated from the catalogue");
  assert.deepEqual(JSON.parse(json[1]), drafts.map((l) => ({ title: l.title, summary: l.summary, url: `/learn-arabic/grammar/${l.slug}/` })));
  const app = read("assets/js/learn/app.js");
  assert.match(app, /id="lxGrammarLibrary"/);
  assert.match(app, /do not affect your course progress or daily review/);
  for (const e of U.entries.filter((x) => x.category !== "grammar")) assert.doesNotMatch(read(`learn-arabic/${e.path}index.html`), /learn-arabic\/grammar|gram-[a-z]+/, e.path);
  assert.doesNotMatch(read("robots.txt"), /grammar/i, "robots.txt does not block the grammar lessons");
});
