#!/usr/bin/env python3
"""Lightweight, self-contained static checks for the Sleep Micro Tools site.

Runs on the GitHub Actions runner (Python 3 standard library only) and locally:

    python3 scripts/ci_check.py

Checks
  1. Required site files exist; no non-HTML files under en/ or ja/.
  2. sitemap.xml parses; every <loc> is under the site base URL, maps to an
     existing file in the repo, and that page carries the Cloudflare Web
     Analytics beacon token. Every HTML file carries the same beacon token.
  3. Forbidden strings = 0 hits across every text file in the repo.
  4. Korean Hangul syllables = 0 hits across every text file in the repo.
  5. HTML sanity for every page: <html lang>, non-empty <title>, exactly one
     <h1>, balanced tags.
  6. Every JSON-LD block parses as JSON.
  7. Inline <script> blocks (no src) pass `node --check`. Required when CI=true;
     skipped with a warning when node is not installed locally.

No secrets, no network calls: this script only reads repository files.
Exit code 0 only if every check passes.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

SITE_BASE = "https://sleepmicrotools.github.io/sleep-micro-tools/"
SITEMAP_NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
BEACON_TOKEN = "e0e2a3c95c504fa6a8eeefd4627fb520"
BEACON_SRC = "https://static.cloudflareinsights.com/beacon.min.js"
INDEXNOW_KEY = "081660d612715aa3580f50b8fec8deb4"

REQUIRED = [
    "index.html",
    "ja/index.html",
    "en/humidity-calc.html",
    "ja/humidity-calc.html",
    "en/humidifier-runtime.html",
    "ja/humidifier-runtime.html",
    "en/airout-timer.html",
    "ja/airout-timer.html",
    "en/wake-window.html",
    "ja/wake-window.html",
    "en/jet-lag.html",
    "ja/jet-lag.html",
    "en/light-timing.html",
    "ja/light-timing.html",
    "en/sleep-type.html",
    "ja/sleep-type.html",
    "en/sleep-cycle.html",
    "ja/sleep-cycle.html",
    "en/caffeine-cutoff.html",
    "ja/caffeine-cutoff.html",
    "en/baby-wake-windows-guide.html",
    "ja/baby-wake-windows-guide.html",
    "en/caffeine-cutoff-sleep-guide.html",
    "ja/caffeine-cutoff-sleep-guide.html",
    "privacy/index.html",
    "assets/style.css",
    "assets/humidity-calc.js",
    "assets/humidifier-runtime.js",
    "assets/airout-timer.js",
    "assets/wake-window.js",
    "assets/jet-lag.js",
    "assets/light-timing.js",
    "assets/sleep-type.js",
    "assets/sleep-cycle.js",
    "assets/caffeine-cutoff.js",
    "assets/lang.js",
    "assets/icon-192.png",
    "assets/icon-512.png",
    "assets/icon-maskable-512.png",
    "assets/apple-touch-icon.png",
    "manifest.webmanifest",
    "sitemap.xml",
    "robots.txt",
    "llms.txt",
    ".nojekyll",
    INDEXNOW_KEY + ".txt",
]

# Built from escapes on purpose: this file is itself scanned by the guard below
# (and by the local verify script), so the literal words must never appear here.
FORBIDDEN = re.compile(
    r"\x63oway"             # brand word 1
    r"|\ucf54\uc6e8\uc774"  # brand word 1, Korean spelling
    r"|be\x72ex"            # brand word 2
    r"|\ubc15\uc0c1\uba74"  # owner name in Korean
    r"|010\x2d"             # phone-number prefix
    r"|sleepspace\x6cab",   # personal blog domain
    re.IGNORECASE,
)
HANGUL = re.compile(r"[\uac00-\ud7a3]")

VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}
OPTIONAL_CLOSE = {
    "p", "li", "dt", "dd", "tr", "td", "th", "thead", "tbody", "tfoot",
    "option", "optgroup", "rt", "rp",
}
BLOCK_START = {
    "address", "article", "aside", "blockquote", "details", "div", "dl",
    "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3",
    "h4", "h5", "h6", "header", "hr", "main", "nav", "ol", "p", "pre",
    "section", "table", "ul",
}

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, bool(ok), detail))
    mark = "PASS" if ok else "FAIL"
    line = f"[{mark}] {name}"
    if detail:
        line += f" - {detail}"
    print(line)


def walk_files() -> list[str]:
    out = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in (".git", "__pycache__")]
        for fn in filenames:
            out.append(os.path.join(dirpath, fn))
    return sorted(out)


def rel(path: str) -> str:
    return os.path.relpath(path, ROOT).replace(os.sep, "/")


class PageScan(HTMLParser):
    """Collects structure facts and tag-balance errors for one HTML page."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.lang = ""
        self.title = ""
        self.h1 = 0
        self.ld_json: list[str] = []
        self.inline_scripts: list[tuple[str, str]] = []
        self.tag_errors: list[str] = []
        self.stack: list[str] = []
        self._in_title = False
        self._in_ld = False
        self._in_js = False
        self._js_type = ""
        self._ld_buf: list[str] = []
        self._js_buf: list[str] = []

    def handle_starttag(self, tag: str, attrs) -> None:
        d = {k.lower(): (v if v is not None else "") for k, v in attrs}
        if tag == "html":
            self.lang = d.get("lang", "").strip()
        elif tag == "title":
            self._in_title = True
        elif tag == "h1":
            self.h1 += 1
        elif tag == "script":
            stype = (d.get("type") or "").strip().lower()
            if "src" not in d:
                if stype == "application/ld+json":
                    self._in_ld = True
                    self._ld_buf = []
                elif stype in ("", "text/javascript", "application/javascript", "module"):
                    self._in_js = True
                    self._js_type = stype
                    self._js_buf = []
        if tag in VOID_TAGS:
            return
        if self.stack:
            top = self.stack[-1]
            if top == "p" and tag in BLOCK_START:
                self.stack.pop()
            elif top == "li" and tag == "li":
                self.stack.pop()
            elif top in ("dt", "dd") and tag in ("dt", "dd"):
                self.stack.pop()
            elif top in ("td", "th") and tag in ("td", "th", "tr"):
                self.stack.pop()
            elif top == "tr" and tag == "tr":
                self.stack.pop()
            elif top == "option" and tag == "option":
                self.stack.pop()
        self.stack.append(tag)

    def handle_startendtag(self, tag: str, attrs) -> None:
        # Self-closing tags (e.g. <path/> inside inline SVG) open nothing.
        if tag == "html":
            d = {k.lower(): (v if v is not None else "") for k, v in attrs}
            self.lang = d.get("lang", "").strip()

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        elif tag == "script":
            if self._in_ld:
                self._in_ld = False
                body = "".join(self._ld_buf).strip()
                if body:
                    self.ld_json.append(body)
                self._ld_buf = []
            elif self._in_js:
                self._in_js = False
                body = "".join(self._js_buf).strip()
                if body:
                    self.inline_scripts.append((self._js_type, body))
                self._js_buf = []
        if tag in VOID_TAGS:
            return
        if not self.stack:
            self.tag_errors.append("unexpected </%s>" % tag)
            return
        if self.stack[-1] == tag:
            self.stack.pop()
            return
        if tag in self.stack:
            idx = len(self.stack) - 1 - self.stack[::-1].index(tag)
            popped = self.stack[idx + 1:]
            bad = [t for t in popped if t not in OPTIONAL_CLOSE]
            if bad:
                self.tag_errors.append("</%s> closed open %s" % (tag, bad))
            del self.stack[idx:]
        else:
            self.tag_errors.append("stray </%s>" % tag)

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data
        if self._in_ld:
            self._ld_buf.append(data)
        if self._in_js:
            self._js_buf.append(data)


def test_inventory() -> None:
    missing = [p for p in REQUIRED if not os.path.isfile(os.path.join(ROOT, p))]
    check("required files exist", not missing, ("missing=%s" % missing) if missing else "%d files" % len(REQUIRED))

    stray = []
    for f in walk_files():
        r = rel(f)
        if r.startswith(("en/", "ja/")) and not r.endswith(".html"):
            stray.append(r)
    check("no non-HTML files under en/ or ja/", not stray, "stray=%s" % stray if stray else "")

    key_path = os.path.join(ROOT, INDEXNOW_KEY + ".txt")
    key_ok = False
    if os.path.isfile(key_path):
        key_ok = open(key_path, encoding="utf-8").read().strip() == INDEXNOW_KEY
    check("IndexNow key file content matches its filename", key_ok, INDEXNOW_KEY + ".txt")


def test_sitemap_beacon() -> list[str]:
    sm = os.path.join(ROOT, "sitemap.xml")
    urls: list[str] = []
    try:
        tree = ET.parse(sm)
        for node in tree.getroot().findall(SITEMAP_NS + "url"):
            loc = node.find(SITEMAP_NS + "loc")
            if loc is not None and loc.text and loc.text.strip():
                urls.append(loc.text.strip())
        parsed = True
    except Exception as exc:  # noqa: BLE001
        parsed = False
        check("sitemap.xml parses", False, str(exc))
    if not parsed:
        return []

    check("sitemap.xml parses", True, "%d URLs" % len(urls))
    check("sitemap.xml has no duplicate URLs", len(urls) == len(set(urls)))

    bad_prefix = [u for u in urls if not u.startswith(SITE_BASE)]
    check("every sitemap URL is under " + SITE_BASE, not bad_prefix, "bad=%s" % bad_prefix if bad_prefix else "")

    missing_file = []
    no_beacon = []
    for loc in urls:
        if not loc.startswith(SITE_BASE):
            continue
        path = loc[len(SITE_BASE):]
        target = os.path.join(ROOT, path)
        if path == "" or path.endswith("/"):
            target = os.path.join(target, "index.html")
        if not os.path.isfile(target):
            missing_file.append(loc)
            continue
        text = open(target, encoding="utf-8").read()
        if BEACON_TOKEN not in text or BEACON_SRC not in text:
            no_beacon.append(rel(target))
    check("every sitemap URL maps to an existing file", not missing_file, "missing=%s" % missing_file if missing_file else "")
    check(
        "every sitemap page has the Cloudflare beacon token",
        not no_beacon,
        "missing=%s" % no_beacon if no_beacon else "%d/%d pages" % (len(urls) - len(no_beacon), len(urls)),
    )

    all_html = [rel(f) for f in walk_files() if f.endswith(".html")]
    html_no_beacon = []
    for r in all_html:
        text = open(os.path.join(ROOT, r), encoding="utf-8").read()
        if BEACON_TOKEN not in text or BEACON_SRC not in text:
            html_no_beacon.append(r)
    check(
        "every HTML file in the repo has the Cloudflare beacon token",
        not html_no_beacon,
        "missing=%s" % html_no_beacon if html_no_beacon else "%d files" % len(all_html),
    )
    return urls


def test_manifest() -> None:
    """Web App Manifest + icon files + <link rel="manifest"> on every HTML page."""
    mpath = os.path.join(ROOT, "manifest.webmanifest")
    try:
        m = json.loads(open(mpath, encoding="utf-8").read())
        parsed = True
    except Exception as exc:  # noqa: BLE001
        parsed = False
        check("manifest.webmanifest parses as JSON", False, str(exc))
    if not parsed:
        return
    core = all(m.get(k) for k in ("name", "short_name", "start_url", "display", "theme_color", "background_color", "icons"))
    check(
        "manifest.webmanifest has name, short_name, start_url, display, colors and icons",
        core and m.get("display") == "standalone",
        "display=%s start_url=%s icons=%d" % (m.get("display"), m.get("start_url"), len(m.get("icons") or [])),
    )
    missing_icons = []
    sizes = set()
    for icon in m.get("icons") or []:
        sizes.add(icon.get("sizes"))
        src = icon.get("src", "")
        relp = src[len("/sleep-micro-tools/"):] if src.startswith("/sleep-micro-tools/") else src
        if not os.path.isfile(os.path.join(ROOT, relp)):
            missing_icons.append(src)
    check(
        "manifest icon files exist (192, 512, maskable 512)",
        not missing_icons and {"192x192", "512x512"} <= sizes,
        "missing=%s sizes=%s" % (missing_icons, sorted(sizes)) if (missing_icons or not {"192x192", "512x512"} <= sizes) else "",
    )

    bad = []
    for f in walk_files():
        if not f.endswith(".html"):
            continue
        r = rel(f)
        text = open(f, encoding="utf-8").read()
        if 'rel="manifest"' not in text:
            bad.append("%s: no manifest link" % r)
            continue
        prefix = "" if r == "index.html" else "../"
        href = prefix + "manifest.webmanifest"
        if ('rel="manifest" href="%s"' % href) not in text:
            bad.append("%s: manifest href != %s" % (r, href))
        if ('rel="apple-touch-icon" href="%sassets/apple-touch-icon.png"' % prefix) not in text:
            bad.append("%s: apple-touch-icon missing" % r)
    check("every HTML page links manifest.webmanifest + apple-touch-icon", not bad, "; ".join(bad[:5]))


def test_forbidden_hangul() -> None:
    forbidden_hits = []
    hangul_hits = []
    text_files = 0
    binaries = []
    for f in walk_files():
        r = rel(f)
        try:
            text = open(f, encoding="utf-8").read()
        except (UnicodeDecodeError, OSError):
            binaries.append(r)
            continue
        text_files += 1
        for m in FORBIDDEN.finditer(text):
            ln = text.count("\n", 0, m.start()) + 1
            forbidden_hits.append("%s:%d:%s" % (r, ln, m.group(0)))
        for m in HANGUL.finditer(text):
            ln = text.count("\n", 0, m.start()) + 1
            hangul_hits.append("%s:%d:%s" % (r, ln, m.group(0)))
    check(
        "forbidden strings = 0 hits",
        not forbidden_hits,
        ("hits=%s" % forbidden_hits[:10]) if forbidden_hits else "%d text files scanned (binaries skipped: %d)" % (text_files, len(binaries)),
    )
    check(
        "Korean Hangul syllables = 0 hits",
        not hangul_hits,
        ("hits=%s" % hangul_hits[:10]) if hangul_hits else "0 across all %d text files" % text_files,
    )


def test_html() -> list[tuple[str, str, str]]:
    html_files = [f for f in walk_files() if f.endswith(".html")]
    problems = []
    ld_problems = []
    inline_scripts: list[tuple[str, str, str]] = []
    ld_count = 0
    for f in html_files:
        r = rel(f)
        text = open(f, encoding="utf-8").read()
        p = PageScan()
        p.feed(text)
        p.close()
        if not p.lang:
            problems.append("%s: missing <html lang>" % r)
        if not p.title.strip():
            problems.append("%s: empty <title>" % r)
        if p.h1 != 1:
            problems.append("%s: h1 count=%d" % (r, p.h1))
        if p.tag_errors or p.stack:
            problems.append("%s: tags %s %s" % (r, p.tag_errors[:3], p.stack[:3]))
        for i, body in enumerate(p.ld_json, 1):
            ld_count += 1
            try:
                json.loads(body)
            except Exception as exc:  # noqa: BLE001
                ld_problems.append("%s ld+json #%d: %s" % (r, i, exc))
        for j, (stype, body) in enumerate(p.inline_scripts, 1):
            inline_scripts.append((r, stype, body))
    check("HTML structure: lang, title, single h1, balanced tags (%d pages)" % len(html_files), not problems, "; ".join(problems[:5]))
    check("JSON-LD blocks parse as JSON", not ld_problems, "; ".join(ld_problems[:5]) if ld_problems else "%d blocks" % ld_count)
    return inline_scripts


def test_jsonld_coverage(urls: list[str]) -> None:
    """Every sitemap page carries at least one JSON-LD block: a schema.org @context
    and an @type; a FAQPage holds at least 3 questions. (FAQ text must match the
    visible page - checked by verify.py.)"""
    missing: list[str] = []
    bad: list[str] = []
    blocks_total = 0
    for loc in urls:
        if not loc.startswith(SITE_BASE):
            continue
        path = loc[len(SITE_BASE):]
        target = os.path.join(ROOT, path)
        if path == "" or path.endswith("/"):
            target = os.path.join(target, "index.html")
        if not os.path.isfile(target):
            continue
        p = PageScan()
        p.feed(open(target, encoding="utf-8").read())
        p.close()
        r = rel(target)
        if not p.ld_json:
            missing.append(r)
            continue
        for i, body in enumerate(p.ld_json, 1):
            blocks_total += 1
            try:
                data = json.loads(body)
            except Exception as exc:  # noqa: BLE001
                bad.append("%s #%d: json %s" % (r, i, exc))
                continue
            if isinstance(data, dict) and "@graph" in data:
                items = data["@graph"] if isinstance(data["@graph"], list) else [data["@graph"]]
                root_ctx = data.get("@context")
            else:
                items = data if isinstance(data, list) else [data]
                root_ctx = None
            for item in items:
                if not isinstance(item, dict):
                    bad.append("%s #%d: not an object" % (r, i))
                    continue
                ctx = str(item.get("@context") or root_ctx or "")
                if "schema.org" not in ctx:
                    bad.append("%s #%d: @context" % (r, i))
                typ = item.get("@type")
                if isinstance(typ, list):
                    typ = typ[0] if typ else ""
                if not typ:
                    bad.append("%s #%d: missing @type" % (r, i))
                elif typ == "FAQPage" and len(item.get("mainEntity") or []) < 3:
                    bad.append("%s #%d: FAQPage mainEntity=%d" % (r, i, len(item.get("mainEntity") or [])))
    check(
        "every sitemap page has JSON-LD",
        not missing,
        ("missing=%s" % missing) if missing else "%d blocks across %d pages" % (blocks_total, len(urls)),
    )
    check("JSON-LD blocks carry schema.org @context and @type", not bad, "; ".join(bad[:6]) if bad else "")


def test_inline_js(inline_scripts: list[tuple[str, str, str]]) -> None:
    node = shutil.which("node")
    if not node:
        if os.environ.get("CI", "").lower() == "true":
            check("node available for inline <script> syntax check", False, "node not found on PATH in CI")
        else:
            print("WARN: node not found on PATH - skipping inline <script> syntax check (CI requires it)")
        return
    failures = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, (page, stype, body) in enumerate(inline_scripts):
            ext = ".mjs" if stype == "module" else ".js"
            path = os.path.join(tmp, "inline_%d%s" % (i, ext))
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(body)
            proc = subprocess.run([node, "--check", path], capture_output=True, text=True)
            if proc.returncode != 0:
                msg = (proc.stderr or proc.stdout).strip().splitlines()
                failures.append("%s inline script #%d: %s" % (page, i + 1, msg[0] if msg else "node --check failed"))
    check(
        "inline <script> blocks pass node --check",
        not failures,
        "; ".join(failures[:5]) if failures else "%d inline scripts" % len(inline_scripts),
    )


def main() -> int:
    if not os.path.isdir(ROOT):
        print("site directory not found:", ROOT)
        return 2
    test_inventory()
    urls = test_sitemap_beacon()
    test_manifest()
    test_forbidden_hangul()
    inline_scripts = test_html()
    test_jsonld_coverage(urls)
    test_inline_js(inline_scripts)

    failed = [r for r in results if not r[1]]
    print("\n" + "=" * 72)
    print("TOTAL: %d checks, %d passed, %d failed" % (len(results), len(results) - len(failed), len(failed)))
    if failed:
        print("FAILED:")
        for name, _, detail in failed:
            print(" -", name, "-", detail)
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
