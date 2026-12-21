#!/usr/bin/env python3
"""Check internal links, assets, canonical URLs and meta-refresh targets in the TrimAI site.

Run from the trimai-site root:
  python3 scripts/check_links.py
Exits 1 if any internal link is broken or any root-relative (/...) link would escape /trimai/.
"""
from __future__ import annotations

import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://wnrdmffkrn-wq.github.io/trimai/"
BASE_HOST = "wnrdmffkrn-wq.github.io"


class Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.refs: list[tuple[str, str]] = []  # (kind, url)
        self.ids: set[str] = set()
        self.refresh: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if "id" in a:
            self.ids.add(a["id"])
        if tag in ("a", "link") and a.get("href"):
            self.refs.append((tag, a["href"]))
        if tag in ("img", "script", "iframe", "source") and a.get("src"):
            self.refs.append((tag, a["src"]))
        if tag == "meta" and (a.get("http-equiv") or "").lower() == "refresh":
            m = re.search(r"url\s*=\s*(.+)$", a.get("content", ""), re.I)
            if m:
                self.refresh.append(m.group(1).strip())


def to_local(url: str, current: Path):
    """Return (path or None, fragment or None, error or None)."""
    if url.startswith(BASE):
        rest = url[len(BASE):]
        frag = None
        if "#" in rest:
            rest, frag = rest.split("#", 1)
        path_part = rest.split("?", 1)[0]
        target = ROOT / path_part
        if path_part == "" or path_part.endswith("/"):
            target = target / "index.html"
        return target, frag or None, None
    if url.startswith(BASE.rstrip("/")):
        rest = url[len(BASE.rstrip("/")):]
        if rest == "":
            return ROOT / "index.html", None, None
        if rest.startswith("#"):
            return current, rest[1:], None
        return None, None, f"URL shares base but lacks trailing slash: {url}"
    parts = urlsplit(url)
    if parts.scheme in ("http", "https"):
        if parts.netloc == BASE_HOST and not url.startswith(BASE):
            return None, None, f"same-host URL outside /trimai/: {url}"
        return None, None, None  # external link
    if parts.scheme in ("mailto", "tel", "javascript", "data"):
        return None, None, None
    if url.startswith("/"):
        return None, None, f"root-relative link breaks under /trimai/ subpath: {url}"
    if not url or url.startswith("#"):
        return current, url[1:] if url.startswith("#") else None, None
    path_part = parts.path
    if path_part.startswith("/"):
        return None, None, f"root-relative link breaks under /trimai/ subpath: {url}"
    target = (current.parent / unquote(path_part)).resolve()
    if path_part.endswith("/") or path_part == "":
        target = target / "index.html"
    frag = parts.fragment or None
    return target, frag, None


def main():
    html_files = sorted(p for p in ROOT.rglob("*.html") if ".git" not in p.parts and "evidence-" not in str(p))
    errors: list[str] = []
    external = 0
    internal = 0
    parsed: dict[Path, Parser] = {}

    def get_parser(p: Path) -> Parser:
        if p not in parsed:
            pr = Parser()
            pr.feed(p.read_text(encoding="utf-8"))
            parsed[p] = pr
        return parsed[p]

    for f in html_files:
        pr = get_parser(f)
        for kind, url in pr.refs:
            target, frag, err = to_local(url, f)
            if err:
                errors.append(f"{f.relative_to(ROOT)}: {err}")
                continue
            if target is None:
                external += 1
                continue
            internal += 1
            if not target.exists() or not target.is_file():
                errors.append(f"{f.relative_to(ROOT)}: broken {kind} link -> {url} (expected {target.relative_to(ROOT) if target.is_relative_to(ROOT) else target})")
                continue
            if frag and target.suffix == ".html":
                tpr = get_parser(target)
                if frag not in tpr.ids:
                    errors.append(f"{f.relative_to(ROOT)}: missing fragment #{frag} in {target.relative_to(ROOT)}")
        for url in pr.refresh:
            if url.startswith(BASE):
                target, frag, err = to_local(url, f)
                if err:
                    errors.append(f"{f.relative_to(ROOT)}: meta refresh {err}")
                elif target is None or not target.exists():
                    errors.append(f"{f.relative_to(ROOT)}: meta refresh target missing -> {url}")
                else:
                    internal += 1
            elif url.startswith("http://") or url.startswith("https://"):
                external += 1
            else:
                errors.append(f"{f.relative_to(ROOT)}: meta refresh is not an absolute URL -> {url}")

    # canonical / og:url must be absolute under BASE (redirect stubs are noindex and exempt)
    for f in html_files:
        text = f.read_text(encoding="utf-8")
        if 'name="robots" content="noindex' in text:
            continue
        m = re.search(r'<link rel="canonical" href="([^"]+)"', text)
        if not m:
            errors.append(f"{f.relative_to(ROOT)}: missing canonical")
        elif not m.group(1).startswith(BASE) and not (f.name == "index.html" and f.parent in (ROOT / "clean", ROOT / "cost")):
            errors.append(f"{f.relative_to(ROOT)}: canonical outside base -> {m.group(1)}")

    print(f"[check_links] html files: {len(html_files)}, internal refs checked: {internal}, external refs skipped: {external}, errors: {len(errors)}")
    for e in errors:
        print(" -", e)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
