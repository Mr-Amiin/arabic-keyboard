import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { ROOT, lesson } from "./fixtures.mjs";

const SITE = "https://www.arabic-keyboard.live";
const GEN = "scripts/build-learn-pages.mjs";
const DRAFTS = "docs/arabic-grammar-review/grammar-drafts.json";
const ALIF = "learn-arabic/letters/alif/index.html";
const EOLS = ["lf", "crlf"];   // every scenario runs with both, so the suite means the same on Windows (autocrlf=true) and on Linux
const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, DRAFTS), "utf8"));

const toEol = (text, eol) => { const lf = text.replace(/\r\n/g, "\n"); return eol === "crlf" ? lf.replace(/\n/g, "\r\n") : lf; };
const walk = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p, out) : out.push(p); } return out; };

// Throw-away copy of the site. The generator loads its lessons from docs/arabic-grammar-review/grammar-drafts.json (the single source), so a
// scenario injects a catalogue by overwriting the COPY of that file.
//   lessons      array  -> the copy's drafts file holds exactly these lessons, and the copy starts with no grammar pages
//   draftsText   string -> the copy's drafts file holds exactly this text (to test broken files); null removes the file
//   eol          "lf" | "crlf" rewrites the copied pages and sitemap, which is exactly what a Git checkout does (Git stores LF; core.autocrlf=true writes CRLF)
const sandbox = ({ lessons, draftsText, eol } = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "grammar-gen-"));
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, GEN), path.join(dir, GEN));
  fs.cpSync(path.join(ROOT, "assets/js/learn"), path.join(dir, "assets/js/learn"), { recursive: true });
  fs.cpSync(path.join(ROOT, "learn-arabic"), path.join(dir, "learn-arabic"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "sitemap.xml"), path.join(dir, "sitemap.xml"));
  fs.mkdirSync(path.join(dir, path.dirname(DRAFTS)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, DRAFTS), path.join(dir, DRAFTS));
  if (lessons || draftsText !== undefined) {
    fs.rmSync(path.join(dir, "learn-arabic/grammar"), { recursive: true, force: true });
    if (draftsText === null) fs.rmSync(path.join(dir, DRAFTS));
    else fs.writeFileSync(path.join(dir, DRAFTS), draftsText !== undefined ? draftsText : JSON.stringify({ ...bundle, lessons }, null, 2) + "\n");
  }
  if (eol) for (const f of [...walk(path.join(dir, "learn-arabic")), path.join(dir, "sitemap.xml")]) fs.writeFileSync(f, toEol(fs.readFileSync(f, "utf8"), eol));
  return dir;
};
const cleanup = (dir) => fs.rmSync(dir, { recursive: true, force: true });
const run = (dir, ...args) => spawnSync(process.execPath, [path.join(dir, GEN), ...args], { cwd: dir, encoding: "utf8" });
// Actual bytes of every file under learn-arabic/ plus sitemap.xml, keyed by forward-slash relative path.
const snapshot = (dir) => new Map([...walk(path.join(dir, "learn-arabic")), path.join(dir, "sitemap.xml")].sort().map((f) => [path.relative(dir, f).split(path.sep).join("/"), fs.readFileSync(f)]));
const isPage = (rel) => /^learn-arabic\/[^/]+\/[^/]+\/index\.html$/.test(rel);
const isOriginalPage = (rel) => isPage(rel) && !rel.startsWith("learn-arabic/grammar/");
const bytesOf = (dir, rel) => fs.readFileSync(path.join(dir, rel));
const assertIdentical = (before, after, label, skip = []) => {
  for (const [rel, buf] of before) if (!skip.includes(rel)) assert.ok(after.has(rel) && Buffer.compare(buf, after.get(rel)) === 0, `${label}: bytes changed for ${rel}`);
};
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const noBareLF = (s) => !/(^|[^\r])\n/.test(s);
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const stale = (r) => r.stderr.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("learn-arabic/") || l.startsWith("sitemap")).sort();

test("the real checkout (whatever its line endings): --check passes and is repeatable", () => {
  const a = spawnSync(process.execPath, [path.join(ROOT, GEN), "--check"], { cwd: ROOT, encoding: "utf8" });
  const b = spawnSync(process.execPath, [path.join(ROOT, GEN), "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(a.status, 0, a.stderr);
  assert.equal(a.stdout.trim(), "up to date: 62 lesson pages + 8 grammar lesson pages + dashboard index");
  assert.equal(b.stdout, a.stdout);
  assert.equal(b.status, 0);
});

for (const eol of EOLS) {
  test(`[${eol}] real catalogue: --check passes and is repeatable, and generating leaves every file byte-identical`, () => {
    const dir = sandbox({ eol });
    try {
      const alif = bytesOf(dir, ALIF).toString("utf8");
      assert.equal(alif.includes("\r\n"), eol === "crlf");
      if (eol === "crlf") assert.ok(noBareLF(alif)); else assert.ok(!alif.includes("\r"));
      const before = snapshot(dir);
      assert.equal([...before.keys()].filter(isOriginalPage).length, 62);
      assert.equal([...before.keys()].filter((f) => f.startsWith("learn-arabic/grammar/")).length, 8);
      const a = run(dir, "--check"), b = run(dir, "--check");
      assert.equal(a.status, 0, a.stderr);
      assert.equal(a.stdout.trim(), "up to date: 62 lesson pages + 8 grammar lesson pages + dashboard index");
      assert.equal(b.stdout, a.stdout);
      assertIdentical(before, snapshot(dir), "--check must write nothing");
      const r = run(dir);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), "wrote 62 lesson pages, 8 grammar lesson pages, the dashboard lesson index");
      const after = snapshot(dir);
      assert.deepEqual([...after.keys()], [...before.keys()], "no file added or removed");
      assertIdentical(before, after, "generate");
    } finally { cleanup(dir); }
  });

  test(`[${eol}] sitemap: --sitemap keeps all 86 URLs, restores missing grammar entries and preserves line endings`, () => {
    const dir = sandbox({ eol });
    try {
      const before = snapshot(dir);
      const r = run(dir, "--sitemap");
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), "wrote 62 lesson pages, 8 grammar lesson pages, the dashboard lesson index and sitemap.xml");
      assert.equal(Buffer.compare(before.get("sitemap.xml"), snapshot(dir).get("sitemap.xml")), 0, "sitemap.xml unchanged");
      const sm = locs(before.get("sitemap.xml").toString("utf8"));
      assert.equal(sm.length, 86); assert.equal(new Set(sm).size, 86);
      assert.equal(sm.filter((u) => u.includes("/learn-arabic/grammar/")).length, 8);
      assert.equal(run(dir, "--sitemap", "--check").status, 0);
      const p = path.join(dir, "sitemap.xml"), xml = toEol(fs.readFileSync(p, "utf8"), "lf");
      fs.writeFileSync(p, toEol(xml.split("\n").filter((l) => !l.includes("/learn-arabic/grammar/")).join("\n"), eol));
      assert.equal(run(dir, "--sitemap", "--check").status, 1, "a sitemap without the grammar URLs is reported out of date");
      assert.equal(run(dir, "--sitemap").status, 0);
      assert.equal(Buffer.compare(fs.readFileSync(p), before.get("sitemap.xml")), 0, "back to the original bytes, line endings included");
    } finally { cleanup(dir); }
  });

  test(`[${eol}] dashboard browse index includes all eight grammar lessons and generated journey data`, () => {
    const dir = sandbox({ eol });
    try {
      const dash = bytesOf(dir, "learn-arabic/index.html").toString("utf8");
      assert.match(dash, /All 70 lesson pages across 6 categories/);
      assert.match(dash, /Grammar lessons \(8\)/);
      for (const l of bundle.lessons) assert.ok(dash.includes(`href="grammar/${l.slug}/"`), l.slug + ": static grammar link");
      const json = /<script type="application\/json" id="learnGrammarLinks">([^<]*)<\/script>/.exec(dash);
      assert.ok(json, "generated presentation-only grammar links are available to the Journey view");
      assert.deepEqual(JSON.parse(json[1]), bundle.lessons.map((l) => ({ title: l.title, summary: l.summary, url: `/learn-arabic/grammar/${l.slug}/` })));
      assert.equal(run(dir, "--check").status, 0);
    } finally { cleanup(dir); }
  });

  test(`[${eol}] empty catalogue: removes only the stale grammar dashboard group and creates no grammar page`, () => {
    const dir = sandbox({ lessons: [], eol });
    try {
      const before = snapshot(dir);
      assert.equal([...before.keys()].filter(isOriginalPage).length, 62);
      const check = run(dir, "--check");
      assert.equal(check.status, 1);
      assert.deepEqual(stale(check), ["learn-arabic/index.html"]);
      const r = run(dir);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), "wrote 62 lesson pages, the dashboard lesson index");
      const after = snapshot(dir);
      assert.deepEqual([...after.keys()], [...before.keys()]);
      assertIdentical(before, after, "all non-dashboard files", ["learn-arabic/index.html"]);
      const dash = after.get("learn-arabic/index.html").toString("utf8");
      assert.match(dash, /All 62 lesson pages across 5 categories/);
      assert.doesNotMatch(dash, /Grammar lessons \(/);
      assert.deepEqual(JSON.parse(/<script type="application\/json" id="learnGrammarLinks">([^<]*)<\/script>/.exec(dash)[1]), []);
      assert.equal(fs.existsSync(path.join(dir, "learn-arabic/grammar")), false);
      assert.equal(run(dir, "--check").stdout.trim(), "up to date: 62 lesson pages + dashboard index");
    } finally { cleanup(dir); }
  });

  test(`[${eol}] the drafts file is the single source: its lessons become pages, and editing it changes them`, () => {
    const recs = [lesson(), lesson({ id: "gram-fixture-two", slug: "fixture-two", title: "Fixture lesson two", summary: "Second fixture summary.", prerequisites: ["gram-fixture-one"] })];
    const dir = sandbox({ lessons: recs, eol });
    try {
      const before = snapshot(dir);
      let r = run(dir, "--check");
      assert.equal(r.status, 1);
      assert.deepEqual(stale(r), ["learn-arabic/grammar/fixture-one/index.html", "learn-arabic/grammar/fixture-two/index.html", "learn-arabic/index.html"], "two new pages and the generated dashboard directory are out of date");
      r = run(dir);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), "wrote 62 lesson pages, 2 grammar lesson pages, the dashboard lesson index");
      const after = snapshot(dir);
      assertIdentical(before, after, "existing file", ["learn-arabic/index.html"]);
      assert.notEqual(Buffer.compare(before.get("learn-arabic/index.html"), after.get("learn-arabic/index.html")), 0, "dashboard index updates to the two-lesson grammar catalogue");
      assert.match(after.get("learn-arabic/index.html").toString("utf8"), /All 64 lesson pages across 6 categories/);
      assert.match(after.get("learn-arabic/index.html").toString("utf8"), /Grammar lessons \(2\)/);
      assert.deepEqual([...after.keys()].filter((f) => !before.has(f)), ["learn-arabic/grammar/fixture-one/index.html", "learn-arabic/grammar/fixture-two/index.html"]);
      const html = after.get("learn-arabic/grammar/fixture-two/index.html").toString("utf8");
      assert.ok(!html.includes("\r"), "a newly generated page is always written with LF");
      const canonical = `${SITE}/learn-arabic/grammar/fixture-two/`;
      assert.match(html, /<title>Arabic Grammar: Fixture lesson two \| Learn Arabic<\/title>/);
      assert.ok(!html.includes('name="robots"') && !/noindex/i.test(html));
      assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`));
      assert.doesNotMatch(html, /\bDRAFT\b|UNREVIEWED|AWAITING/);
      assert.ok(!/assets\/js\/learn\//.test(html) && !html.includes("lxSpeech") && !html.includes("lxTypePanel"));
      assert.ok(html.includes('data-route="grammar/gram-fixture-two"'));
      assert.ok(html.includes('href="/learn-arabic/grammar/fixture-one/"'), "prerequisite / previous link");
      for (const m of html.matchAll(/href="(\/learn-arabic\/[^"#]*)"/g)) assert.ok(fs.existsSync(path.join(dir, m[1], m[1].endsWith("/") ? "index.html" : "")), "broken link " + m[1]);
      // the drafts file really is the source: edit a translation in it and the page follows
      assert.equal(run(dir, "--check").status, 0);
      const edited = recs.map((l) => (l.id === "gram-fixture-two" ? { ...l, examples: [{ ...l.examples[0], en: "an EDITED translation" }] } : l));
      fs.writeFileSync(path.join(dir, DRAFTS), JSON.stringify({ ...bundle, lessons: edited }, null, 2) + "\n");
      r = run(dir, "--check");
      assert.equal(r.status, 1);
      assert.deepEqual(stale(r), ["learn-arabic/grammar/fixture-two/index.html"], "only the edited lesson's page is out of date");
      assert.equal(run(dir).status, 0);
      assert.ok(bytesOf(dir, "learn-arabic/grammar/fixture-two/index.html").toString("utf8").includes("an EDITED translation"));
      assert.equal(Buffer.compare(bytesOf(dir, "learn-arabic/grammar/fixture-one/index.html"), after.get("learn-arabic/grammar/fixture-one/index.html")), 0, "the other lesson's page is unchanged");
      assertIdentical(before, snapshot(dir), "original file", ["learn-arabic/index.html"]);
    } finally { cleanup(dir); }
  });

  test(`[${eol}] invalid grammar content stops generation without writing anything`, () => {
    const broken = {
      "an invalid slug": { lessons: [lesson({ slug: "Not A Slug" })] },
      "a duplicate lesson ID": { lessons: [lesson(), lesson({ slug: "other" })] },
      "an unsupported approval field": { lessons: [lesson({ approved: true })] },
      "an unknown vocabulary reference": { lessons: [lesson({ vocabRefs: ["no-such-word"] })] },
      "an answer index out of range": { lessons: [lesson({ check: [{ prompt: "p?", choices: ["a", "b"], answerIndex: 5, explain: "e" }] })] },
      "lessons that are not an array": { draftsText: JSON.stringify({ ...bundle, lessons: { not: "an array" } }) },
      "a JSON syntax error": { draftsText: '{ "lessons": [ ' },
      "a missing drafts file": { draftsText: null }
    };
    const expected = { "a JSON syntax error": /Cannot load the grammar drafts/, "a missing drafts file": /Cannot load the grammar drafts/, "lessons that are not an array": /Grammar catalogue is invalid[^]*must be an array/ };
    for (const [what, opts] of Object.entries(broken)) {
      const dir = sandbox({ ...opts, eol });
      try {
        // make the generator WANT to rewrite an existing page, so a partial write would be visible
        const f = path.join(dir, ALIF); fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("</title>", " (edited)</title>"));
        const before = snapshot(dir);
        const r = run(dir);
        assert.notEqual(r.status, 0, what);
        assert.match(r.stderr, expected[what] || /Grammar catalogue is invalid/, what);
        assertIdentical(before, snapshot(dir), what);
        assert.deepEqual([...snapshot(dir).keys()], [...before.keys()], what + ": no file added");
        assert.equal(fs.existsSync(path.join(dir, "learn-arabic/grammar")), false, what + ": no grammar folder");
        assert.notEqual(run(dir, "--check").status, 0, what + ": --check also refuses");
      } finally { cleanup(dir); }
    }
  });

  test(`[${eol}] a failure while building writes nothing: two lessons that would share a title`, () => {
    const dir = sandbox({ lessons: [lesson(), lesson({ id: "gram-fixture-two", slug: "fixture-two" })], eol });
    try {
      const f = path.join(dir, ALIF); fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("</title>", " (edited)</title>"));
      const before = snapshot(dir);
      const r = run(dir);
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /duplicate title\/description for \/learn-arabic\/grammar\/fixture-two\//);
      assertIdentical(before, snapshot(dir), "after the failed run (the edited page must NOT have been rewritten)");
      assert.deepEqual([...snapshot(dir).keys()], [...before.keys()]);
    } finally { cleanup(dir); }
  });

  test(`[${eol}] an orphaned grammar page is reported by --check and removed, so exactly the catalogue's pages exist`, () => {
    const dir = sandbox({ eol });
    try {
      fs.mkdirSync(path.join(dir, "learn-arabic/grammar/old-renamed-slug"), { recursive: true });
      fs.writeFileSync(path.join(dir, "learn-arabic/grammar/old-renamed-slug/index.html"), "<html>stale</html>\n");
      fs.writeFileSync(path.join(dir, "learn-arabic/grammar/stray.txt"), "stray\n");
      const before = snapshot(dir);
      const r = run(dir, "--check");
      assert.equal(r.status, 1);
      assert.deepEqual(stale(r), ["learn-arabic/grammar/old-renamed-slug", "learn-arabic/grammar/stray.txt"]);
      assertIdentical(before, snapshot(dir), "--check removes nothing");
      assert.equal(run(dir).status, 0);
      const dirs = fs.readdirSync(path.join(dir, "learn-arabic/grammar")).sort();
      assert.deepEqual(dirs, bundle.lessons.map((l) => l.slug).sort());
      assert.equal(run(dir, "--check").status, 0);
    } finally { cleanup(dir); }
  });

  test(`[${eol}] a genuine content difference is still detected, and only that file is rewritten, keeping its ${eol.toUpperCase()} endings`, () => {
    const dir = sandbox({ eol });
    try {
      const file = path.join(dir, ALIF), original = fs.readFileSync(file);
      const edited = original.toString("utf8").replace("</title>", " (edited)</title>");
      assert.notEqual(edited, original.toString("utf8"));
      fs.writeFileSync(file, edited);
      const before = snapshot(dir);
      const r = run(dir, "--check");
      assert.equal(r.status, 1);
      assert.deepEqual(stale(r), [ALIF]);
      assertIdentical(before, snapshot(dir), "--check must write nothing");
      assert.equal(run(dir).status, 0);
      const after = snapshot(dir);
      assertIdentical(before, after, "unrelated file", [ALIF]);
      assert.equal(Buffer.compare(after.get(ALIF), original), 0, "the regenerated page equals the pristine page, byte for byte, in the file's own line-ending style");
      assert.equal(run(dir, "--check").status, 0);
    } finally { cleanup(dir); }
  });
}

test("a line-ending-only difference is not staleness: the opposite endings are accepted and their bytes preserved", () => {
  for (const [from, to] of [["lf", "crlf"], ["crlf", "lf"]]) {
    const dir = sandbox({ eol: from });
    try {
      for (const rel of [ALIF, "learn-arabic/grammar/present-tense-verbs/index.html"]) { const file = path.join(dir, rel); fs.writeFileSync(file, toEol(fs.readFileSync(file, "utf8"), to)); }
      const before = snapshot(dir);
      assert.equal(run(dir, "--check").status, 0, `${from} checkout with one lesson page and one grammar page in ${to}`);
      assert.equal(run(dir).status, 0);
      assertIdentical(before, snapshot(dir), `${from} checkout with other-ending pages`);
    } finally { cleanup(dir); }
  }
});

test("newly generated grammar pages are byte-identical whatever line endings the checkout uses", () => {
  const pages = {};
  for (const eol of EOLS) {
    const dir = sandbox({ lessons: [lesson()], eol });
    try { assert.equal(run(dir).status, 0); pages[eol] = bytesOf(dir, "learn-arabic/grammar/fixture-one/index.html"); }
    finally { cleanup(dir); }
  }
  assert.equal(sha(pages.lf), sha(pages.crlf));
});
