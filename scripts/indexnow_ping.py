#!/usr/bin/env python3
"""Ping IndexNow with every URL from sitemap.xml (public data only).

IndexNow (https://www.indexnow.org/) tells participating search engines that
the URLs in the sitemap changed. The key is a public token served from the
site itself (KEY.txt at the site root); no credentials or secrets are used.

Usage:
    python3 scripts/indexnow_ping.py [--dry-run]

Exit status: 0 when the endpoint answers HTTP 200 or 202, 1 otherwise.
The CI workflow calls this with `|| true`, so a transient API error never
turns the build red.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
SITE_BASE = "https://sleepmicrotools.github.io/sleep-micro-tools/"
ENDPOINT = "https://api.indexnow.org/indexnow"
HOST = "sleepmicrotools.github.io"
KEY = "081660d612715aa3580f50b8fec8deb4"
KEY_LOCATION = SITE_BASE + KEY + ".txt"
SITEMAP = os.path.join(ROOT, "sitemap.xml")
NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"


def sitemap_urls() -> list[str]:
    tree = ET.parse(SITEMAP)
    urls = []
    for node in tree.getroot().findall(NS + "url"):
        loc = node.find(NS + "loc")
        if loc is not None and loc.text and loc.text.strip():
            urls.append(loc.text.strip())
    return urls


def main(argv: list[str]) -> int:
    dry_run = "--dry-run" in argv
    key_file = os.path.join(ROOT, KEY + ".txt")
    if not os.path.isfile(key_file) or open(key_file, encoding="utf-8").read().strip() != KEY:
        print("IndexNow key file missing or mismatched: %s.txt" % KEY, file=sys.stderr)
        return 1
    try:
        urls = sitemap_urls()
    except Exception as exc:  # noqa: BLE001
        print("sitemap.xml could not be parsed: %s" % exc, file=sys.stderr)
        return 1
    if not urls:
        print("sitemap.xml has no URLs", file=sys.stderr)
        return 1

    payload = {
        "host": HOST,
        "key": KEY,
        "keyLocation": KEY_LOCATION,
        "urlList": urls,
    }
    print("IndexNow: %d URLs from sitemap.xml -> %s" % (len(urls), ENDPOINT))
    if dry_run:
        print(json.dumps(payload, ensure_ascii=True, indent=2))
        return 0

    req = urllib.request.Request(
        ENDPOINT,
        data=json.dumps(payload, ensure_ascii=True).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "User-Agent": "sleep-micro-tools-ci/1.0 (+%s)" % SITE_BASE,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            status = res.status
            text = res.read().decode("utf-8", "replace").strip()
    except urllib.error.HTTPError as exc:
        status = exc.code
        text = exc.read().decode("utf-8", "replace").strip()
    except Exception as exc:  # noqa: BLE001
        print("IndexNow request failed: %s" % exc, file=sys.stderr)
        return 1
    print("IndexNow HTTP %d%s" % (status, (": " + text[:200]) if text else ""))
    return 0 if status in (200, 202) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
