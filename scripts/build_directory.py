#!/usr/bin/env python3
"""
TrimAI directory generator (stdlib only) — live site edition.

Reads (default: ./data next to the site root):
  data/tools.json, data/models.json, data/categories.json
  optional: data/comparisons.json
Writes (default: the trimai-site root so output lands under /trimai/):
  tools/index.html, tools/<category>/index.html, tools/<slug>/index.html
  tools/vs/<a>-vs-<b>/index.html
  models/index.html, models/<slug>/index.html, models/vs/<a>-vs-<b>/index.html
  go/<slug>/index.html        (outbound redirect stubs; noindex,nofollow)
  sitemap.xml                 (existing static pages + generated pages)
  llms.txt

Honest-monetization rule: an outbound tool link only counts as an affiliate link when
affiliate.status == "active" AND affiliate.affiliate_url is a real approved tracking URL.
Until then every /go/<slug>/ stub redirects to the verified official pricing page and is
labelled as a plain official link (TrimAI earns no commission).

Usage (from the trimai-site root):
  python3 scripts/build_directory.py
  python3 scripts/build_directory.py --data data --out . --base https://wnrdmffkrn-wq.github.io/trimai/
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
from datetime import date
from pathlib import Path

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
PLACEHOLDER_HOST_RE = re.compile(r"(?:^|//|\.)example\.(?:com|org|net)(?:/|$)", re.I)

# Existing hand-written pages (+ the two legal pages) that must stay in the sitemap.
STATIC_PAGES = [
    ("", "1.0", "weekly"),
    ("clean.html", "0.8", "monthly"),
    ("cost.html", "0.8", "monthly"),
    ("chatgpt-paste-cleaner.html", "0.7", "monthly"),
    ("claude-vs-gpt-api-cost.html", "0.7", "monthly"),
    ("affiliate-disclosure.html", "0.3", "yearly"),
    ("privacy.html", "0.3", "yearly"),
]

DISC_BANNER_NONE = (
    '<div class="disclosure" role="note"><strong>How we make money:</strong> This page has no affiliate links — '
    'every outbound link on this page goes to the official vendor website and TrimAI earns no commission from it. '
    'Other pages on TrimAI may include affiliate links; if you sign up through one, TrimAI may earn a commission at '
    'no extra cost to you. Commissions never change our rankings or the prices we show. Prices are checked against '
    'official pages and dated. <a href="{base}affiliate-disclosure.html">Learn more</a><br>'
    '<span lang="ko">수익 구조 안내: 이 페이지에는 제휴 링크가 없으며, 모든 링크는 공식 사이트로 연결되고 클릭·가입으로 '
    'TrimAI가 수수료를 받지 않습니다. TrimAI의 다른 페이지에는 제휴 링크가 있을 수 있으며, 이를 통해 가입하시면 추가 비용 '
    '없이 TrimAI가 수수료를 받을 수 있지만 순위와 가격은 변경되지 않습니다. 가격은 공식 페이지에서 확인한 날짜와 함께 '
    '표시합니다.</span></div>'
)
DISC_BANNER_AFF = (
    '<div class="disclosure" role="note"><strong>How we make money:</strong> Some links on this page are '
    'affiliate links. If you sign up through them, TrimAI may earn a commission at no extra cost to you. '
    'Commissions never change our rankings or the prices we show. Prices are checked against official pages '
    'and dated. <a href="{base}affiliate-disclosure.html">Learn more</a><br>'
    '<span lang="ko">수익 구조 안내: 이 페이지의 일부 링크는 제휴 링크입니다. 이를 통해 가입하시면 추가 비용 없이 '
    'TrimAI가 수수료를 받을 수 있지만 순위와 가격은 변경되지 않습니다. 가격은 공식 페이지에서 확인한 날짜와 함께 표시합니다.</span></div>'
)
DISC_BANNER_AFF_LIST = (
    '<div class="disclosure" role="note"><strong>How we make money:</strong> Some tools listed on this page have '
    'affiliate links on their TrimAI pages (marked “Affiliate link”). If you sign up through one, TrimAI may earn a '
    'commission at no extra cost to you. Commissions never change our rankings or the prices we show. Prices are '
    'checked against official pages and dated. <a href="{base}affiliate-disclosure.html">Learn more</a><br>'
    '<span lang="ko">수익 구조 안내: 이 페이지에 소개된 일부 도구의 TrimAI 상세 페이지에는 제휴 링크가 있으며(‘Affiliate link’ 표시), '
    '이를 통해 가입하시면 추가 비용 없이 TrimAI가 수수료를 받을 수 있지만 순위와 가격은 변경되지 않습니다. 가격은 공식 '
    '페이지에서 확인한 날짜와 함께 표시합니다.</span></div>'
)

NAV_ITEMS = [
    ("tools", "tools/", "Tools"),
    ("models", "models/", "API models"),
    ("clean", "clean.html", "Text Cleaner"),
    ("cost", "cost.html", "Cost Calculator"),
]


def esc(value) -> str:
    return html.escape("" if value is None else str(value), quote=True)


def money(value) -> str:
    if value is None:
        return "—"
    return f"${value:,.2f}" if isinstance(value, float) else f"${value:,}"


def load_json(path: Path, required=True):
    if not path.exists():
        if required:
            sys.exit(f"[error] missing required file: {path}")
        return None
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def is_active_sponsored(tool: dict, today: str) -> bool:
    sp = tool.get("sponsored") or {}
    if not sp.get("tier") or not sp.get("start") or not sp.get("end"):
        return False
    return sp["start"] <= today <= sp["end"]


def affiliate_live(tool: dict) -> bool:
    """True only when TrimAI actually has an approved tracking link for this tool."""
    aff = tool.get("affiliate") or {}
    url = aff.get("affiliate_url")
    return aff.get("status") == "active" and isinstance(url, str) and url.startswith("https://")


def official_url(tool: dict) -> str:
    """Where an outbound click should land: approved affiliate URL if connected, else official page."""
    if affiliate_live(tool):
        return tool["affiliate"]["affiliate_url"]
    return (tool.get("pricing") or {}).get("price_source_url") or ""


def has_live_affiliate(tools: list) -> bool:
    return any(affiliate_live(t) for t in tools)


def disc_banner(base: str, tools: list) -> str:
    template = DISC_BANNER_AFF if has_live_affiliate(tools) else DISC_BANNER_NONE
    return template.format(base=base)


def disc_banner_list(base: str, tools: list) -> str:
    """Disclosure for list/comparison pages (cards link to tool pages, not directly to /go/)."""
    template = DISC_BANNER_AFF_LIST if has_live_affiliate(tools) else DISC_BANNER_NONE
    return template.format(base=base)


def site_footer(base: str) -> str:
    return f"""<footer class="site-footer">
  <p class="footer-disclosure">TrimAI is reader-supported. Some links on this site are affiliate links — if you sign up through them, TrimAI may earn a commission at no extra cost to you (<a href="{base}affiliate-disclosure.html">disclosure</a>). Paid placements, if any, are always labeled “Sponsored” or “Featured” and never affect rankings or price data. <span lang="ko">TrimAI는 독자 지원으로 운영되며 일부 링크는 제휴 링크입니다. 이를 통해 가입하시면 추가 비용 없이 TrimAI가 수수료를 받을 수 있습니다. 유료 배치는 항상 “Sponsored/Featured”로 표시하고 순위에 영향을 주지 않습니다.</span></p>
  <div class="footer-top">
    <a class="footer-brand" href="{base}"><img src="{base}favicon.svg" alt="TrimAI" width="20" height="20"><span>TrimAI</span></a>
    <nav class="footer-links" aria-label="Footer">
      <a href="{base}">Home</a>
      <a href="{base}tools/">Tools</a>
      <a href="{base}models/">API models</a>
      <a href="{base}clean.html">Text Cleaner</a>
      <a href="{base}cost.html">Cost Calculator</a>
      <a href="{base}affiliate-disclosure.html">Affiliate disclosure</a>
      <a href="{base}privacy.html">Privacy</a>
    </nav>
  </div>
  <p>Prices are estimates checked against official pages — verify on the vendor's page before buying.</p>
  <p>© 2026 TrimAI</p>
</footer>"""


def header(base: str, current: str = "") -> str:
    links = []
    for key, path, label in NAV_ITEMS:
        cur = ' aria-current="page"' if key == current else ""
        links.append(f'<a href="{base}{path}"{cur}>{label}</a>')
    return (
        '<header class="site-header"><div class="wrap header-inner">'
        f'<a class="brand" href="{base}" aria-label="TrimAI home"><img src="{base}favicon.svg" alt="TrimAI" width="30" height="30"><span>TrimAI</span></a>'
        f'<nav class="site-nav" aria-label="Main navigation">{"".join(links)}</nav>'
        '</div></header>'
    )


def page(title: str, description: str, base: str, body: str, canonical_path: str,
         jsonld: list | None = None, current: str = "") -> str:
    ld = ""
    if jsonld:
        ld = ('<script type="application/ld+json">'
              + json.dumps(jsonld, ensure_ascii=False).replace("</", "<\\/")
              + "</script>")
    canonical = base.rstrip("/") + "/" + canonical_path.lstrip("/")
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{esc(title)}</title>
<meta name="description" content="{esc(description)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="{esc(canonical)}">
<meta name="theme-color" content="#F5F6FA" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0B0D12" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="website">
<meta property="og:locale" content="en_US">
<meta property="og:site_name" content="TrimAI">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{esc(canonical)}">
<meta property="og:image" content="{base}og-image.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(title)}">
<meta name="twitter:description" content="{esc(description)}">
<meta name="twitter:image" content="{base}og-image.png">
<link rel="icon" type="image/svg+xml" href="{base}favicon.svg">
<link rel="apple-touch-icon" href="{base}apple-touch-icon.png">
<link rel="stylesheet" href="{base}assets/style.css">
<link rel="stylesheet" href="{base}assets/directory.css">
<!-- generated by scripts/build_directory.py; do not edit by hand -->
{ld}
</head>
<body class="dir-page">
{header(base, current)}
<main class="wrap">
{body}
</main>
<div class="wrap">
{site_footer(base)}
</div>
</body>
</html>
"""


def crumbs(base: str, items: list[tuple[str, str | None]]) -> str:
    """items: [(label, href or None for current page)]"""
    parts = []
    for i, (label, href) in enumerate(items):
        if i:
            parts.append('<span class="sep">/</span>')
        if href:
            parts.append(f'<a href="{esc(href)}">{esc(label)}</a>')
        else:
            parts.append(f'<span aria-current="page">{esc(label)}</span>')
    return f'<nav class="crumbs" aria-label="Breadcrumb">{"".join(parts)}</nav>'


def price_line(tool: dict) -> str:
    p = tool.get("pricing") or {}
    verified = p.get("price_verified_at")
    if verified and p.get("starts_at_usd_monthly") is not None:
        return f"From ${p['starts_at_usd_monthly']:,}/mo (verified {verified})"
    if verified:
        return f"Price verified {verified}"
    return "Price not yet verified"


def card(tool: dict, base: str, today: str) -> str:
    sponsored = is_active_sponsored(tool, today)
    badges = []
    if sponsored:
        badges.append('<span class="badge badge-sponsored">Featured · Sponsored</span>')
    if affiliate_live(tool):
        badges.append('<span class="badge badge-aff">Affiliate link</span>')
    badge_html = f'<div>{" ".join(badges)}</div>' if badges else ""
    return (
        f'<a class="tool-card" href="{base}tools/{esc(tool["slug"])}/">'
        f'{badge_html}'
        f'<h3>{esc(tool["name"])}</h3>'
        f'<p class="small muted">{esc(tool.get("one_liner",""))}</p>'
        f'<p class="small"><strong>{esc(price_line(tool))}</strong></p>'
        f'</a>'
    )


def sort_tools(tools: list, today: str) -> list:
    return sorted(tools, key=lambda t: (0 if is_active_sponsored(t, today) else 1, t["name"].lower()))


def cta_block(tool: dict, base: str) -> str:
    slug = tool["slug"]
    live = affiliate_live(tool)
    href = f"{base}go/{slug}/"
    if live:
        rel = ' rel="sponsored nofollow noopener" target="_blank"'
        note = "Affiliate link — TrimAI may earn a commission at no extra cost to you."
    else:
        rel = ' rel="noopener" target="_blank"'
        note = ("Plain official link — TrimAI has no affiliate link connected for this tool yet, so no commission is earned "
                "if you subscribe. /go/ currently redirects straight to the vendor's official page.")
    return (
        f'<div class="cta-row"><a class="btn" href="{esc(href)}"{rel}>Visit official site</a>'
        f' <a class="btn btn-secondary" href="{base}cost.html">Compare with API cost</a></div>'
        f'<p class="small muted">{esc(note)}</p>'
    )


def build_tool_page(tool: dict, tools: list, cats: dict, base: str, today: str) -> str:
    slug = tool["slug"]
    aff = tool.get("affiliate") or {}
    p = tool.get("pricing") or {}
    live = affiliate_live(tool)
    sponsored = is_active_sponsored(tool, today)
    cat_list = [cats[c] for c in tool.get("categories", []) if c in cats]
    cat_names = ", ".join(c["name"] for c in cat_list)
    first_cat = cat_list[0] if cat_list else None

    if p.get("plans"):
        pricing_rows = "".join(
            f"<tr><td>{esc(plan.get('name'))}</td><td>{money(plan.get('monthly_usd'))}</td></tr>"
            for plan in p["plans"]
        )
        pricing_table = (f'<div class="table-wrap"><table><thead><tr><th>Plan</th><th>Monthly (USD)</th></tr></thead>'
                         f'<tbody>{pricing_rows}</tbody></table></div>')
    elif p.get("price_verified_at"):
        pricing_table = '<p class="small muted">No plan prices are listed here yet — check the official pricing page for current plans.</p>'
    else:
        pricing_table = '<p class="small muted">Plan prices on this page are not verified yet. TrimAI only shows prices once they have been checked against the official pricing page.</p>'

    verified = p.get("price_verified_at") or "not yet verified"
    source_url = p.get("price_source_url") or "#"
    price_head = (f"Price verified: {esc(verified)}" if p.get("price_verified_at") else "Price: not yet verified")

    if aff.get("program"):
        aff_rows = f"""
<dl class="kv">
<dt>Program</dt><dd>{esc(aff.get('program'))}</dd>
<dt>Vendor program status</dt><dd>{esc(str(aff.get('status') or '').capitalize())}</dd>
<dt>Commission</dt><dd>{esc(aff.get('commission_summary') or '—')}</dd>
<dt>Type</dt><dd>{'Recurring' if aff.get('recurring') else 'One-time'}{(' · ' + str(aff.get('recurring_months')) + ' months') if aff.get('recurring') and aff.get('recurring_months') else (' · lifetime/unspecified' if aff.get('recurring') else '')}</dd>
<dt>Cookie window</dt><dd>{esc(str(aff.get('cookie_days')) + ' days' if aff.get('cookie_days') else 'Not published')}</dd>
<dt>Minimum payout</dt><dd>{esc('$' + str(aff.get('payout_min_usd')) if aff.get('payout_min_usd') not in (None, '') else 'Not published')}</dd>
<dt>Network</dt><dd>{esc(aff.get('network') or 'Direct')}</dd>
<dt>Payout methods</dt><dd>{esc(', '.join(aff.get('payout_methods') or []) or '—')}</dd>
<dt>Program terms verified</dt><dd>{esc(aff.get('verified_at'))} ({esc(aff.get('verification'))})</dd>
</dl>
<p class="small muted">{esc(aff.get('notes') or '')}</p>"""
        if live:
            aff_note = ("TrimAI is enrolled in this program: the link above is an affiliate link "
                        "(rel=\"sponsored nofollow\") and TrimAI may earn a commission at no extra cost to you.")
        else:
            aff_note = ("TrimAI is not enrolled in this vendor program yet — no affiliate tracking link is connected for this tool. "
                        "The link on this page is a plain official link and TrimAI earns no commission from it.")
    else:
        aff_rows = '<p class="small muted">No affiliate program is recorded for this listing.</p>'
        aff_note = "TrimAI has no affiliate link for this listing."

    alts = [t for t in sort_tools(tools, today) if t["slug"] != slug and set(t.get("categories", [])) & set(tool.get("categories", []))]
    alts_html = "".join(
        f'<li><a href="{base}tools/{esc(t["slug"])}/">{esc(t["name"])}</a> — {esc(t.get("one_liner",""))}</li>'
        for t in alts[:4]
    ) or "<li>None yet.</li>"
    best = "".join(f"<li>{esc(x)}</li>" for x in tool.get("best_for", []))
    avoid = "".join(f"<li>{esc(x)}</li>" for x in tool.get("avoid_if", []))

    badges = ""
    if sponsored:
        badges += f'<span class="badge badge-sponsored">Featured · Sponsored (paid placement {esc(tool["sponsored"]["start"])} → {esc(tool["sponsored"]["end"])})</span> '
    if live:
        badges += '<span class="badge badge-aff">Affiliate link connected</span>'

    if p.get("price_verified_at") and p.get("starts_at_usd_monthly") is not None:
        cost_answer = f"Plans start at ${p['starts_at_usd_monthly']}/month (verified {p['price_verified_at']})."
    elif p.get("price_verified_at"):
        cost_answer = "A price was checked on the official page, but no starting price is listed here yet."
    else:
        cost_answer = "TrimAI has not verified a current price for this tool yet. Check the official pricing page before buying."

    if live:
        money_answer = ("Yes — TrimAI may earn an affiliate commission if you sign up through our link, at no extra cost to you. "
                        "It never changes our ranking or the price shown.")
        money_box = ("This page exists to compare prices. Some links on this page are affiliate links; commissions never change "
                     "rankings or price data.")
        money_box_ko = "이 페이지는 가격 비교를 위해 존재합니다. 일부 링크는 제휴 링크일 수 있으며, 수수료는 순위와 가격 데이터에 영향을 주지 않습니다."
    else:
        money_answer = ("Not right now. TrimAI has no affiliate link connected for this tool yet; the link goes straight to the "
                        "official website and TrimAI earns no commission if you sign up. Some links may become affiliate links in "
                        "the future, and they will never change the ranking or the price shown.")
        money_box = ("TrimAI has no affiliate link connected for this tool yet. The button below goes to the official website and "
                     "TrimAI earns nothing if you subscribe right now. Some links may become affiliate links in the future; "
                     "commissions will never change our rankings or price data.")
        money_box_ko = ("이 페이지는 가격 비교를 위해 존재합니다. 현재 이 도구에는 제휴 링크가 연결되어 있지 않으며 버튼은 공식 사이트로 연결됩니다. "
                        "일부 링크는 제휴 링크로 전환될 예정이며, 수수료는 순위와 가격 데이터에 영향을 주지 않습니다.")

    faq = [
        {"q": f"How much does {tool['name']} cost?", "a": cost_answer},
        {"q": f"Does TrimAI earn money if I sign up for {tool['name']}?", "a": money_answer},
        {"q": f"Who is {tool['name']} best for?", "a": "; ".join(tool.get("best_for", [])) or "See the tool's official site."},
        {"q": f"Who should avoid {tool['name']}?", "a": "; ".join(tool.get("avoid_if", [])) or "No specific exclusions recorded."},
    ]
    faq_html = "".join(f"<details><summary><strong>{esc(f['q'])}</strong></summary><p>{esc(f['a'])}</p></details>" for f in faq)

    crumb_items = [("Home", base), ("Tools", base + "tools/")]
    if first_cat:
        crumb_items.append((first_cat["name"], f"{base}tools/{first_cat['slug']}/"))
    crumb_items.append((tool["name"], None))

    ld = [
        {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "TrimAI", "item": base},
            {"@type": "ListItem", "position": 2, "name": "Tools", "item": base + "tools/"},
            {"@type": "ListItem", "position": 3, "name": tool["name"], "item": base + f"tools/{slug}/"}]},
        {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": f["q"], "acceptedAnswer": {"@type": "Answer", "text": f["a"]}} for f in faq]},
    ]
    body = f"""
{disc_banner(base, [tool])}
{crumbs(base, crumb_items)}
{badges}
<h1>{esc(tool['name'])} <span class="small muted">by {esc(tool.get('vendor',''))}</span></h1>
<p>{esc(tool.get('one_liner',''))}</p>
<p lang="ko" class="muted">{esc(tool.get('one_liner_ko',''))}</p>
<div class="card"><h2>How TrimAI makes money</h2>
<p class="small">{esc(money_box)}</p>
<p class="small" lang="ko">{esc(money_box_ko)}</p>
<p class="small muted">Last reviewed {esc(tool.get('last_reviewed'))} · next review {esc(tool.get('next_review'))}.</p>
{cta_block(tool, base)}
</div>
<div class="card"><h2>Pricing</h2>
<p class="small muted">{price_head} · Source: <a href="{esc(source_url)}" rel="noopener" target="_blank">{esc(source_url)}</a></p>
{pricing_table}
<p class="small muted">{esc(p.get('price_note','') or '')}</p>
</div>
<div class="card"><h2>Best for</h2><ul>{best}</ul><h2>Avoid if</h2><ul>{avoid}</ul></div>
<div class="card"><h2>Vendor affiliate program</h2>
<p class="small muted">{esc(aff_note)}</p>
{aff_rows}</div>
<div class="card"><h2>Alternatives in {esc(cat_names)}</h2><ul>{alts_html}</ul></div>
<div class="card"><h2>FAQ</h2>{faq_html}</div>
"""
    return page(f"{tool['name']} pricing, plans and alternatives | TrimAI", tool.get("one_liner", ""), base, body,
                f"tools/{slug}/", ld, current="tools")


def build_category_page(cat: dict, tools: list, base: str, today: str) -> str:
    items = sort_tools([t for t in tools if cat["id"] in t.get("categories", [])], today)
    cards = "".join(card(t, base, today) for t in items) or '<p class="muted">No tools yet.</p>'
    body = f"""
{disc_banner_list(base, items)}
{crumbs(base, [("Home", base), ("Tools", base + "tools/"), (cat["name"], None)])}
<h1>{esc(cat['name'])}</h1>
<p>{esc(cat.get('description',''))}</p>
<p lang="ko" class="muted">{esc(cat.get('description_ko',''))}</p>
<div class="grid">{cards}</div>
"""
    ld = [{"@context": "https://schema.org", "@type": "ItemList", "name": cat["name"], "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "url": f"{base}tools/{t['slug']}/", "name": t["name"]}
        for i, t in enumerate(items)]}]
    return page(f"{cat['name']} tools compared by price | TrimAI", cat.get("description", ""), base, body,
                f"tools/{cat['slug']}/", ld, current="tools")


def build_tools_hub(tools: list, cats_doc: dict, base: str, today: str, updated_at: str) -> str:
    cats = sorted(cats_doc.get("categories", []), key=lambda c: c.get("order", 99))
    chips = "".join(
        f'<a class="chip" href="{base}tools/{esc(c["slug"])}/">{esc(c["name"])} <span class="muted">{esc(c.get("name_ko",""))}</span></a>'
        for c in cats
    )
    cards = "".join(card(t, base, today) for t in sort_tools(tools, today))
    if has_live_affiliate(tools):
        aff_line = ("Some outbound links are affiliate links (marked “Affiliate link”) and use "
                    "rel=\"sponsored nofollow\"; the rest are plain official links. Affiliate links never change "
                    "rankings or price data.")
    else:
        aff_line = "TrimAI has no affiliate links connected yet — outbound links are plain official links."
    body = f"""
{disc_banner_list(base, tools)}
<h1>AI tools compared by price</h1>
<p class="muted">Directory of AI writing, SEO, voice, video, presentation, automation and newsletter tools — with vendor affiliate program terms, free-plan notes and subscription-vs-API cost links. Data updated {esc(updated_at)}. English, with a Korean one-line summary on each page.</p>
<p class="small muted">Only prices checked against the official pricing page show a verification date; everything else is marked “Price not yet verified”. {aff_line}</p>
<div class="chips">{chips}</div>
<p><input id="q" class="search" type="search" placeholder="Filter tools…" aria-label="Filter tools"></p>
<div class="grid" id="grid">{cards}</div>
<script>
document.getElementById('q').addEventListener('input',function(e){{var q=e.target.value.toLowerCase();document.querySelectorAll('#grid .tool-card').forEach(function(c){{c.style.display=c.textContent.toLowerCase().indexOf(q)>-1?'':'none';}});}});
</script>
"""
    ld = [{"@context": "https://schema.org", "@type": "CollectionPage", "name": "TrimAI Tools Directory", "url": base + "tools/"}]
    return page("AI tools compared by price (2026) | TrimAI",
                "Compare AI writing, SEO, voice, video and automation tools by price, free plan and vendor affiliate program terms. Prices are shown with verification dates.",
                base, body, "tools/", ld, current="tools")


def build_model_page(m: dict, models_doc: dict, base: str) -> str:
    sub = models_doc["subscription_compare"]
    a = models_doc["assumption"]
    in_m, out_m = m["in_per_mtok"], m["out_per_mtok"]
    # 1,000 words ~= 1,333 tokens; same 40/60 input/output split as the calculator
    words_tokens = 1000 * 1000 / a["words_per_1000_tokens"]
    cost_1k_words = (words_tokens * a["input_share"]) / 1e6 * in_m + (words_tokens * a["output_share"]) / 1e6 * out_m
    per_msg = (a["days_per_month"] * 1200) * (a["input_share"] * in_m + a["output_share"] * out_m) / 1e6
    breakeven = round(sub["flat_usd_month"] / per_msg) if per_msg else None
    body = f"""
{disc_banner(base, [])}
{crumbs(base, [("Home", base), ("API models", base + "models/"), (m['name'], None)])}
<h1>{esc(m['name'])} API pricing &amp; cost per 1,000 words</h1>
<p class="muted">Provider: {esc(m['provider'])} · list price per 1M tokens checked {esc(m.get('verified_at'))} (<a href="{esc(m.get('source_url'))}" rel="noopener" target="_blank">official pricing</a>)</p>
<div class="card">
<div class="table-wrap"><table><thead><tr><th>Input / 1M tokens</th><th>Output / 1M tokens</th><th>Est. cost per 1,000 words*</th><th>Break-even vs {esc(sub['name'])} ${sub['flat_usd_month']}</th></tr></thead>
<tbody><tr><td>${in_m:.2f}</td><td>${out_m:.2f}</td><td>${cost_1k_words:.4f}</td><td>~{breakeven} messages/day</td></tr></tbody></table></div>
<p class="small muted">*Assumes 1,000 words ≈ 1,333 tokens, {int(a['input_share']*100)}% input / {int(a['output_share']*100)}% output, {a['days_per_month']}-day month, 1,200 tokens per message. Estimates only — run the <a href="{base}cost.html">cost calculator</a>. {esc(m.get('notes',''))}</p>
</div>
<div class="cta-row"><a class="btn" href="{base}cost.html">Open the AI cost calculator</a><a class="btn btn-secondary" href="{base}models/">All models</a></div>
"""
    ld = [{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "TrimAI", "item": base},
        {"@type": "ListItem", "position": 2, "name": "API models", "item": base + "models/"},
        {"@type": "ListItem", "position": 3, "name": m["name"], "item": base + f"models/{m['slug']}/"}]}]
    return page(f"{m['name']} API pricing: cost per 1,000 words & break-even | TrimAI",
                f"{m['name']} API list price is ${in_m:.2f}/${out_m:.2f} per 1M tokens (in/out). Compare cost per 1,000 words and the $20 subscription break-even.",
                base, body, f"models/{m['slug']}/", ld, current="models")


def build_models_hub(models_doc: dict, base: str) -> str:
    sub = models_doc["subscription_compare"]
    a = models_doc["assumption"]
    rows = ""
    for m in models_doc["models"]:
        in_m, out_m = m["in_per_mtok"], m["out_per_mtok"]
        wt = 1000 * 1000 / a["words_per_1000_tokens"]
        c = (wt * a["input_share"]) / 1e6 * in_m + (wt * a["output_share"]) / 1e6 * out_m
        per_msg = (a["days_per_month"] * 1200) * (a["input_share"] * in_m + a["output_share"] * out_m) / 1e6
        be = round(sub["flat_usd_month"] / per_msg)
        rows += f'<tr><td><a href="{base}models/{esc(m["slug"])}/">{esc(m["name"])}</a></td><td>{esc(m["provider"])}</td><td>${in_m:.2f}</td><td>${out_m:.2f}</td><td>${c:.4f}</td><td>~{be}</td></tr>'
    pairs = "".join(
        f'<li><a href="{base}models/vs/{a_}-vs-{b_}/">{esc(next(x["name"] for x in models_doc["models"] if x["slug"]==a_))} vs {esc(next(x["name"] for x in models_doc["models"] if x["slug"]==b_))}</a></li>'
        for a_, b_ in models_doc.get("comparison_pairs", []))
    body = f"""
{disc_banner(base, [])}
{crumbs(base, [("Home", base), ("API models", None)])}
<h1>AI API price comparison (Dec 2026 list prices)</h1>
<p class="muted">Input/output USD per 1M tokens, checked against official pricing pages. Estimates only. Prices change — confirm on the official pages.</p>
<div class="table-wrap"><table><thead><tr><th>Model</th><th>Provider</th><th>Input /1M</th><th>Output /1M</th><th>Cost per 1,000 words*</th><th>Break-even vs ${sub['flat_usd_month']}</th></tr></thead><tbody>{rows}</tbody></table></div>
<p class="small muted">*1,000 words ≈ 1,333 tokens; {int(a['input_share']*100)}% input / {int(a['output_share']*100)}% output; ~1,200 tokens per message. AI Overviews and Korean text can change token counts.</p>
<h2>Model comparisons</h2><ul>{pairs}</ul>
<div class="cta-row"><a class="btn" href="{base}cost.html">Open the AI cost calculator</a></div>
"""
    return page("AI API price comparison: cost per 1,000 words & $20 break-even | TrimAI",
                "Compare AI API list prices per 1M tokens and estimated cost per 1,000 words for GPT, Claude and Gemini models (Dec 2026 list prices).",
                base, body, "models/", current="models")


def build_model_vs(a: dict, b: dict, models_doc: dict, base: str) -> str:
    sub = models_doc["subscription_compare"]
    asm = models_doc["assumption"]
    wt = 1000 * 1000 / asm["words_per_1000_tokens"]

    def calc(m):
        c = (wt * asm["input_share"]) / 1e6 * m["in_per_mtok"] + (wt * asm["output_share"]) / 1e6 * m["out_per_mtok"]
        per_msg = (asm["days_per_month"] * 1200) * (asm["input_share"] * m["in_per_mtok"] + asm["output_share"] * m["out_per_mtok"]) / 1e6
        return c, round(sub["flat_usd_month"] / per_msg)

    ca, bea = calc(a)
    cb, beb = calc(b)
    if abs(ca - cb) < 1e-9:
        intro = f"At December 2026 list prices, {esc(a['name'])} and {esc(b['name'])} cost the same per 1,000 words (about ${ca:.4f}, estimates). Pick on writing style and context fit, not price."
    else:
        cheap, hi = (a, b) if ca < cb else (b, a)
        intro = f"At December 2026 list prices, <strong>{esc(cheap['name'])}</strong> is cheaper per 1,000 words (about ${min(ca, cb):.4f} vs ${max(ca, cb):.4f}, estimates)."
    body = f"""
{disc_banner(base, [])}
{crumbs(base, [("Home", base), ("API models", base + "models/"), (f"{a['name']} vs {b['name']}", None)])}
<h1>{esc(a['name'])} vs {esc(b['name'])}: API cost per 1,000 words</h1>
<p>{intro}</p>
<div class="card">
<div class="table-wrap"><table><thead><tr><th>Metric</th><th>{esc(a['name'])}</th><th>{esc(b['name'])}</th></tr></thead>
<tbody>
<tr><td>Input / 1M tokens</td><td>${a['in_per_mtok']:.2f}</td><td>${b['in_per_mtok']:.2f}</td></tr>
<tr><td>Output / 1M tokens</td><td>${a['out_per_mtok']:.2f}</td><td>${b['out_per_mtok']:.2f}</td></tr>
<tr><td>Est. cost per 1,000 words*</td><td>${ca:.4f}</td><td>${cb:.4f}</td></tr>
<tr><td>Break-even vs {esc(sub['name'])} ${sub['flat_usd_month']}</td><td>~{bea} messages/day</td><td>~{beb} messages/day</td></tr>
<tr><td>Official pricing</td><td><a href="{esc(a.get('source_url'))}" rel="noopener" target="_blank">source</a> ({esc(a.get('verified_at'))})</td><td><a href="{esc(b.get('source_url'))}" rel="noopener" target="_blank">source</a> ({esc(b.get('verified_at'))})</td></tr>
</tbody></table></div>
<p class="small muted">*1,000 words ≈ 1,333 tokens, {int(asm['input_share']*100)}% input / {int(asm['output_share']*100)}% output, 1,200 tokens/message, 30-day month. Estimates only. Price alone does not tell you which model writes better for your task — test both on your own sample.</p>
</div>
<div class="cta-row"><a class="btn" href="{base}cost.html">Run the full cost calculator</a></div>
"""
    return page(f"{a['name']} vs {b['name']}: API cost comparison (Dec 2026) | TrimAI",
                f"{a['name']} vs {b['name']} API pricing: cost per 1,000 words, input/output rates and $20 subscription break-even.",
                base, body, f"models/vs/{a['slug']}-vs-{b['slug']}/", current="models")


def affcell(t: dict) -> str:
    aff = t.get("affiliate") or {}
    if not aff.get("program"):
        return "No affiliate program recorded"
    status = aff.get("status")
    if status == "active":
        kind = "recurring" if aff.get("recurring") else "one-time"
        if affiliate_live(t):
            return f"Vendor program active — {aff.get('commission_summary')} ({kind}); TrimAI has an affiliate link connected"
        return f"Vendor program active — {aff.get('commission_summary')} ({kind}); TrimAI not enrolled yet (no link connected)"
    return f"Vendor program {status}"


def build_tool_vs(a: dict, b: dict, pair: dict, base: str, today: str, updated_at: str) -> str:
    if affiliate_live(a) or affiliate_live(b):
        aff_sentence = ("Some tools compared here have affiliate links on their TrimAI tool pages (marked "
                        "rel=\"sponsored nofollow\"); they never change rankings or price data.")
    else:
        aff_sentence = "TrimAI has no affiliate links connected — links are plain official links."
    body = f"""
{disc_banner_list(base, [a, b])}
{crumbs(base, [("Home", base), ("Tools", base + "tools/"), (f"{a['name']} vs {b['name']}", None)])}
<h1>{esc(a['name'])} vs {esc(b['name'])}</h1>
<p>{esc(pair.get('verdict_en', ''))}</p>
<div class="card">
<div class="table-wrap"><table><thead><tr><th></th><th><a href="{base}tools/{esc(a['slug'])}/">{esc(a['name'])}</a></th><th><a href="{base}tools/{esc(b['slug'])}/">{esc(b['name'])}</a></th></tr></thead>
<tbody>
<tr><td>One-liner</td><td>{esc(a.get('one_liner',''))}</td><td>{esc(b.get('one_liner',''))}</td></tr>
<tr><td>Best for</td><td>{esc('; '.join(a.get('best_for', [])))}</td><td>{esc('; '.join(b.get('best_for', [])))}</td></tr>
<tr><td>Avoid if</td><td>{esc('; '.join(a.get('avoid_if', [])))}</td><td>{esc('; '.join(b.get('avoid_if', [])))}</td></tr>
<tr><td>Pricing</td><td>{esc(price_line(a))}</td><td>{esc(price_line(b))}</td></tr>
<tr><td>Vendor affiliate program</td><td>{esc(affcell(a))}</td><td>{esc(affcell(b))}</td></tr>
</tbody></table></div>
<p class="small muted">Vendor affiliate program terms verified {esc(updated_at)}. Prices show their own verification date; “not yet verified” means TrimAI has not confirmed a current price on the official page yet. {esc(aff_sentence)}</p>
</div>
<div class="card"><h2>Try them</h2><div class="cta-row"><a class="btn" href="{base}tools/{esc(a['slug'])}/">{esc(a['name'])} details</a><a class="btn btn-secondary" href="{base}tools/{esc(b['slug'])}/">{esc(b['name'])} details</a></div></div>
"""
    return page(f"{a['name']} vs {b['name']}: pricing & which to pick (2026) | TrimAI",
                pair.get("description", ""), base, body, f"tools/vs/{a['slug']}-vs-{b['slug']}/", current="tools")


def build_go_stub(tool: dict, base: str) -> str:
    slug = tool["slug"]
    live = affiliate_live(tool)
    url = official_url(tool)
    rel = "sponsored nofollow noopener" if live else "noopener"
    if live:
        kind = "Affiliate link — TrimAI may earn a commission at no extra cost to you."
    else:
        kind = ("Plain official link — TrimAI has no affiliate link connected for this tool yet and earns no commission. "
                "This stub will point to an affiliate link only after a real approved tracking URL exists.")
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex,nofollow">
<meta http-equiv="refresh" content="0;url={esc(url)}">
<title>Redirecting to {esc(tool['name'])}…</title>
<link rel="stylesheet" href="{base}assets/style.css">
<link rel="stylesheet" href="{base}assets/directory.css">
<!-- generated by scripts/build_directory.py; do not edit by hand -->
</head>
<body class="dir-page">
<main class="wrap">
<div class="card redirect-card">
<h1>Redirecting to {esc(tool['name'])}…</h1>
<p><a class="btn" href="{esc(url)}" rel="{rel}" target="_blank">Continue to {esc(tool['name'])}</a></p>
<p class="small muted">{esc(kind)}</p>
<p class="small"><a href="{base}tools/{esc(slug)}/">Back to {esc(tool['name'])} details</a></p>
</div>
</main>
</body>
</html>
"""


def write(path: Path, text: str):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def validate(tools_doc: dict, models_doc: dict, cats_doc: dict, comparisons: list, today: str) -> list[str]:
    errors: list[str] = []
    cat_ids = {c["id"] for c in cats_doc.get("categories", [])}
    slugs = set()
    for t in tools_doc.get("tools", []):
        slug = t.get("slug", "")
        if not slug or not SLUG_RE.match(slug) or len(slug) > 60:
            errors.append(f"tool slug invalid: {slug!r}")
        if slug == "example-tool":
            errors.append("example-tool is demo-only and must not be in live data")
        if slug in slugs:
            errors.append(f"tool slug duplicate: {slug!r}")
        slugs.add(slug)
        for c in t.get("categories", []):
            if c not in cat_ids:
                errors.append(f"{slug}: unknown category {c!r}")
        if not t.get("best_for") or not t.get("avoid_if"):
            errors.append(f"{slug}: best_for/avoid_if required (thin page guard)")
        official = (t.get("pricing") or {}).get("price_source_url")
        if not official or not str(official).startswith("https://"):
            errors.append(f"{slug}: official https price_source_url required for /go/ redirect")
        aff = t.get("affiliate") or {}
        aff_url = aff.get("affiliate_url")
        if aff_url is not None:
            if not isinstance(aff_url, str) or not aff_url.startswith("https://"):
                errors.append(f"{slug}: affiliate_url must be null or an https URL")
            elif PLACEHOLDER_HOST_RE.search(aff_url):
                errors.append(f"{slug}: placeholder affiliate_url is not allowed (no fake affiliate links)")
            elif aff.get("status") != "active":
                errors.append(f"{slug}: affiliate_url set while affiliate.status is not active")
        if aff.get("status") == "active" and not aff.get("verified_at"):
            errors.append(f"{slug}: active affiliate without verified_at")
        if aff.get("status") == "active" and aff.get("recurring") and aff.get("recurring_months") is None:
            errors.append(f"{slug}: recurring affiliate needs recurring_months (0 = lifetime/unspecified)")
        if t.get("next_review") and t["next_review"] < today:
            print(f"[warn] {slug}: next_review {t['next_review']} is past {today}")
        if aff.get("status") == "active" and aff.get("verified_at") and aff["verified_at"] > today:
            errors.append(f"{slug}: verified_at in the future")
        if t.get("pricing", {}).get("price_verified_at") and t["pricing"]["price_verified_at"] > today:
            errors.append(f"{slug}: price_verified_at in the future")
    model_slugs = {m["slug"] for m in models_doc.get("models", [])}
    if len(model_slugs) != len(models_doc.get("models", [])):
        errors.append("model slug duplicate")
    for m in models_doc.get("models", []):
        if not SLUG_RE.match(m.get("slug", "")):
            errors.append(f"model slug invalid: {m.get('slug')!r}")
        if not isinstance(m.get("in_per_mtok"), (int, float)) or not isinstance(m.get("out_per_mtok"), (int, float)):
            errors.append(f"{m.get('slug')}: in/out per-mtok must be numbers")
        if not str(m.get("source_url", "")).startswith("https://"):
            errors.append(f"{m.get('slug')}: official https source_url required")
    for a, b in models_doc.get("comparison_pairs", []):
        if a not in model_slugs or b not in model_slugs:
            errors.append(f"model comparison pair unknown slug: {a} vs {b}")
        if a >= b:
            errors.append(f"model comparison pair must be alphabetical a<b: {a} vs {b}")
    for pair in comparisons:
        a, b = pair["a"], pair["b"]
        if a not in slugs or b not in slugs:
            errors.append(f"tool comparison unknown slug: {a} vs {b}")
        if a >= b:
            errors.append(f"tool comparison must be alphabetical a<b: {a} vs {b}")
        if not pair.get("verdict_en") or not pair.get("description"):
            errors.append(f"tool comparison {a} vs {b}: verdict_en/description required")
    return errors


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data", help="directory containing tools.json, models.json, categories.json")
    ap.add_argument("--out", default=".", help="site root output directory (default: current directory)")
    ap.add_argument("--base", default="https://wnrdmffkrn-wq.github.io/trimai/", help="site base URL with trailing slash")
    ap.add_argument("--today", default=date.today().isoformat())
    args = ap.parse_args()
    data = Path(args.data)
    out = Path(args.out)
    base = args.base if args.base.endswith("/") else args.base + "/"

    def data_file(name: str, required=True):
        for candidate in (data / f"{name}.json", data / f"{name}.example.json"):
            if candidate.exists():
                return load_json(candidate, required=required)
        if required:
            sys.exit(f"[error] missing required file: {data / (name + '.json')}")
        return None

    tools_doc = data_file("tools")
    models_doc = data_file("models")
    cats_doc = data_file("categories")
    comp_doc = data_file("comparisons", required=False) or {"comparisons": []}
    comparisons = comp_doc.get("comparisons", [])
    tools = tools_doc["tools"]
    cats = {c["id"]: c for c in cats_doc["categories"]}
    updated_at = tools_doc.get("updated_at", args.today)

    errors = validate(tools_doc, models_doc, cats_doc, comparisons, args.today)
    if errors:
        print("[error] validation failed:", file=sys.stderr)
        for e in errors:
            print(" -", e, file=sys.stderr)
        sys.exit(1)

    # (url, priority, changefreq)
    urls: list[tuple[str, str, str]] = []
    go_slugs: list[str] = []

    write(out / "tools/index.html", build_tools_hub(tools, cats_doc, base, args.today, updated_at))
    urls.append(("tools/", "0.9", "weekly"))
    for cid, c in sorted(cats.items(), key=lambda kv: kv[1].get("order", 99)):
        write(out / f"tools/{c['slug']}/index.html", build_category_page(c, tools, base, args.today))
        urls.append((f"tools/{c['slug']}/", "0.6", "monthly"))
    for t in tools:
        write(out / f"tools/{t['slug']}/index.html", build_tool_page(t, tools, cats, base, args.today))
        urls.append((f"tools/{t['slug']}/", "0.7", "monthly"))
        write(out / f"go/{t['slug']}/index.html", build_go_stub(t, base))
        go_slugs.append(t["slug"])
    by_slug = {t["slug"]: t for t in tools}
    for pair in comparisons:
        a, b = by_slug[pair["a"]], by_slug[pair["b"]]
        write(out / f"tools/vs/{a['slug']}-vs-{b['slug']}/index.html",
              build_tool_vs(a, b, pair, base, args.today, updated_at))
        urls.append((f"tools/vs/{a['slug']}-vs-{b['slug']}/", "0.5", "monthly"))

    write(out / "models/index.html", build_models_hub(models_doc, base))
    urls.append(("models/", "0.8", "weekly"))
    ms = {m["slug"]: m for m in models_doc["models"]}
    for m in models_doc["models"]:
        write(out / f"models/{m['slug']}/index.html", build_model_page(m, models_doc, base))
        urls.append((f"models/{m['slug']}/", "0.6", "monthly"))
    for a_, b_ in models_doc.get("comparison_pairs", []):
        write(out / f"models/vs/{a_}-vs-{b_}/index.html", build_model_vs(ms[a_], ms[b_], models_doc, base))
        urls.append((f"models/vs/{a_}-vs-{b_}/", "0.5", "monthly"))

    today = args.today
    sitemap = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<!-- TrimAI sitemap: existing pages + generated directory pages. Generated by scripts/build_directory.py. -->',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for path, priority, freq in STATIC_PAGES:
        sitemap.append(f"  <url><loc>{base}{path}</loc><lastmod>{today}</lastmod>"
                       f"<changefreq>{freq}</changefreq><priority>{priority}</priority></url>")
    for u, priority, freq in urls:
        sitemap.append(f"  <url><loc>{base}{u}</loc><lastmod>{today}</lastmod>"
                       f"<changefreq>{freq}</changefreq><priority>{priority}</priority></url>")
    sitemap.append("</urlset>")
    write(out / "sitemap.xml", "\n".join(sitemap) + "\n")

    lines = [
        "# TrimAI",
        "",
        "> Free AI text cleaner, AI cost calculator and price-verified directory of AI writing and content tools (English/Korean).",
        "",
        f"Updated: {updated_at}",
        "",
        "## Calculators",
        f"- [AI Cost Calculator]({base}cost.html): ChatGPT Plus / Claude Pro $20 vs API pricing for your usage.",
        f"- [AI text cleaner]({base}clean.html): strip markdown from AI replies in the browser.",
        f"- [AI tools directory]({base}tools/): AI writing, SEO, voice, video, presentation, automation and newsletter tools compared by price and vendor affiliate program terms.",
        "",
        "## API models",
        f"- [All models]({base}models/): list prices per 1M tokens, cost per 1,000 words and $20 break-even.",
    ]
    for m in models_doc["models"]:
        lines.append(f"- [{m['name']}]({base}models/{m['slug']}/): ${m['in_per_mtok']:.2f}/${m['out_per_mtok']:.2f} per 1M tokens in/out (checked {m.get('verified_at')})")
    lines += ["", "## Tools"]
    for t in sort_tools(tools, today):
        lines.append(f"- [{t['name']}]({base}tools/{t['slug']}/): {t.get('one_liner','')}")
    if has_live_affiliate(tools):
        live_slugs = ", ".join(t["slug"] for t in tools if affiliate_live(t))
        aff_llms = (f"TrimAI currently has affiliate links for these tools only: {live_slugs}. Their /go/ links go to "
                    "the vendor's affiliate tracking URL and use rel=\"sponsored nofollow\". Every other /go/ link is a plain "
                    "official link and TrimAI earns no commission from it. Affiliate links never change rankings or price data.")
    else:
        aff_llms = ("TrimAI has no affiliate links connected yet: every /go/ link is a plain official link and TrimAI earns "
                    "no commission right now. If affiliate links are added, they will use rel=\"sponsored nofollow\" and will "
                    "never change rankings or price data.")
    lines += [
        "",
        "## Notes",
        "- Prices are estimates checked against official pages; verify on the vendor's page before buying.",
        f"- {aff_llms}",
        "- Paid placements, if any, are always labeled Sponsored/Featured and never change rankings or price data.",
        f"- Affiliate disclosure: {base}affiliate-disclosure.html",
        f"- Privacy: {base}privacy.html",
    ]
    write(out / "llms.txt", "\n".join(lines) + "\n")

    live_aff = sum(1 for t in tools if affiliate_live(t))
    print(f"[ok] built {len(urls)} indexable directory URLs + {len(go_slugs)} redirect stubs into {out} "
          f"(static sitemap URLs: {len(STATIC_PAGES)}, live affiliate links: {live_aff})")


if __name__ == "__main__":
    main()
