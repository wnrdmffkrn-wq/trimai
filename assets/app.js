/* ==========================================================================
   TrimAI — shared i18n + tool logic
   No dependencies. Everything runs 100% in the browser (no network calls).
   ========================================================================== */
(function () {
  "use strict";

  var FX = 1400;
  var TOKENS_MAP = [0, 500, 1200, 3000];
  /* Official list prices per 1M tokens in USD (input / output), checked on the
     official OpenAI, Anthropic and Google Gemini pricing pages in December 2026.
     OpenAI: Standard short-context rates (up to 272K input tokens).
     Claude Haiku 5.5: rate for prompts up to 100,000 tokens. */
  var MODELS = [
    { name: "GPT-6 Luna", type: "api", inPrice: 0.10, outPrice: 0.50 },
    { name: "Claude Haiku 5.5", type: "api", inPrice: 0.10, outPrice: 0.50 },
    { name: "Gemini 3.5 Flash-Lite", type: "api", inPrice: 0.30, outPrice: 2.50 },
    { name: "GPT-6.2 Sol", type: "api", inPrice: 2.00, outPrice: 10.00 },
    { name: "Claude Sonnet 5.5", type: "api", inPrice: 2.00, outPrice: 10.00 },
    { name: "Gemini Neon", type: "api", inPrice: 3.00, outPrice: 15.00 },
    { name: "Gemini Carbon", type: "api", inPrice: 4.00, outPrice: 20.00 },
    { name: "GPT-6.3 Astra", type: "api", inPrice: 8.00, outPrice: 40.00 },
    { name: "Claude Fable 5.2", type: "api", inPrice: 8.00, outPrice: 40.00 },
    { name: "ChatGPT Plus / Claude Pro", type: "sub", flatUsd: 20.00 }
  ];

  var SAMPLE_EN = "## AI Draft \u2014 Quick Summary\n\nHi team! Here are the **key takeaways** from today\u2019s call.\n\n---\n\n* **Next Step** \u2014 Launch beta on Monday at 10 AM \u201Csharp\u201D\n* Check the [project brief](https://example.com) before Friday.\n* Feel free to reach out anytime!\n\n\nBest regards.";
  var SAMPLE_KO = "## AI \uc791\uc131 \ucd08\uc548 \u2014 \ud68c\uc758 \uc694\uc57d\n\n\uc548\ub155\ud558\uc138\uc694! **\uc624\ub298 \ud68c\uc758 \ud575\uc2ec \ub0b4\uc6a9**\uc744 \uc815\ub9ac\ud588\uc2b5\ub2c8\ub2e4.\n\n---\n\n* **\uc77c\uc815 \ud655\uc815** \u2014 \ub2e4\uc74c \uc8fc \uc6d4\uc694\uc77c \uc624\uc804 10\uc2dc \u201C\uc628\ub77c\uc778 \ud0a5\uc624\ud504\u201D\n* [\ucc38\uace0 \uc790\ub8cc](https://example.com) \ubbf8\ub9ac \ud655\uc778 \ubd80\ud0c1\ub4dc\ub9bd\ub2c8\ub2e4.\n* \ucd94\uac00 \uc9c8\ubb38\uc740 \uc5b8\uc81c\ub4e0 \u2018\ud3b8\ud558\uac8c\u2019 \ub9d0\uc500\ud574 \uc8fc\uc138\uc694!\n\n\n\uac10\uc0ac\ud569\ub2c8\ub2e4.";

  /* ------------------------------------------------------------------------
     Pure helpers (no DOM) — also exposed for tests via window.TrimAI
     ------------------------------------------------------------------------ */
  var CODE_TOKEN_RE = /\uE000(\d+)\uE001/g;

  function isAsciiAlnum(ch) {
    return !!ch && /[A-Za-z0-9]/.test(ch);
  }
  function isSpaceChar(ch) {
    return !ch || /\s/.test(ch);
  }
  function repeatChar(ch, n) {
    var out = "";
    for (var i = 0; i < n; i++) out += ch;
    return out;
  }

  /* Swap fenced code blocks (``` / ~~~) and inline code spans (`...`) for private-use
     placeholder tokens so the cleaning rules never rewrite code. Spans keep their inner
     text (backticks are dropped later only when the preset removes them), blocks are
     stored verbatim including their fence lines. */
  function protectCode(s) {
    var store = [];
    var lines = s.split("\n");
    var out = [];
    var fence = null;
    var buf = [];
    var i;
    for (i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!fence) {
        var m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
        if (m && !(m[1].charAt(0) === "`" && m[2].indexOf("`") !== -1)) {
          fence = { ch: m[1].charAt(0), len: m[1].length };
          buf = [line];
          continue;
        }
        out.push(line);
      } else {
        buf.push(line);
        var closeRe = new RegExp("^ {0,3}" + fence.ch + "{" + fence.len + ",}[ \\t]*$");
        if (closeRe.test(line)) {
          store.push({ type: "block", text: buf.join("\n") });
          out.push("\uE000" + (store.length - 1) + "\uE001");
          fence = null;
          buf = [];
        }
      }
    }
    if (fence) {
      store.push({ type: "block", text: buf.join("\n") });
      out.push("\uE000" + (store.length - 1) + "\uE001");
    }

    var joined = out.join("\n");
    var res = "";
    var p = 0;
    while (p < joined.length) {
      if (joined.charAt(p) !== "`") {
        res += joined.charAt(p);
        p++;
        continue;
      }
      var run = 0;
      while (joined.charAt(p + run) === "`") run++;
      var q = p + run;
      var closeAt = -1;
      while (q < joined.length) {
        if (joined.charAt(q) === "`") {
          var r = 0;
          while (joined.charAt(q + r) === "`") r++;
          if (r === run) { closeAt = q; break; }
          q += r;
        } else {
          q++;
        }
      }
      if (closeAt === -1) {
        res += joined.slice(p, p + run);
        p += run;
        continue;
      }
      var content = joined.slice(p + run, closeAt);
      if (content.length >= 2 && content.charAt(0) === " " && content.charAt(content.length - 1) === " " && /[^ ]/.test(content)) {
        content = content.slice(1, -1);
      }
      store.push({ type: "span", text: content, ticks: run, raw: joined.slice(p, closeAt + run) });
      res += "\uE000" + (store.length - 1) + "\uE001";
      p = closeAt + run;
    }
    return { text: res, store: store };
  }

  function restoreCode(s, store, keepTicks) {
    return s.replace(CODE_TOKEN_RE, function (m, idx) {
      var seg = store[Number(idx)];
      if (!seg) return m;
      if (seg.type === "span" && keepTicks) return seg.raw;
      return seg.text;
    });
  }

  /* Find the closing run of exactly `len` marker characters starting at `start`. */
  function findEmphasisClose(s, start, ch, len) {
    var j = start;
    while (j < s.length) {
      if (s.charAt(j) !== ch) { j++; continue; }
      var run = 0;
      while (s.charAt(j + run) === ch) run++;
      if (run === len) return j;
      j += run;
    }
    return -1;
  }

  /* Strip **bold**, *italic* and multi-word __bold__ emphasis. An opener is only
     accepted when nothing alphanumeric (ASCII letter/digit) sits right before it —
     so 2*3*4, 12*34*56 and 2**3**4 stay intact — and underscores are skipped when
     the wrapped word is an identifier-like token (__init__, __name__, ...). */
  function stripEmphasis(s, stats) {
    var out = "";
    var i = 0;
    var n = s.length;
    while (i < n) {
      var ch = s.charAt(i);
      if (ch !== "*" && ch !== "_") { out += ch; i++; continue; }
      var run = 0;
      while (i + run < n && s.charAt(i + run) === ch) run++;
      var L = -1;
      if (ch === "*" && run <= 3) L = run;
      else if (ch === "_" && run === 2) L = 2;
      var prev = i > 0 ? s.charAt(i - 1) : "";
      var replaced = false;
      if (L !== -1 && !isAsciiAlnum(prev) && prev !== "\\" && prev !== ch) {
        var innerStart = i + L;
        var next = s.charAt(innerStart);
        if (next && !isSpaceChar(next)) {
          var j = findEmphasisClose(s, innerStart, ch, L);
          if (j !== -1) {
            var after = s.charAt(j + L);
            var inner = s.slice(innerStart, j);
            if (!isAsciiAlnum(after) && after !== ch && inner.length &&
                !isSpaceChar(inner.charAt(0)) && !isSpaceChar(inner.charAt(inner.length - 1)) &&
                !/\n\s*\n/.test(inner) &&
                !(ch === "*" && L === 1 && inner.indexOf("\n") !== -1) &&
                !(ch === "_" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(inner))) {
              out += stripEmphasis(inner, stats);
              if (stats) stats.emphasis = (stats.emphasis || 0) + 1;
              i = j + L;
              replaced = true;
            }
          }
        }
      }
      if (!replaced) { out += s.slice(i, i + run); i += run; }
    }
    return out;
  }

  function runClean(raw, opts) {
    opts = opts || {};
    var stats = { emphasis: 0, heading: 0, rule: 0, link: 0, bullet: 0, codeSpans: 0, codeBlocks: 0 };
    var s = String(raw == null ? "" : raw).replace(/\r\n?/g, "\n");
    var preset = opts.preset || "email";
    var removeBold = opts.bold !== false;
    var fixDash = opts.dash !== false;
    var fixQuotes = opts.quotes !== false;
    var fixLines = opts.lines !== false;

    var prot = protectCode(s);
    s = prot.text;
    var si;
    for (si = 0; si < prot.store.length; si++) {
      if (prot.store[si].type === "span") stats.codeSpans++;
      else stats.codeBlocks++;
    }

    if (fixQuotes) s = s.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");
    if (fixDash) s = s.replace(/\s*[\u2014\u2013]\s*/g, " - ");

    if (preset !== "md") {
      s = s.replace(/^#{1,6}\s*/gm, function () { stats.heading++; return ""; });
      s = s.replace(/^\s*([-*_]){3,}\s*$/gm, function () { stats.rule++; return ""; });
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (m, label, url) { stats.link++; return label + " (" + url + ")"; });
      if (removeBold) s = stripEmphasis(s, stats);
      if (preset === "email") {
        s = s.replace(/^\s*[*+-]\s+/gm, function () { stats.bullet++; return "\u2022 "; });
      } else if (preset === "chat") {
        s = s.replace(/^\s*[*+-]\s+/gm, function () { stats.bullet++; return "- "; });
        s = s.replace(/\n{2,}/g, "\n");
      } else if (preset === "plain") {
        s = s.replace(/^\s*[*+-]\s+/gm, function () { stats.bullet++; return ""; });
        s = s.replace(/\s*\((https?:\/\/[^\s)]+)\)/g, " $1");
      }
    } else {
      s = s.replace(/^\s*\*\s+/gm, function () { stats.bullet++; return "- "; });
    }

    if (fixLines) {
      s = s.replace(/[ \t]+$/gm, "");
      s = s.replace(/\n{3,}/g, "\n\n");
    }
    s = s.replace(/^\s+|\s+$/g, "");
    return { text: restoreCode(s, prot.store, preset === "md"), stats: stats };
  }

  function cleanTextWith(raw, opts) {
    return runClean(raw, opts).text;
  }

  /* turns = average turns per conversation. Earlier turns are re-sent as input
     tokens on every later turn, so with T turns the average message carries
     tok * (T - 1) / 2 extra input tokens of history. T = 1 matches the
     single-turn model (no re-sent history). */
  function computeRows(msgs, lenIdx, turns) {
    var tok = TOKENS_MAP[lenIdx] || 1200;
    var T = Math.max(1, Math.round(Number(turns) || 1));
    var month = msgs * 30;
    var perMsgIn = 0.4 * tok + (tok * (T - 1)) / 2;
    var perMsgOut = 0.6 * tok;
    var inputTokens = month * perMsgIn;
    var outputTokens = month * perMsgOut;
    var historyTokens = month * ((tok * (T - 1)) / 2);
    var monthlyTokens = inputTokens + outputTokens;
    var inM = inputTokens / 1000000;
    var outM = outputTokens / 1000000;
    var rows = MODELS.map(function (m) {
      return {
        name: m.name,
        type: m.type,
        usd: m.type === "sub" ? m.flatUsd : inM * m.inPrice + outM * m.outPrice
      };
    });
    rows.sort(function (a, b) { return a.usd - b.usd; });
    return {
      monthlyTokens: monthlyTokens,
      inputTokens: inputTokens,
      outputTokens: outputTokens,
      historyTokens: historyTokens,
      turns: T,
      rows: rows
    };
  }

  /* ------------------------------------------------------------------------
     Copy dictionary (en is the static/default page language, ko is swapped in)
     ------------------------------------------------------------------------ */
  var I18N = {
    en: {
      "meta.hub.title": "TrimAI — Free AI Text Cleaner & AI Cost Calculator",
      "meta.hub.desc": "Clean messy ChatGPT or Claude text in one click and compare ChatGPT Plus and Claude Pro with API costs. Free, instant, private — runs in your browser.",
      "meta.clean.title": "AI Text Cleaner — Remove Markdown & Asterisks from ChatGPT Text | TrimAI",
      "meta.clean.desc": "Paste AI-generated text and remove bold asterisks, # headings, and markdown in one click. Free AI text cleaner that runs 100% in your browser — no sign-up, no upload.",
      "meta.cost.title": "AI Cost Calculator — ChatGPT Plus vs API & Claude Pro vs API | TrimAI",
      "meta.cost.desc": "Compare ChatGPT Plus ($20) and Claude Pro with pay-as-you-go API pricing for your daily usage. Free AI subscription cost calculator with Light, Regular, and Heavy presets.",
      "meta.paste.title": "ChatGPT Paste Cleaner — Remove Markdown From a ChatGPT Copy & Paste | TrimAI",
      "meta.paste.desc": "Paste a ChatGPT or Claude reply to remove ** asterisks, # headings, --- rules, and messy blank lines in one click. Free, private, 100% in your browser.",
      "meta.vs.title": "Claude vs ChatGPT vs Gemini API Cost Calculator — $20 Break-Even | TrimAI",
      "meta.vs.desc": "Compare Claude, ChatGPT, and Gemini API prices for your daily usage and see where the $20 ChatGPT Plus or Claude Pro plan breaks even. Free and in-browser.",

      "nav.aria": "Main navigation",
      "nav.home": "Home",
      "nav.clean": "Text Cleaner",
      "nav.cost": "Cost Calculator",
      "nav.tools": "Tools",
      "brand.aria": "TrimAI home",
      "lang.btn": "한국어",
      "lang.aria": "Switch language to Korean",
      "crumbs.aria": "Breadcrumb",
      "crumb.home": "Home",
      "crumb.clean": "AI Text Cleaner",
      "crumb.cost": "AI Cost Calculator",
      "crumb.paste": "ChatGPT Paste Cleaner",
      "crumb.vs": "Claude vs ChatGPT vs Gemini API Cost",

      "footer.aria": "Footer",
      "footer.tagline": "Free AI text cleaner & AI cost calculator. Everything runs in your browser.",
      "footer.privacy": "All processing happens on your device. No text is uploaded or stored.",
      "footer.estimate": "Costs are estimates — check official pricing pages before deciding.",
      "footer.disclosure": "Affiliate Disclosure",
      "footer.privacyPolicy": "Privacy Policy",
      "footer.rights": "© 2026 TrimAI",
      "footer.feedback.title": "Found a bug or have a feature idea?",
      "footer.feedback.email": "Send feedback (Email)",
      "footer.feedback.github": "GitHub Issues",
      "footer.channels.label": "More from the same team",
      "footer.channels.blog": "챙김사전 Blog",
      "footer.channels.youtube": "챙김사전 YouTube",

      "hub.kicker": "TRIMAI · FREE · NO SIGN-UP",
      "hub.h1": "AI text cleaner & AI cost calculator",
      "hub.sub": "Paste any ChatGPT, Claude, or Gemini reply to strip messy formatting in one click — or compare ChatGPT Plus and Claude Pro with API pricing in seconds. Everything runs privately in your browser.",
      "hub.badge1": "100% in-browser",
      "hub.badge2": "No sign-up",
      "hub.badge3": "Free forever",
      "hub.demo.aria": "Example: messy AI text becomes clean text in one click. The cost calculator compares a $20 flat plan with $6.12 of API usage.",
      "hub.demo.before": "Pasted AI text",
      "hub.demo.after": "Cleaned",
      "hub.demo.count": "180 → 161 chars",
      "hub.demo.l1": "Meeting notes",
      "hub.demo.l2": "Key point",
      "hub.demo.l3": "launch Monday",
      "hub.demo.l4": "See details",
      "hub.demo.cost": "Cost calc · 25 msgs/day",
      "hub.demo.flat": "Flat $20/mo",
      "hub.demo.api": "API $6.12/mo",
      "hub.demo.save": "−69%",
      "tab.cleaner": "AI Text Cleaner",
      "tab.cost": "AI Cost Calculator",
      "tabs.aria": "Choose a tool",
      "panel.cleaner.aria": "AI text cleaner",
      "panel.cost.aria": "AI cost calculator",
      "panel.cleaner.link": "Open the full AI Text Cleaner page →",
      "panel.cost.link": "Open the full AI Cost Calculator page →",
      "hub.explore.title": "Two focused tools, one clean workspace",
      "hub.explore.lead": "Bookmark whichever page you use most — each tool has its own quick guide and FAQ.",
      "hub.card.clean.title": "AI Text Cleaner",
      "hub.card.clean.desc": "Remove asterisks, # headings, links, and stray blank lines from ChatGPT, Claude, Gemini, or Notion text. Paste, clean, copy — done.",
      "hub.card.clean.go": "Open the text cleaner →",
      "hub.card.cost.title": "AI Cost Calculator",
      "hub.card.cost.desc": "ChatGPT Plus vs API, Claude Pro vs API: see your estimated monthly bill for Light, Regular, and Heavy usage and find the cheapest route.",
      "hub.card.cost.go": "Open the cost calculator →",

      "c.inLabel": "Original AI text",
      "c.outLabel": "Clean result",
      "c.sample": "Sample",
      "c.clear": "Clear",
      "c.inputAria": "AI text to clean",
      "c.outputAria": "Cleaned text",
      "c.pEmail": "Email · Docs",
      "c.pChat": "Chat · Slack",
      "c.pPlain": "Plain text",
      "c.pMd": "Markdown",
      "c.optOpen": "Options ▾",
      "c.optClosed": "Options ▸",
      "c.optBold": "Remove **bold** asterisks",
      "c.optDash": "Em-dash (—) → -",
      "c.optQuotes": "Straighten curly quotes",
      "c.optLines": "Trim extra blank lines",
      "c.copy": "Copy clean text",
      "c.download": "Download .txt",
      "c.copied": "Copied to clipboard!",
      "c.downloaded": "Saved as a .txt file",
      "c.selectedHint": "Selected — press Ctrl/⌘+C to copy",
      "c.emptyHint": "Paste an AI reply on the left and it will be cleaned instantly.",
      "c.chars": " chars",
      "c.statsLine": function (st) {
        var changed = [];
        if (st.emphasis) changed.push(st.emphasis + (st.emphasis === 1 ? " emphasis mark" : " emphasis marks"));
        if (st.heading) changed.push(st.heading + (st.heading === 1 ? " heading" : " headings"));
        if (st.rule) changed.push(st.rule + (st.rule === 1 ? " divider line" : " divider lines"));
        if (st.link) changed.push(st.link + (st.link === 1 ? " link" : " links"));
        if (st.bullet) changed.push(st.bullet + (st.bullet === 1 ? " bullet" : " bullets"));
        var kept = [];
        if (st.codeSpans) kept.push(st.codeSpans + (st.codeSpans === 1 ? " code span" : " code spans"));
        if (st.codeBlocks) kept.push(st.codeBlocks + (st.codeBlocks === 1 ? " code block" : " code blocks"));
        var parts = [];
        if (changed.length) parts.push("Cleaned: " + changed.join(", ") + ".");
        if (kept.length) parts.push("Left as-is: " + kept.join(", ") + ".");
        return parts.join(" ");
      },

      "k.heroKicker": "API vs flat $20 plan for this usage",
      "k.currencyAria": "Switch currency between KRW and USD",
      "k.curKrw": "₩ KRW",
      "k.curUsd": "$ USD",
      "k.qLight": "Light",
      "k.qLightSub": "6 msgs/day",
      "k.qMid": "Regular",
      "k.qMidSub": "25 msgs/day",
      "k.qHeavy": "Heavy",
      "k.qHeavySub": "100 msgs/day",
      "k.sMsgs": "Messages per day",
      "k.sLen": "Average message length",
      "k.sTurns": "Turns per conversation",
      "k.turnsFmt": function (n) { return n === 1 ? "1 turn (new chat each message)" : n + " turns (history re-sent)"; },
      "k.turnsHint": "In a multi-turn chat, every new message re-sends the earlier turns as input tokens. 1 = no history (each message starts a new chat); 4–6 is typical for a real conversation.",
      "k.len1": "Short (500 tokens)",
      "k.len2": "Medium (1,200 tokens)",
      "k.len3": "Long (3,000 tokens)",
      "k.msgUnit": "/day",
      "k.monthlyPrefix": "Est. monthly: ~",
      "k.monthlySuffix": "M tokens",
      "k.historyNoteFmt": function (m) { return " (incl. " + m + "M re-sent history)"; },
      "k.bestTag": "Lowest",
      "k.subTag": "Flat",
      "k.apiTag": "API",
      "k.refTag": "Verdict compares",
      "k.verdictApiFmt": function (model) { return "Pay-as-you-go wins vs " + model; },
      "k.verdictSubFmt": function (model) { return "Flat $20 plan wins vs " + model; },
      "k.saveFmt": function (model, price, save) { return model + " API: about " + price + "/mo — save about " + save + "/mo vs a flat $20 plan."; },
      "k.subDescFmt": function (model, price, extra) { return model + " API at this usage costs about " + price + "/mo — about " + extra + " more than a flat $20 plan."; },
      "k.cheapestFmt": function (model, price) { return "Cheapest API overall: " + model + " · " + price + "/mo"; },
      "k.cheapestBelow": " — still below the $20 flat plan.",
      "k.cheapestAbove": " — the $20 flat plan is cheaper than every API model.",
      "k.note": "* Estimates only: 40% input / 60% output tokens, 30-day month, $1 = 1,400 KRW (estimate). Input tokens include earlier turns re-sent when Turns per conversation is above 1. Prompt-caching discounts (cached input pricing) and reasoning tokens are not modeled. Prices checked against the official OpenAI, Anthropic, and Google pricing pages in December 2026. Check each provider's official pricing page for current rates.",
      "k.updated": "Updated Dec 2026",
      "k.listTitle": "Estimated monthly cost",
      "k.tabsAria": "Usage presets",

      "cp.kicker": "FREE AI TEXT CLEANER · 100% IN-BROWSER",
      "cp.h1": "AI Text Cleaner — remove markdown & asterisks from ChatGPT text",
      "cp.sub": "Paste any AI reply below. TrimAI strips bold asterisks, # headings, links, and messy blank lines, then copies a clean, send-ready version — privately, inside your browser.",
      "cp.how.title": "How to use the AI text cleaner",
      "cp.how.1.t": "Paste the reply",
      "cp.how.1.d": "Copy text from ChatGPT, Claude, Gemini, or any chat app and paste it into the box above.",
      "cp.how.2.t": "Pick a preset",
      "cp.how.2.d": "Email · Docs keeps tidy • bullets, Chat flattens blank lines for Slack, Plain text drops symbols, and Markdown keeps markdown intact.",
      "cp.how.3.t": "Copy clean text",
      "cp.how.3.d": "The result updates as you type. Press Copy clean text — or Download .txt to save it as a file — and paste it anywhere: email, docs, Notion, or KakaoTalk.",
      "cp.clean.title": "What the cleaner removes",
      "cp.clean.lead": "Every option runs locally in JavaScript. Turn any rule off under Options.",
      "cp.f1.t": "Bold and italic asterisks",
      "cp.f1.d": "Strips **bold** and *italic* wrappers — and multi-word __…__ emphasis — while keeping the words. Code spans, fenced code blocks, and identifiers like __init__ or *.py are left untouched.",
      "cp.f2.t": "Markdown headings",
      "cp.f2.d": "Removes #, ##, and ### prefixes at the start of lines so headings read like plain sentences.",
      "cp.f3.t": "Horizontal rules",
      "cp.f3.d": "Deletes --- and *** divider lines that clutter pasted AI answers.",
      "cp.f4.t": "Links and inline code",
      "cp.f4.d": "Turns [label](url) into label (url) and removes the backticks around `inline code`; the code itself, and anything inside a fenced code block, is kept exactly as written.",
      "cp.f5.t": "Smart quotes and em-dashes",
      "cp.f5.d": "Curly quotes become straight quotes and long dashes (—) become simple hyphens (-).",
      "cp.f6.t": "Extra blank lines",
      "cp.f6.d": "Trims trailing spaces and collapses runs of empty lines into clean paragraph breaks.",
      "cp.faq.title": "AI text cleaner FAQ",
      "faq.c1.q": "How do I remove asterisks from ChatGPT text?",
      "faq.c1.a": "Paste the ChatGPT reply into the cleaner above. The “Remove **bold** asterisks” option is on by default, so double and single asterisks around bold and italic words disappear as you type — while numbers like 2*3*4, code spans, fenced code blocks, and identifiers such as __init__ or *.py stay untouched. Then press “Copy clean text” to copy the result, or “Download .txt” to save it as a file.",
      "faq.c2.q": "Is this AI text cleaner free?",
      "faq.c2.a": "Yes. TrimAI is free to use, with no sign-up, no login, and no limit on how many times you clean text.",
      "faq.c3.q": "Is my text uploaded or stored anywhere?",
      "faq.c3.a": "No. The cleaning runs entirely in your browser with JavaScript. Nothing you paste is sent to a server or saved.",
      "faq.c4.q": "Does it work with Claude, Gemini, and Notion text?",
      "faq.c4.a": "Yes. Any text with markdown-style formatting — ChatGPT, Claude, Gemini, Copilot, or copied Notion pages — is handled the same way.",
      "faq.c5.q": "What is the difference between the presets?",
      "faq.c5.a": "Email · Docs turns bullets into • for messages and documents. Chat · Slack tightens blank lines for chat apps. Plain text removes bullet symbols and flattens links. Markdown keeps markdown formatting and only tidies bullets and line spacing.",
      "faq.c6.q": "Can I keep markdown formatting on purpose?",
      "faq.c6.a": "Yes. Choose the Markdown preset to keep #, **, and links as they are; only bullet symbols and extra blank lines are tidied.",
      "faq.c7.q": "Does it work with Korean or other languages?",
      "faq.c7.a": "Yes. The cleaner only touches formatting symbols, so Korean, English, and any other language are cleaned the same way — nothing is translated or rewritten.",
      "cp.privacy.title": "Private by design",
      "cp.privacy.body": "TrimAI has no server-side processing and no analytics script on this page. Your text never leaves the device — you can even save this page and use it offline.",

      "hub.guides.title": "Guides",
      "hub.guide.paste.t": "Remove markdown from a ChatGPT paste",
      "hub.guide.paste.d": "Copy clean plain text from ChatGPT or Claude — no ** asterisks, # headings, or messy line spacing.",
      "hub.guide.vs.t": "Claude vs ChatGPT vs Gemini API costs",
      "hub.guide.vs.d": "Compare Claude, ChatGPT, and Gemini per-token prices and see where the $20 flat plan breaks even.",
      "hub.guide.tools.t": "AI tools & API pricing directory",
      "hub.guide.tools.d": "Compare AI writing, SEO, voice, video and automation tools by price, free plan and vendor affiliate program terms — with verification dates.",

      "cp.related.paste": "Pasting from ChatGPT? Open the ChatGPT paste cleaner guide →",
      "kp.related.vs": "Compare Claude, ChatGPT, and Gemini API prices and the $20 break-even →",

      "pp.kicker": "FREE CHATGPT PASTE CLEANER · 100% IN-BROWSER",
      "pp.h1": "ChatGPT Paste Cleaner — remove markdown from a copy & paste",
      "pp.sub": "Copied a reply from ChatGPT or Claude and got ** asterisks, # headings, and odd blank lines? Paste it below. TrimAI strips the markdown and tidies line spacing as you type, then gives you plain text ready for email, Notion, KakaoTalk, or Slack — privately, in your browser.",
      "pp.more.clean": "Open the full AI Text Cleaner page →",
      "pp.how.title": "How to clean a ChatGPT paste in 3 steps",
      "pp.how.1.t": "Copy the reply",
      "pp.how.1.d": "Use the copy button on a ChatGPT, Claude, Gemini, or Copilot answer. Markdown symbols like ** and # often come along for the ride.",
      "pp.how.2.t": "Paste it into the box above",
      "pp.how.2.d": "Plain text is selected by default on this page. Switch to Chat · Slack for messaging apps or Email · Docs for mail and documents.",
      "pp.how.3.t": "Copy clean text",
      "pp.how.3.d": "Press Copy clean text — or Download .txt to save it as a file — and paste it into Gmail, Outlook, Notion, Google Docs, KakaoTalk, or Slack. Nothing leaves your browser.",
      "pp.why.title": "Why copied ChatGPT text looks broken",
      "pp.why.p1": "ChatGPT and Claude write answers in Markdown: **bold**, # headings, --- dividers, bullet lists, and [links](url). When you copy the reply — especially with the Copy button or from a plain-text view — those symbols can land in your clipboard and show up as clutter in email, Word, Hangul, or a chat app.",
      "pp.why.p2": "Copied text can also carry curly quotes, em-dashes, trailing spaces, and runs of extra blank lines. TrimAI normalizes line endings, trims trailing spaces, collapses runs of blank lines, and can tighten spacing further with the Chat · Slack preset. It only edits formatting — your words and language stay exactly as written.",
      "pp.clean.title": "What this paste cleaner removes",
      "pp.clean.lead": "Every rule runs locally in JavaScript on this page. Turn any of them off under Options.",
      "pp.f1.t": "Bold and italic asterisks",
      "pp.f1.d": "Strips **bold** and *italic* wrappers — and multi-word __…__ emphasis — while keeping the words. Code spans, fenced code blocks, and identifiers like __init__ or *.py are left untouched.",
      "pp.f2.t": "Headings and divider lines",
      "pp.f2.d": "Removes #, ##, and ### prefixes at the start of lines and deletes --- and *** divider lines.",
      "pp.f3.t": "Links and inline code",
      "pp.f3.d": "Turns [label](url) into label (url) and removes the backticks around `inline code`; the code itself, and anything inside a fenced code block, is kept exactly as written.",
      "pp.f4.t": "Bullets matched to your preset",
      "pp.f4.d": "Email · Docs turns * and - bullets into •, Chat · Slack uses -, and Plain text drops the bullet symbols entirely.",
      "pp.f5.t": "Blank lines and trailing spaces",
      "pp.f5.d": "Collapses runs of empty lines into one clean paragraph gap, trims trailing spaces, and normalizes line endings.",
      "pp.f6.t": "Curly quotes and em-dashes",
      "pp.f6.d": "Curly quotes become straight quotes and long dashes (—) become a simple hyphen (-).",
      "pp.presets.title": "Which preset should I use?",
      "pp.presets.lead": "All four presets above are the same ones used on the AI Text Cleaner page — pick the one that matches where you are pasting.",
      "pp.preset.plain.t": "Plain text",
      "pp.preset.plain.d": "Strips every markdown symbol, drops bullet characters, and turns links into plain URLs. Best for forms, notes, or apps that show raw symbols.",
      "pp.preset.chat.t": "Chat · Slack",
      "pp.preset.chat.d": "Keeps - bullets and removes blank lines between lines, so replies paste neatly into KakaoTalk, Slack, Discord, or Teams.",
      "pp.preset.email.t": "Email · Docs",
      "pp.preset.email.d": "Uses • bullets and keeps one blank line between paragraphs — tidy for Gmail, Outlook, Word, or Google Docs.",
      "pp.preset.md.t": "Markdown",
      "pp.preset.md.d": "Keeps #, **, and links intact and only tidies bullet symbols and extra blank lines, for Notion, Obsidian, or GitHub.",
      "pp.faq.title": "ChatGPT paste cleaner FAQ",
      "faq.p1.q": "How do I remove markdown from a ChatGPT paste?",
      "faq.p1.a": "Paste the copied reply into the cleaner at the top of this page. The Plain text preset is selected by default here, and the “Remove **bold** asterisks” option is on, so asterisks, # headings, --- rules, backticks, and links are cleaned as you type — while numbers like 2*3*4, code spans, fenced code blocks, and identifiers such as __init__ or *.py stay untouched. Press “Copy clean text” to copy the result, or “Download .txt” to save it as a file.",
      "faq.p2.q": "Why does my ChatGPT text paste with asterisks and # symbols?",
      "faq.p2.a": "ChatGPT and Claude format answers in Markdown. When you copy a reply, the **, #, -, and --- markers can be copied along with the words, and email editors, documents, and chat apps show them as raw characters. TrimAI removes those markers without changing your text.",
      "faq.p3.q": "How do I fix broken line breaks when pasting ChatGPT text?",
      "faq.p3.a": "Paste the text here and pick the Chat · Slack preset to remove blank lines between lines, or keep Email · Docs to leave one clean paragraph gap. TrimAI also normalizes line endings, trims trailing spaces, and collapses runs of blank lines — it does not rewrap, translate, or rewrite your sentences.",
      "faq.p4.q": "Does it work for Claude, Gemini, and Copilot replies too?",
      "faq.p4.a": "Yes. ChatGPT, Claude, Gemini, Copilot, and copied Notion pages use the same markdown-style formatting, so the same cleaner handles them all.",
      "faq.p5.q": "Which preset should I use for KakaoTalk, Slack, or email?",
      "faq.p5.a": "Use Chat · Slack for KakaoTalk, Slack, Discord, and Teams: it keeps short - bullets and removes blank lines. Use Email · Docs for Gmail, Outlook, Word, or Google Docs: it switches to • bullets and keeps one blank line between paragraphs. Use Plain text when you want every formatting symbol gone.",
      "faq.p6.q": "Is my pasted ChatGPT text uploaded or stored?",
      "faq.p6.a": "No. The cleaner runs entirely in your browser with JavaScript. Nothing you paste is sent to a server, saved, or logged — you can even save this page and use it offline.",
      "faq.p7.q": "Can I keep markdown formatting on purpose?",
      "faq.p7.a": "Yes. Choose the Markdown preset to keep #, **, and links as written; only bullet symbols and extra blank lines are tidied. You can also turn off individual rules under Options.",
      "faq.p8.q": "Does it work with Korean text and other languages?",
      "faq.p8.a": "Yes. TrimAI only changes formatting symbols, so Korean, English, and other languages are cleaned the same way. Nothing is translated or rewritten.",
      "pp.privacy.title": "Private by design",
      "pp.privacy.body": "TrimAI has no server-side processing and no analytics script on this page. Your pasted text never leaves the device — you can save this page and use it offline.",
      "pp.related.title": "Related tools and guides",
      "pp.related.clean.t": "AI Text Cleaner",
      "pp.related.clean.d": "The full cleaner page with every option, guide, and FAQ — the same tool as above.",
      "pp.related.cost.t": "AI Cost Calculator",
      "pp.related.cost.d": "Compare ChatGPT Plus and Claude Pro with API pricing for your daily usage.",
      "pp.related.vs.t": "Claude vs ChatGPT vs Gemini API cost",
      "pp.related.vs.d": "Per-token prices side by side and the $20 flat-plan break-even by usage.",

      "vp.kicker": "CLAUDE VS CHATGPT VS GEMINI · API COST CALCULATOR",
      "vp.h1": "Claude vs ChatGPT vs Gemini API cost calculator",
      "vp.sub": "Pick how much you chat to see monthly API costs for Claude, ChatGPT (GPT-6.3 Astra, GPT-6.2 Sol, GPT-6 Luna), and Gemini side by side — and whether a flat $20/month plan like ChatGPT Plus or Claude Pro is cheaper for your habits.",
      "vp.more.cost": "Open the full AI Cost Calculator page →",
      "vp.compare.title": "Claude vs ChatGPT vs Gemini: API price comparison",
      "vp.compare.lead": "Official list prices per 1 million tokens in USD, checked on the official OpenAI, Anthropic, and Google Gemini pricing pages in December 2026 and built into the calculator on this page. Output tokens cost more than input on every model, so longer answers dominate the bill.",
      "vp.compare.col1": "Model",
      "vp.compare.col2": "Provider",
      "vp.compare.col3": "Input / 1M tokens",
      "vp.compare.col4": "Output / 1M tokens",
      "vp.compare.col5": "Est. monthly at Regular*",
      "vp.compare.note": "* Monthly figures assume 25 messages a day at 1,200 tokens each, 40% input / 60% output tokens, a 30-day month, and single-turn chats (Turns per conversation = 1, no re-sent history). KRW uses a fixed $1 = 1,400 KRW estimate. OpenAI prices are Standard short-context rates (up to 272K input tokens); Claude Haiku 5.5 is shown at its ≤100K-token prompt rate.",
      "vp.break.title": "Where does the $20/month plan break even?",
      "vp.break.lead": "Pay-as-you-go API is usually cheaper until your monthly API bill would pass $20. The table shows how many messages a day it takes for each API model to reach $20, depending on message length.",
      "vp.break.col1": "Model",
      "vp.break.col2": "Short (500 tokens) · msgs/day",
      "vp.break.col3": "Medium (1,200 tokens) · msgs/day",
      "vp.break.col4": "Long (3,000 tokens) · msgs/day",
      "vp.break.p1": "At this calculator's 40% input / 60% output mix, GPT-6.2 Sol reaches $20 a month at about 197 messages a day when messages are Short (500 tokens), about 82 at Medium length (1,200 tokens), and only about 33 at Long length (3,000 tokens). Gemini Carbon gets there at about 99, 41, and 17 messages a day, Gemini Neon at about 131, 55, and 22, and the top tier — GPT-6.3 Astra and Claude Fable 5.2 — at about 50, 21, and 9.",
      "vp.break.p2": "The budget tier is hard to beat: GPT-6 Luna and Claude Haiku 5.5 need about 1,634 messages a day at Medium length to reach $20, and Gemini 3.5 Flash-Lite about 343. Even at the slider's 200-message maximum with Medium messages, Luna and Haiku 5.5 cost only about $2.45 a month, and Flash-Lite about $11.66. In short, light and regular users almost always pay less with the API; the flat plan pulls ahead for heavy daily use — and top-tier models already pass $20 at Regular usage (GPT-6.3 Astra and Claude Fable 5.2: about $24.48 a month).",
      "vp.break.note": "Messages per day at which each API model's estimated monthly cost reaches $20 (40% input / 60% output, 30-day month, single-turn chats with no re-sent history). Below the number, the API is cheaper; above it, the $20 flat plan wins.",
      "vp.point.title": "What decides the winner between Claude, ChatGPT, and Gemini",
      "vp.point.lead": "Six price facts from this calculator that explain most of the difference.",
      "vp.point.1.t": "Luna and Haiku 5.5 lead on price",
      "vp.point.1.d": "GPT-6 Luna and Claude Haiku 5.5 tie at $0.10 input / $0.50 output per 1M tokens — the cheapest tier in this calculator (Haiku 5.5 at prompts up to 100K tokens). At Regular usage (25 messages a day, Medium length) they cost about $0.31 a month. Gemini 3.5 Flash-Lite follows at $0.30 / $2.50, about $1.46 a month.",
      "vp.point.2.t": "At the standard tier, Claude and ChatGPT are tied",
      "vp.point.2.d": "Claude Sonnet 5.5 and GPT-6.2 Sol both cost $2 / $10 per 1M tokens, so with a typical 40/60 input-to-output mix they come to about $6.12 a month each at Regular usage. Gemini Neon sits above them at $3 / $15 (about $9.18), and Gemini Carbon at $4 / $20 (about $12.24).",
      "vp.point.3.t": "Output tokens drive the bill",
      "vp.point.3.d": "Every API model charges several times more for output than for input. Because answers make up about 60% of the token mix here, longer replies push Claude and ChatGPT API costs up faster than short prompts.",
      "vp.point.4.t": "Frontier models pass $20 at Regular usage",
      "vp.point.4.d": "GPT-6.3 Astra and Claude Fable 5.2 both list at $8 / $40 — at Regular usage (25 messages a day at 1,200 tokens) that is about $24.48 a month, already more than ChatGPT Plus or Claude Pro. Gemini Carbon is half their input price at $4 / $20 (about $12.24).",
      "vp.point.5.t": "The $20 flat plan is a hedge",
      "vp.point.5.d": "ChatGPT Plus or Claude Pro costs $20 a month however much you chat (Claude Pro is $20 billed monthly, $17 with annual billing). At Medium length, GPT-6.2 Sol API spending reaches $20 at about 82 messages a day, Gemini Carbon at about 41, and GPT-6.3 Astra at about 21; below that, pay-as-you-go is usually cheaper.",
      "vp.point.6.t": "Subscriptions bundle more than tokens",
      "vp.point.6.d": "A flat plan also includes the chat apps, voice mode, image generation, and higher usage limits. This calculator compares text-token API cost only, so weigh those extras too.",
      "vp.faq.title": "Claude vs ChatGPT vs Gemini API cost FAQ",
      "faq.v1.q": "Which is cheaper: Claude, ChatGPT, or Gemini API?",
      "faq.v1.a": "It depends on the model tier. In this calculator's list prices, GPT-6 Luna and Claude Haiku 5.5 tie for cheapest at $0.10 input / $0.50 output per 1M tokens (Haiku 5.5 applies up to 100K-token prompts), with Gemini 3.5 Flash-Lite next at $0.30 / $2.50. At the standard tier, Claude Sonnet 5.5 and GPT-6.2 Sol tie at $2.00 / $10.00, while Gemini Neon is $3.00 / $15.00. At the top tier, Gemini Carbon ($4.00 / $20.00) costs half of GPT-6.3 Astra and Claude Fable 5.2 ($8.00 / $40.00). Put your own daily usage into the calculator above for a monthly estimate.",
      "faq.v2.q": "Is Claude API more expensive than ChatGPT API?",
      "faq.v2.a": "At matching tiers, no — the list prices are the same: Claude Haiku 5.5 matches GPT-6 Luna at $0.10 input / $0.50 output per 1M tokens (Haiku 5.5 for prompts up to 100K tokens), Claude Sonnet 5.5 matches GPT-6.2 Sol at $2 / $10, and Claude Fable 5.2 matches GPT-6.3 Astra at $8 / $40. Gemini is often in between or cheaper: Gemini 3.5 Flash-Lite is $0.30 / $2.50, Gemini Neon $3 / $15, and Gemini Carbon $4 / $20.",
      "faq.v3.q": "How many messages a day until Claude or ChatGPT API costs $20?",
      "faq.v3.a": "At Medium length (about 1,200 tokens) with this calculator's 40/60 input-to-output mix, GPT-6.3 Astra and Claude Fable 5.2 reach $20 a month at about 21 messages a day, GPT-6.2 Sol and Claude Sonnet 5.5 at about 82, Gemini Carbon at about 41, and Gemini Neon at about 55. GPT-6 Luna and Claude Haiku 5.5 need about 1,634, and Gemini 3.5 Flash-Lite about 343. Shorter messages raise these numbers and longer ones lower them.",
      "faq.v4.q": "Is ChatGPT Plus or Claude Pro worth it compared with the API?",
      "faq.v4.a": "For light or regular chat — a few dozen short messages a day — pay-as-you-go API pricing on budget and standard models is usually only a few dollars a month, well below $20 (GPT-6.2 Sol is about $6.12 at Regular usage). The flat plan makes sense for heavy daily use (for example, long 3,000-token conversations past roughly 33 messages a day on GPT-6.2 Sol) or when you want the bundled apps, voice mode, and image generation. Note that top-tier API models such as GPT-6.3 Astra and Claude Fable 5.2 already cost about $24.48 a month at Regular usage, more than the flat plan. API keys are billed separately and do not include the chat app features.",
      "faq.v5.q": "Does Gemini have a flat monthly plan in this calculator?",
      "faq.v5.a": "No. This calculator compares Gemini models (Gemini 3.5 Flash-Lite, Gemini Neon, and Gemini Carbon) on pay-as-you-go API pricing with the $20 flat plans listed as ChatGPT Plus and Claude Pro. Check Google's official Gemini or Google One pages for current subscription options.",
      "faq.v6.q": "Can I see the costs in Korean won?",
      "faq.v6.a": "Yes. Use the ₩ KRW button in the calculator to switch between US dollars and Korean won. The conversion uses $1 = 1,400 KRW as a convenience estimate.",
      "faq.v7.q": "Are these API prices official and up to date?",
      "faq.v7.a": "The per-token list prices were checked against the official OpenAI, Anthropic, and Google Gemini pricing pages in December 2026 (Updated Dec 2026), using standard pay-as-you-go rates: OpenAI Standard short-context prices (up to 272K input tokens), Claude Haiku 5.5 at its ≤100K-token prompt rate, and Gemini paid-tier list prices. Monthly totals are still estimates, and providers change prices and model names often, so confirm on the official pages before deciding.",
      "faq.v8.q": "How is this page different from the AI Cost Calculator?",
      "faq.v8.a": "This page puts Claude, ChatGPT, and Gemini side by side and adds a $20 break-even table. The AI Cost Calculator page has the full pricing table and its own FAQ; both pages use the same calculator, model list, presets, and KRW/USD toggle.",
      "vp.related.title": "Related tools and guides",
      "vp.related.cost.t": "AI Cost Calculator",
      "vp.related.cost.d": "The full calculator page with pricing table and FAQ — the same tool as above.",
      "vp.related.clean.t": "AI Text Cleaner",
      "vp.related.clean.d": "Remove markdown asterisks, # headings, and messy blank lines from ChatGPT or Claude text.",

      "kp.kicker": "FREE AI COST CALCULATOR · NO SIGN-UP",
      "kp.h1": "AI Cost Calculator — ChatGPT Plus vs API, Claude Pro vs API",
      "kp.sub": "Choose how much you chat — or drag the sliders — to estimate your monthly bill on pay-as-you-go API pricing versus a flat $20/month subscription like ChatGPT Plus or Claude Pro.",
      "kp.how.title": "How the estimate works",
      "kp.how.1.t": "Count your messages",
      "kp.how.1.d": "Daily messages × 30 days × average tokens per message gives your estimated monthly token volume. When Turns per conversation is above 1, the earlier turns re-sent as input on every later turn are added too.",
      "kp.how.2.t": "Split input and output",
      "kp.how.2.d": "A typical chat is about 40% input tokens and 60% output tokens, which is the ratio used here.",
      "kp.how.3.t": "Compare API vs subscription",
      "kp.how.3.d": "Each API model is priced per 1M tokens (input and output separately). The $20 subscription is compared as a flat monthly fee.",
      "kp.table.title": "API prices used in this calculator",
      "kp.table.lead": "Official list prices per 1 million tokens in USD, checked on the official OpenAI, Anthropic, and Google Gemini pricing pages in December 2026. They are built into this page for speed and offline use — check the official pages for current rates.",
      "kp.table.col1": "Model / plan",
      "kp.table.col2": "Input / 1M tokens",
      "kp.table.col3": "Output / 1M tokens",
      "kp.table.flat": "$20 / month (flat)",
      "kp.table.note": "Exchange rate used for KRW: $1 = 1,400 KRW (estimate). Message size presets: Short = 500 tokens, Medium = 1,200 tokens, Long = 3,000 tokens. OpenAI prices are Standard short-context rates (up to 272K input tokens); Claude Haiku 5.5 is shown at its ≤100K-token prompt rate. Flat plans: ChatGPT Plus $20/month; Claude Pro $20/month billed monthly ($17/month with annual billing).",
      "kp.when.title": "When is a subscription the better deal?",
      "kp.when.p1": "For light and regular chat, pay-as-you-go API models such as GPT-6 Luna, Claude Haiku 5.5, and Gemini 3.5 Flash-Lite are often only a few dollars a month — well under a $20 subscription. The break-even moves quickly with usage: at medium message length (about 1,200 tokens), GPT-6.2 Sol API usage reaches $20 around 82 messages a day, and long 3,000-token conversations at 100 messages a day cost several times the flat fee.",
      "kp.when.p2": "A flat plan like ChatGPT Plus or Claude Pro bundles apps, voice mode, image generation, and higher usage limits that API token pricing does not include. Use the calculator above to see which side wins for your own habits.",
      "kp.faq.title": "AI subscription vs API FAQ",
      "faq.k1.q": "Is ChatGPT Plus cheaper than using the API?",
      "faq.k1.a": "It depends on usage. For light chat — a handful of messages a day — API models like GPT-6 Luna, Claude Haiku 5.5, or Gemini 3.5 Flash-Lite can cost only a few dollars a month, and even GPT-6.2 Sol costs about $6.12 at 25 messages a day. For heavy daily use, the flat $20 subscription is usually the better deal; top-tier models such as GPT-6.3 Astra already cost about $24.48 a month at Regular usage. Try the Light, Regular, and Heavy presets above to see the break-even for your habits.",
      "faq.k2.q": "How many messages does a $20 ChatGPT Plus plan equal on the API?",
      "faq.k2.a": "At medium message length (about 1,200 tokens), GPT-6.2 Sol API pricing reaches about $20 a month at roughly 82 messages a day, Gemini Carbon at about 41, and GPT-6.3 Astra at about 21. Lighter models such as GPT-6 Luna, Claude Haiku 5.5, and Gemini 3.5 Flash-Lite stay well below $20 even at the Heavy preset.",
      "faq.k3.q": "What exchange rate is used for KRW?",
      "faq.k3.a": "The calculator converts at $1 = 1,400 KRW as a convenience estimate. Use the ₩ KRW button to switch to raw US dollars.",
      "faq.k4.q": "Are these prices official and up to date?",
      "faq.k4.a": "The per-token list prices were checked against the official OpenAI, Anthropic, and Google Gemini pricing pages in December 2026 (Updated Dec 2026), using standard pay-as-you-go rates: OpenAI Standard short-context prices (up to 272K input tokens), Claude Haiku 5.5 at its ≤100K-token prompt rate, and Gemini paid-tier list prices. Monthly totals are still estimates, and providers change prices and model names often, so confirm on the official pages before deciding.",
      "faq.k5.q": "Does API pricing include everything a subscription does?",
      "faq.k5.a": "No. Subscriptions usually bundle chat apps, voice mode, image generation, and higher limits. This calculator compares only text-token API cost with the flat monthly fee.",
      "faq.k6.q": "Does the estimate include earlier messages that get re-sent on every API call?",
      "faq.k6.a": "Yes, when Turns per conversation is above 1: each turn re-sends the earlier turns of that chat as input tokens, and the calculator adds that history to the input side. The default is 1 turn (each message starts a new chat), so the numbers in this FAQ assume no re-sent history. Prompt-caching discounts (for example cached-input pricing) and reasoning tokens are not modeled, so a real bill can differ in either direction.",
      "kp.disclaimer.title": "Please note",
      "kp.disclaimer.body": "Every number on this page is an estimate, not a quote. Token counts vary by language — Korean text can use more tokens per character than English — and real bills depend on model choice, prompt-caching discounts (not modeled), turns per chat (earlier turns are re-sent as input), and output length. Prices were checked against the official OpenAI, Anthropic, and Google pricing pages in December 2026 (Updated Dec 2026). Always check the provider's official pricing page before subscribing or switching."
    },

    ko: {
      "meta.hub.title": "TrimAI — AI 복붙 글 정리 & AI 구독 비용 계산기 (무료)",
      "meta.hub.desc": "ChatGPT·Claude 답변의 마크다운 기호를 1초 만에 정리하고, ChatGPT Plus·Claude Pro 구독과 API 비용을 바로 비교하세요. 무료, 가입 없음, 브라우저에서 바로 실행.",
      "meta.clean.title": "AI 복붙 글 정리 — ChatGPT 마크다운·별표 제거 | TrimAI",
      "meta.clean.desc": "AI가 쓴 글의 별표(**), # 제목, 마크다운을 1초 만에 정리하세요. 설치·가입 없이 브라우저에서만 실행되는 무료 AI 텍스트 청소기.",
      "meta.cost.title": "AI 구독 비용 비교 — ChatGPT Plus vs API 계산기 | TrimAI",
      "meta.cost.desc": "ChatGPT Plus($20)·Claude Pro 구독과 API 종량제 요금을 하루 사용량 기준으로 비교해 보세요. 가벼움·보통·헤비 원탭 버튼이 있는 무료 AI 비용 계산기.",
      "meta.paste.title": "ChatGPT 복붙 글 정리 — 마크다운·줄바꿈 깨짐 해결 | TrimAI",
      "meta.paste.desc": "ChatGPT·Claude 답변을 붙여넣으면 별표(**), # 제목, --- 구분선, 지저분한 빈 줄까지 1초 만에 정리됩니다. 설치·가입 없이 브라우저에서만 실행되는 무료 도구.",
      "meta.vs.title": "Claude vs ChatGPT vs Gemini API 구독 비용 비교 계산기 — $20 손익분기 | TrimAI",
      "meta.vs.desc": "Claude·ChatGPT·제미나이 API 요금을 하루 사용량으로 비교하고, 월 $20 ChatGPT Plus·Claude Pro 구독의 손익분기를 확인하세요. 무료, 브라우저에서만 실행.",

      "nav.aria": "주요 메뉴",
      "nav.home": "홈",
      "nav.clean": "글 청소기",
      "nav.cost": "비용 계산기",
      "nav.tools": "도구 비교",
      "brand.aria": "TrimAI 홈",
      "lang.btn": "English",
      "lang.aria": "언어를 영어로 전환",
      "crumbs.aria": "현재 위치",
      "crumb.home": "홈",
      "crumb.clean": "AI 글 청소기",
      "crumb.cost": "AI 비용 계산기",
      "crumb.paste": "ChatGPT 복붙 정리",
      "crumb.vs": "Claude vs ChatGPT vs Gemini API 비용",

      "footer.aria": "바닥글",
      "footer.tagline": "무료 AI 복붙 글 정리 & AI 비용 계산기. 모든 기능은 브라우저 안에서만 실행됩니다.",
      "footer.privacy": "모든 처리는 내 기기에서만 이뤄집니다. 붙여넣은 글은 어디에도 전송·저장되지 않습니다.",
      "footer.estimate": "비용은 추정치입니다 — 결정 전 각 서비스 공식 요금표를 확인하세요.",
      "footer.disclosure": "제휴·광고 고지",
      "footer.privacyPolicy": "개인정보처리방침",
      "footer.rights": "© 2026 TrimAI",
      "footer.feedback.title": "오류 제보나 추가했으면 하는 기능이 있나요?",
      "footer.feedback.email": "의견 보내기 (이메일)",
      "footer.feedback.github": "GitHub 이슈 등록",
      "footer.channels.label": "같은 팀의 다른 채널",
      "footer.channels.blog": "챙김사전 블로그",
      "footer.channels.youtube": "챙김사전 유튜브",

      "hub.kicker": "TRIMAI · 무료 · 가입 없음",
      "hub.h1": "AI 복붙 글 정리 & AI 비용 계산기",
      "hub.sub": "ChatGPT·Claude·제미나이 답변의 지저분한 서식을 1초 만에 지우고, ChatGPT Plus·Claude Pro 구독과 API 요금을 바로 비교하세요. 모든 처리는 브라우저 안에서만 이뤄집니다.",
      "hub.badge1": "브라우저에서만 처리",
      "hub.badge2": "가입 없음",
      "hub.badge3": "평생 무료",
      "hub.demo.aria": "예시: 마크다운 별표와 # 기호가 섞인 AI 답변이 한 번에 깔끔한 글로 바뀝니다. 비용 계산기는 월 $20 정액제와 $6.12 API 요금을 비교합니다.",
      "hub.demo.before": "붙여넣은 AI 글",
      "hub.demo.after": "정리 완료",
      "hub.demo.count": "180 → 161자",
      "hub.demo.l1": "회의 요약",
      "hub.demo.l2": "핵심",
      "hub.demo.l3": "월요일 출시",
      "hub.demo.l4": "참고 자료 확인",
      "hub.demo.cost": "비용 계산 · 하루 25개",
      "hub.demo.flat": "정액 $20/월",
      "hub.demo.api": "API $6.12/월",
      "hub.demo.save": "−69%",
      "tab.cleaner": "AI 글 청소기",
      "tab.cost": "AI 비용 계산기",
      "tabs.aria": "도구 선택",
      "panel.cleaner.aria": "AI 글 청소기",
      "panel.cost.aria": "AI 비용 계산기",
      "panel.cleaner.link": "AI 글 청소기 전용 페이지 열기 →",
      "panel.cost.link": "AI 비용 계산기 전용 페이지 열기 →",
      "hub.explore.title": "도구별 전용 페이지",
      "hub.explore.lead": "자주 쓰는 페이지를 즐겨찾기에 저장해 두세요. 두 도구 모두 간단한 사용법과 FAQ가 함께 있습니다.",
      "hub.card.clean.title": "AI 글 청소기",
      "hub.card.clean.desc": "ChatGPT·Claude·제미나이·Notion 글의 별표, # 제목, 링크, 과한 빈 줄을 깔끔하게 정리합니다. 붙여넣고, 정리하고, 복사하면 끝.",
      "hub.card.clean.go": "글 청소기 열기 →",
      "hub.card.cost.title": "AI 비용 계산기",
      "hub.card.cost.desc": "ChatGPT Plus vs API, Claude Pro vs API. 가벼움·보통·헤비 사용량별 월 예상 비용을 비교해 가장 저렴한 방법을 찾아 보세요.",
      "hub.card.cost.go": "비용 계산기 열기 →",

      "c.inLabel": "원본 AI 글",
      "c.outLabel": "깔끔한 결과",
      "c.sample": "예시",
      "c.clear": "지우기",
      "c.inputAria": "정리할 AI 글",
      "c.outputAria": "정리된 결과",
      "c.pEmail": "이메일·문서",
      "c.pChat": "카톡·슬랙",
      "c.pPlain": "순수 텍스트",
      "c.pMd": "마크다운",
      "c.optOpen": "세부 옵션 ▾",
      "c.optClosed": "세부 옵션 ▸",
      "c.optBold": "**굵게** 별표 제거",
      "c.optDash": "긴 대시(—) → -",
      "c.optQuotes": "곡선 따옴표 정리",
      "c.optLines": "빈 줄 과다 축소",
      "c.copy": "결과 복사하기",
      "c.download": "파일 저장 (.txt)",
      "c.copied": "클립보드에 복사했어요!",
      "c.downloaded": ".txt 파일로 저장했어요",
      "c.selectedHint": "선택됐어요 — 길게 누르거나 Ctrl/⌘+C로 복사하세요",
      "c.emptyHint": "왼쪽에 AI 답변을 붙여넣으면 바로 정리돼요.",
      "c.chars": "자",
      "c.statsLine": function (st) {
        var changed = [];
        if (st.emphasis) changed.push("강조 기호 " + st.emphasis + "개");
        if (st.heading) changed.push("제목 # " + st.heading + "개");
        if (st.rule) changed.push("구분선 " + st.rule + "개");
        if (st.link) changed.push("링크 " + st.link + "개");
        if (st.bullet) changed.push("글머리표 " + st.bullet + "개");
        var kept = [];
        if (st.codeSpans) kept.push("인라인 코드 " + st.codeSpans + "개");
        if (st.codeBlocks) kept.push("코드 블록 " + st.codeBlocks + "개");
        var parts = [];
        if (changed.length) parts.push("정리한 항목: " + changed.join(", ") + ".");
        if (kept.length) parts.push("그대로 둔 항목: " + kept.join(", ") + ".");
        return parts.join(" ");
      },

      "k.heroKicker": "이 사용량의 API vs $20 정액 비교",
      "k.currencyAria": "원/달러 표시 전환",
      "k.curKrw": "₩ KRW",
      "k.curUsd": "$ USD",
      "k.qLight": "가벼움",
      "k.qLightSub": "하루 6회",
      "k.qMid": "보통",
      "k.qMidSub": "하루 25회",
      "k.qHeavy": "헤비",
      "k.qHeavySub": "하루 100회",
      "k.sMsgs": "하루 평균 대화 수",
      "k.sLen": "평균 글 길이",
      "k.sTurns": "대화당 턴 수",
      "k.turnsFmt": function (n) { return n === 1 ? "1턴 (매 메시지 새 대화)" : n + "턴 (이전 대화 재전송 포함)"; },
      "k.turnsHint": "멀티턴 대화에서는 새 메시지를 보낼 때마다 이전 대화 전체가 입력 토큰으로 다시 전송됩니다. 1 = 누적 없음(매 메시지가 새 대화), 실제 대화는 보통 4~6턴 정도입니다.",
      "k.len1": "짧게 (500 토큰)",
      "k.len2": "보통 (1,200 토큰)",
      "k.len3": "길게 (3,000 토큰)",
      "k.msgUnit": "회",
      "k.monthlyPrefix": "월 예상: ~",
      "k.monthlySuffix": "만 토큰",
      "k.historyNoteFmt": function (m) { return " (이전 대화 재전송 " + m + "만 포함)"; },
      "k.bestTag": "최저가",
      "k.subTag": "정액",
      "k.apiTag": "API",
      "k.refTag": "판정 비교 기준",
      "k.verdictApiFmt": function (model) { return "API 종량제가 " + model + "보다 유리"; },
      "k.verdictSubFmt": function (model) { return "$20 정액이 " + model + "보다 유리"; },
      "k.saveFmt": function (model, price, save) { return model + " API는 월 약 " + price + " — $20 정액제보다 매달 약 " + save + " 절약돼요."; },
      "k.subDescFmt": function (model, price, extra) { return "이 사용량이면 " + model + " API는 월 약 " + price + "으로, $20 정액제보다 약 " + extra + " 더 들어요."; },
      "k.cheapestFmt": function (model, price) { return "전체 최저가 API: " + model + " · 월 " + price; },
      "k.cheapestBelow": " — $20 정액제보다 아직 저렴해요.",
      "k.cheapestAbove": " — $20 정액제가 모든 API 모델보다 저렴해요.",
      "k.note": "* 입력 40% : 출력 60%, 한 달 30일, 환율 $1 = 1,400원(추정) 기준 추정치입니다. ‘대화당 턴 수’가 1보다 크면 이전 턴이 입력 토큰으로 다시 전송되는 것까지 포함합니다. 프롬프트 캐싱 할인(캐시 입력 요금)과 추론(reasoning) 토큰은 반영하지 않았습니다. 요금은 OpenAI·Anthropic·Google 공식 요금 페이지에서 2026년 12월 기준으로 확인했습니다. 실제 요금은 각 서비스 공식 요금표를 확인하세요.",
      "k.updated": "2026년 12월 기준 확인",
      "k.listTitle": "월 예상 비용",
      "k.tabsAria": "사용량 프리셋",

      "cp.kicker": "무료 AI 글 청소기 · 브라우저에서만 처리",
      "cp.h1": "AI 복붙 글 정리 — ChatGPT 마크다운·별표 1초 제거",
      "cp.sub": "ChatGPT·Claude·제미나이 답변을 아래에 붙여넣으면 별표, # 제목, 링크, 과한 빈 줄을 깔끔하게 정리해 바로 보낼 수 있는 글로 바꿔 드립니다. 모든 처리는 브라우저 안에서만!",
      "cp.how.title": "AI 글 청소기 사용법",
      "cp.how.1.t": "AI 답변 붙여넣기",
      "cp.how.1.d": "ChatGPT·Claude·제미나이 등 채팅앱에서 복사한 글을 위 입력창에 붙여넣으세요.",
      "cp.how.2.t": "프리셋 고르기",
      "cp.how.2.d": "이메일·문서는 • 글머리표로, 카톡·슬랙은 빈 줄을 줄여서, 순수 텍스트는 기호 없이, 마크다운은 마크다운을 살려서 정리합니다.",
      "cp.how.3.t": "복사해서 바로 보내기",
      "cp.how.3.d": "결과는 입력하는 즉시 바뀝니다. ‘결과 복사하기’를 누르거나 ‘파일 저장 (.txt)’로 저장한 뒤 메일·문서·Notion·카톡 어디든 붙여넣으세요.",
      "cp.clean.title": "이런 것들을 지워 드려요",
      "cp.clean.lead": "모든 옵션은 자바스크립트로 이 기기에서만 실행됩니다. 세부 옵션에서 각 규칙을 켜고 끌 수 있어요.",
      "cp.f1.t": "굵게·기울임 별표",
      "cp.f1.d": "굵게(**), 기울임(*), 여러 단어 __강조__를 감싸던 기호만 제거하고 단어는 그대로 둡니다. `코드`, 코드 블록, __init__·*.py 같은 식별자는 건드리지 않습니다.",
      "cp.f2.t": "마크다운 제목",
      "cp.f2.d": "줄 앞의 #, ##, ### 기호를 지워 제목도 평범한 문장처럼 읽히게 합니다.",
      "cp.f3.t": "구분선",
      "cp.f3.d": "붙여넣은 글을 어지럽히는 ---, *** 구분선을 삭제합니다.",
      "cp.f4.t": "링크·인라인 코드",
      "cp.f4.d": "[라벨](주소)는 ‘라벨 (주소)’로 바꾸고, `인라인 코드`의 백틱은 제거합니다. 코드 내용과 ``` 코드 블록 ``` 안의 글은 적힌 그대로 둡니다.",
      "cp.f5.t": "곡선 따옴표·긴 대시",
      "cp.f5.d": "둥근 따옴표(“ ”)는 곧은 따옴표로, 긴 대시(—)는 짧은 하이픈(-)으로 바꿉니다.",
      "cp.f6.t": "과한 빈 줄",
      "cp.f6.d": "줄 끝 공백을 지우고, 여러 줄로 이어진 빈 줄을 깔끔한 문단 간격으로 줄입니다.",
      "cp.faq.title": "AI 글 청소기 자주 묻는 질문",
      "faq.c1.q": "ChatGPT 글에서 별표(*)를 없애려면?",
      "faq.c1.a": "ChatGPT 답변을 위 청소기에 붙여넣으세요. ‘**굵게** 별표 제거’ 옵션이 기본으로 켜져 있어서, 굵게·기울임을 감싸던 별표가 입력하는 즉시 사라집니다. 2*3*4 같은 계산식, `코드` 스팬, 코드 블록, __init__·*.py 같은 식별자는 건드리지 않습니다. 그다음 ‘결과 복사하기’를 누르면 끝. ‘파일 저장 (.txt)’ 버튼으로 텍스트 파일로 바로 저장할 수도 있어요.",
      "faq.c2.q": "이 AI 글 청소기는 무료인가요?",
      "faq.c2.a": "네. TrimAI는 무료이고, 가입·로그인·사용 횟수 제한이 없습니다.",
      "faq.c3.q": "붙여넣은 글이 어딘가에 저장되거나 전송되나요?",
      "faq.c3.a": "아니요. 정리 작업은 전부 브라우저에서 자바스크립트로 실행됩니다. 붙여넣은 글은 서버로 전송되지도, 저장되지도 않습니다.",
      "faq.c4.q": "Claude·제미나이·Notion 글도 정리되나요?",
      "faq.c4.a": "네. 마크다운 형식이 들어간 글이면 ChatGPT, Claude, 제미나이, Copilot, 복사한 Notion 페이지 모두 똑같이 정리됩니다.",
      "faq.c5.q": "프리셋마다 뭐가 다른가요?",
      "faq.c5.a": "이메일·문서는 글머리표를 •로 바꿔 메일·문서용으로, 카톡·슬랙은 빈 줄을 줄여 채팅용으로, 순수 텍스트는 글머리 기호를 없애고 링크를 풀어서, 마크다운은 마크다운 서식을 유지하고 글머리표와 줄 간격만 다듬습니다.",
      "faq.c6.q": "마크다운 서식을 일부러 유지하고 싶어요.",
      "faq.c6.a": "‘마크다운’ 프리셋을 고르면 #, **, 링크가 그대로 유지됩니다. 글머리표와 과한 빈 줄만 정리됩니다.",
      "faq.c7.q": "한국어 글도 똑같이 정리되나요?",
      "faq.c7.a": "네. 서식 기호만 건드리기 때문에 한국어든 영어든 다른 언어든 똑같이 정리됩니다. 번역하거나 문장을 바꾸지 않습니다.",
      "cp.privacy.title": "설계부터 프라이버시 중심",
      "cp.privacy.body": "TrimAI는 서버 처리도, 이 페이지의 분석 스크립트도 없습니다. 붙여넣은 글은 기기를 떠나지 않으며, 이 페이지를 저장해 오프라인에서도 쓸 수 있습니다.",

      "hub.guides.title": "가이드",
      "hub.guide.paste.t": "ChatGPT 복붙 마크다운 지우기",
      "hub.guide.paste.d": "ChatGPT·Claude 답변을 별표·# 제목·지저분한 줄 간격 없이 깔끔한 텍스트로 복사하세요.",
      "hub.guide.vs.t": "Claude vs ChatGPT vs Gemini API 비용",
      "hub.guide.vs.d": "Claude·ChatGPT·제미나이 토큰 단가를 비교하고 $20 정액 손익분기를 확인하세요.",
      "hub.guide.tools.t": "AI 도구·API 가격 디렉터리",
      "hub.guide.tools.d": "AI 글쓰기·SEO·음성·영상·자동화 도구를 가격·무료 플랜·제휴 프로그램 조건으로 비교하고, 확인 날짜를 함께 표시합니다.",

      "cp.related.paste": "ChatGPT에서 복사했나요? ChatGPT 복붙 정리 가이드 보기 →",
      "kp.related.vs": "Claude·ChatGPT·제미나이 API 요금과 $20 손익분기 비교하기 →",

      "pp.kicker": "무료 ChatGPT 복붙 정리 · 브라우저에서만 처리",
      "pp.h1": "ChatGPT 복붙 정리 — 마크다운·별표·줄바꿈 깨짐 한 번에 정리",
      "pp.sub": "ChatGPT·Claude 답변을 복사했더니 별표(**), # 제목, 이상한 빈 줄이 따라왔나요? 아래에 붙여넣으면 TrimAI가 마크다운 기호를 지우고 줄 간격을 다듬어 메일·Notion·카톡·슬랙에 바로 붙여넣을 수 있는 텍스트로 바꿔 드립니다. 모든 처리는 브라우저 안에서만!",
      "pp.more.clean": "전체 옵션이 있는 AI 글 청소기 페이지 열기 →",
      "pp.how.title": "ChatGPT 복붙 글 정리 3단계",
      "pp.how.1.t": "답변 복사하기",
      "pp.how.1.d": "ChatGPT·Claude·제미나이·Copilot 답변의 복사 버튼을 누르세요. **, # 같은 마크다운 기호가 함께 복사되는 경우가 많습니다.",
      "pp.how.2.t": "위 입력창에 붙여넣기",
      "pp.how.2.d": "이 페이지는 ‘순수 텍스트’ 프리셋이 기본으로 선택돼 있어요. 메신저용은 ‘카톡·슬랙’, 메일·문서용은 ‘이메일·문서’로 바꾸세요.",
      "pp.how.3.t": "정리된 결과 복사하기",
      "pp.how.3.d": "‘결과 복사하기’를 누르거나 ‘파일 저장 (.txt)’로 저장한 뒤 지메일·Outlook·Notion·Google 문서·카톡·슬랙에 붙여넣으세요. 붙여넣은 글은 브라우저를 벗어나지 않습니다.",
      "pp.why.title": "ChatGPT에서 복사한 글이 깨져 보이는 이유",
      "pp.why.p1": "ChatGPT와 Claude는 답변을 마크다운으로 씁니다. **굵게**, # 제목, --- 구분선, 글머리표, [링크](주소) 같은 기호가 바로 그것인데, 복사 버튼이나 텍스트 보기에서 복사하면 이런 기호가 클립보드에 함께 들어가 메일·워드·한글·채팅앱에서 지저분하게 보입니다.",
      "pp.why.p2": "복사한 글에는 둥근 따옴표, 긴 대시, 줄 끝 공백, 과한 빈 줄도 따라붙기 쉽습니다. TrimAI는 줄바꿈 문자를 정리하고, 줄 끝 공백을 지우고, 여러 줄 빈 칸을 문단 간격 하나로 줄이며, ‘카톡·슬랙’ 프리셋에서는 줄 사이 빈 줄까지 없앱니다. 서식만 다듬을 뿐 단어와 언어는 원문 그대로 둡니다.",
      "pp.clean.title": "이 복붙 정리기가 지워 드려요",
      "pp.clean.lead": "모든 규칙은 이 페이지의 자바스크립트로 기기에서만 실행됩니다. ‘세부 옵션’에서 각 규칙을 켜고 끌 수 있어요.",
      "pp.f1.t": "굵게·기울임 별표",
      "pp.f1.d": "굵게(**), 기울임(*), 여러 단어 __강조__를 감싸던 기호만 제거하고 단어는 그대로 둡니다. `코드`, 코드 블록, __init__·*.py 같은 식별자는 건드리지 않습니다.",
      "pp.f2.t": "제목과 구분선",
      "pp.f2.d": "줄 앞의 #, ##, ### 기호를 지우고 ---, *** 구분선을 삭제합니다.",
      "pp.f3.t": "링크와 인라인 코드",
      "pp.f3.d": "[라벨](주소)는 ‘라벨 (주소)’로 바꾸고, `인라인 코드`의 백틱은 제거합니다. 코드 내용과 ``` 코드 블록 ``` 안의 글은 적힌 그대로 둡니다.",
      "pp.f4.t": "프리셋에 맞춘 글머리표",
      "pp.f4.d": "이메일·문서는 *와 - 글머리표를 •로, 카톡·슬랙은 -로, 순수 텍스트는 글머리 기호를 아예 없앱니다.",
      "pp.f5.t": "빈 줄과 줄 끝 공백",
      "pp.f5.d": "여러 줄 빈 칸을 문단 간격 하나로 줄이고, 줄 끝 공백을 지우고, 줄바꿈 문자를 정리합니다.",
      "pp.f6.t": "곡선 따옴표와 긴 대시",
      "pp.f6.d": "둥근 따옴표는 곧은 따옴표로, 긴 대시(—)는 짧은 하이픈(-)으로 바꿉니다.",
      "pp.presets.title": "어떤 프리셋을 고를까요?",
      "pp.presets.lead": "위의 네 프리셋은 AI 글 청소기 페이지와 같은 것입니다. 붙여넣을 곳에 맞는 것을 고르세요.",
      "pp.preset.plain.t": "순수 텍스트",
      "pp.preset.plain.d": "마크다운 기호를 모두 지우고 글머리 기호도 없애며 링크를 일반 주소로 바꿉니다. 입력란·메모처럼 기호가 그대로 보이는 곳에 좋아요.",
      "pp.preset.chat.t": "카톡·슬랙",
      "pp.preset.chat.d": "- 글머리표는 남기고 줄 사이 빈 줄을 없애 카톡·슬랙·디스코드·팀즈에 깔끔하게 붙습니다.",
      "pp.preset.email.t": "이메일·문서",
      "pp.preset.email.d": "• 글머리표를 쓰고 문단 사이 빈 줄 하나를 유지해 지메일·Outlook·워드·Google 문서에 정돈돼 보입니다.",
      "pp.preset.md.t": "마크다운",
      "pp.preset.md.d": "#, **, 링크는 그대로 두고 글머리표와 과한 빈 줄만 다듬습니다. Notion·Obsidian·GitHub용.",
      "pp.faq.title": "ChatGPT 복붙 정리 자주 묻는 질문",
      "faq.p1.q": "ChatGPT에서 복사한 글의 마크다운은 어떻게 지우나요?",
      "faq.p1.a": "복사한 답변을 위 청소기에 붙여넣으세요. 이 페이지는 ‘순수 텍스트’ 프리셋이 기본이고 ‘**굵게** 별표 제거’ 옵션도 켜져 있어서 별표, # 제목, --- 구분선, 백틱, 링크가 입력하는 즉시 정리됩니다. 2*3*4 같은 계산식, `코드` 스팬, 코드 블록, __init__·*.py 같은 식별자는 건드리지 않습니다. ‘결과 복사하기’를 누르면 끝. ‘파일 저장 (.txt)’ 버튼으로 정리된 글을 텍스트 파일로 저장할 수도 있어요.",
      "faq.p2.q": "ChatGPT 글을 붙여넣으면 별표와 # 기호가 같이 붙는 이유는?",
      "faq.p2.a": "ChatGPT와 Claude는 답변을 마크다운 형식으로 쓰기 때문입니다. 복사할 때 **, #, -, --- 기호가 단어와 함께 복사되고, 메일 편집기·문서·채팅앱은 이를 글자 그대로 보여 줍니다. TrimAI는 글 내용은 그대로 두고 이 기호들만 지웁니다.",
      "faq.p3.q": "ChatGPT 글을 붙여넣을 때 줄바꿈이 깨지는 건 어떻게 정리하나요?",
      "faq.p3.a": "글을 여기에 붙여넣고 ‘카톡·슬랙’ 프리셋을 고르면 줄 사이 빈 줄이 사라지고, ‘이메일·문서’를 고르면 문단 사이 빈 줄 하나가 남습니다. TrimAI는 줄바꿈 문자를 정리하고, 줄 끝 공백을 지우고, 여러 줄 빈 칸을 줄입니다 — 문장을 다시 줄바꿈하거나 번역·수정하지는 않습니다.",
      "faq.p4.q": "Claude·제미나이·Copilot 답변도 되나요?",
      "faq.p4.a": "네. ChatGPT, Claude, 제미나이, Copilot, 복사한 Notion 페이지 모두 같은 마크다운 형식을 쓰기 때문에 이 청소기 하나로 똑같이 정리됩니다.",
      "faq.p5.q": "카톡·슬랙·이메일에는 어떤 프리셋이 좋나요?",
      "faq.p5.a": "카톡·슬랙·디스코드·팀즈에는 ‘카톡·슬랙’을 쓰세요. 짧은 - 글머리표를 남기고 빈 줄을 없앱니다. 지메일·Outlook·워드·Google 문서에는 ‘이메일·문서’를 쓰세요. • 글머리표로 바뀌고 문단 사이 빈 줄 하나가 유지됩니다. 모든 기호를 없애고 싶으면 ‘순수 텍스트’를 고르세요.",
      "faq.p6.q": "붙여넣은 ChatGPT 글이 전송되거나 저장되나요?",
      "faq.p6.a": "아니요. 청소기는 전부 브라우저 안의 자바스크립트로 실행됩니다. 붙여넣은 글은 서버로 전송·저장·기록되지 않으며, 이 페이지를 저장해 오프라인에서도 쓸 수 있습니다.",
      "faq.p7.q": "마크다운 서식을 일부러 유지하고 싶어요.",
      "faq.p7.a": "‘마크다운’ 프리셋을 고르면 #, **, 링크가 그대로 유지되고 글머리표와 과한 빈 줄만 정리됩니다. ‘세부 옵션’에서 규칙을 하나씩 꺼도 됩니다.",
      "faq.p8.q": "한국어 글도 똑같이 정리되나요?",
      "faq.p8.a": "네. TrimAI는 서식 기호만 바꾸기 때문에 한국어든 영어든 다른 언어든 똑같이 정리됩니다. 번역하거나 문장을 바꾸지 않습니다.",
      "pp.privacy.title": "설계부터 프라이버시 중심",
      "pp.privacy.body": "TrimAI는 서버 처리도, 이 페이지의 분석 스크립트도 없습니다. 붙여넣은 글은 기기를 떠나지 않으며, 이 페이지를 저장해 오프라인에서도 쓸 수 있습니다.",
      "pp.related.title": "관련 도구와 가이드",
      "pp.related.clean.t": "AI 글 청소기",
      "pp.related.clean.d": "모든 옵션과 사용법, FAQ가 있는 전용 페이지. 위와 같은 도구입니다.",
      "pp.related.cost.t": "AI 비용 계산기",
      "pp.related.cost.d": "하루 사용량 기준으로 ChatGPT Plus·Claude Pro 구독과 API 비용을 비교합니다.",
      "pp.related.vs.t": "Claude vs ChatGPT vs Gemini API 비용",
      "pp.related.vs.d": "토큰 단가를 나란히 비교하고 사용량별 $20 정액 손익분기를 확인합니다.",

      "vp.kicker": "CLAUDE VS CHATGPT VS GEMINI · API 비용 계산기",
      "vp.h1": "Claude vs ChatGPT vs Gemini API 구독 비용 비교 계산기",
      "vp.sub": "하루 대화량을 고르면 Claude, ChatGPT(GPT-6.3 Astra·GPT-6.2 Sol·GPT-6 Luna), 제미나이를 API 종량제로 쓸 때의 월 예상 비용을 나란히 비교하고, 월 $20 정액 구독(ChatGPT Plus·Claude Pro)이 내 습관에 더 유리한지 바로 알려 드립니다.",
      "vp.more.cost": "요금표와 FAQ가 있는 AI 비용 계산기 페이지 열기 →",
      "vp.compare.title": "Claude vs ChatGPT vs Gemini API 요금 비교",
      "vp.compare.lead": "OpenAI·Anthropic·Google Gemini 공식 요금 페이지에서 2026년 12월에 확인해 이 페이지 계산기에 내장한 100만 토큰당 미국 달러 정가입니다. 모든 모델에서 출력 토큰이 입력보다 비싸기 때문에 답변이 길수록 요금이 커집니다.",
      "vp.compare.col1": "모델",
      "vp.compare.col2": "제공사",
      "vp.compare.col3": "입력 / 100만 토큰",
      "vp.compare.col4": "출력 / 100만 토큰",
      "vp.compare.col5": "보통 사용량* 월 예상",
      "vp.compare.note": "* 월 예상은 하루 25회·회당 1,200토큰, 입력 40% : 출력 60%, 한 달 30일, 단일 턴 대화(대화당 턴 수 1, 이전 대화 재전송 없음) 기준입니다. 원화는 $1 = 1,400원 고정 환율(추정)로 환산합니다. OpenAI 요금은 표준 단축 컨텍스트(입력 272K 토큰 이하) 기준이고, Claude Haiku 5.5는 10만 토큰 이하 프롬프트 기준입니다.",
      "vp.break.title": "$20 정액 구독 손익분기는 어디일까요?",
      "vp.break.lead": "월 API 요금이 $20을 넘기 전까지는 종량제가 보통 더 저렴합니다. 아래 표는 글 길이별로 각 API 모델이 월 $20에 닿는 하루 대화 수입니다.",
      "vp.break.col1": "모델",
      "vp.break.col2": "짧게 (500 토큰) · 하루 대화 수",
      "vp.break.col3": "보통 (1,200 토큰) · 하루 대화 수",
      "vp.break.col4": "길게 (3,000 토큰) · 하루 대화 수",
      "vp.break.p1": "이 계산기의 입력 40% : 출력 60% 비중 기준으로, GPT-6.2 Sol은 짧은 글(500토큰)이면 하루 약 197회, 보통 길이(1,200토큰)면 약 82회, 긴 글(3,000토큰)이면 약 33회에서 월 $20에 닿습니다. Gemini Carbon은 약 99회·41회·17회, Gemini Neon은 약 131회·55회·22회, 최상위 등급인 GPT-6.3 Astra와 Claude Fable 5.2는 약 50회·21회·9회가 필요합니다.",
      "vp.break.p2": "저가 모델은 쉽게 넘기 어렵습니다. GPT-6 Luna와 Claude Haiku 5.5는 보통 길이에서 월 $20에 닿으려면 하루 약 1,634회, Gemini 3.5 Flash-Lite는 약 343회가 필요합니다. 슬라이더 최대치인 하루 200회·보통 길이에서도 Luna·Haiku 5.5는 월 약 $2.45, Flash-Lite는 약 $11.66에 그칩니다. 즉 가볍거나 보통 수준으로 쓴다면 API가 거의 항상 저렴하고, 정액제는 매일 많이 쓸 때 유리합니다. 반대로 GPT-6.3 Astra·Claude Fable 5.2 같은 최상위 모델은 보통 사용량에서도 이미 월 약 $24.48로 $20을 넘습니다.",
      "vp.break.note": "각 API 모델의 월 예상 요금이 $20에 닿는 하루 대화 수(입력 40% : 출력 60%, 30일, 이전 대화 재전송이 없는 단일 턴 대화 기준). 이 숫자보다 적게 쓰면 API가, 많게 쓰면 $20 정액제가 유리합니다.",
      "vp.point.title": "Claude·ChatGPT·제미나이 중 뭐가 유리한지 가르는 것",
      "vp.point.lead": "이 계산기에서 뽑은 여섯 가지 가격 포인트로 차이를 정리했습니다.",
      "vp.point.1.t": "최저가는 Luna·Haiku 5.5",
      "vp.point.1.d": "GPT-6 Luna와 Claude Haiku 5.5가 입력 $0.10 / 출력 $0.50(100만 토큰당)으로 공동 최저가입니다(Claude Haiku 5.5는 10만 토큰 이하 프롬프트 기준). 보통 사용량(하루 25회·보통 길이)에서는 월 약 $0.31에 그칩니다. Gemini 3.5 Flash-Lite는 입력 $0.30 / 출력 $2.50으로 월 약 $1.46입니다.",
      "vp.point.2.t": "표준 등급은 Claude·ChatGPT 가격이 같아짐",
      "vp.point.2.d": "Claude Sonnet 5.5와 GPT-6.2 Sol은 둘 다 100만 토큰당 입력 $2 / 출력 $10이라, 입력 40% : 출력 60% 비중의 보통 사용량에서 각각 월 약 $6.12입니다. Gemini Neon은 $3 / $15(월 약 $9.18), Gemini Carbon은 $4 / $20(월 약 $12.24)으로 그 위에 있습니다.",
      "vp.point.3.t": "출력 토큰이 요금을 좌우",
      "vp.point.3.d": "모든 API 모델은 출력 토큰을 입력보다 몇 배 비싸게 받습니다. 이 계산기는 답변 비중이 약 60%라서 긴 답변일수록 짧은 질문보다 Claude·ChatGPT API 요금을 훨씬 빠르게 올립니다.",
      "vp.point.4.t": "최상위 모델은 보통 사용량에서도 $20 돌파",
      "vp.point.4.d": "GPT-6.3 Astra와 Claude Fable 5.2는 둘 다 $8 / $40으로, 보통 사용량(하루 25회·1,200토큰)에서 월 약 $24.48이 되어 이미 ChatGPT Plus·Claude Pro보다 비쌉니다. Gemini Carbon은 입력 단가가 절반인 $4 / $20(월 약 $12.24)입니다.",
      "vp.point.5.t": "$20 정액제는 사용량이 많을 때 유리",
      "vp.point.5.d": "ChatGPT Plus·Claude Pro는 사용량과 상관없이 월 $20입니다(Claude Pro는 월간 결제 시 $20, 연간 결제 시 월 $17). 보통 길이 기준 GPT-6.2 Sol API는 하루 약 82회, Gemini Carbon은 약 41회, GPT-6.3 Astra는 약 21회에서 $20에 닿습니다. 그보다 적게 쓰면 종량제가 대개 더 쌉니다.",
      "vp.point.6.t": "구독에는 토큰 외 기능도 포함",
      "vp.point.6.d": "정액제에는 채팅 앱, 음성 모드, 이미지 생성, 더 높은 사용 한도가 함께 들어 있습니다. 이 계산기는 텍스트 토큰 API 비용만 비교하니 이런 기능도 함께 따져 보세요.",
      "vp.faq.title": "Claude vs ChatGPT vs Gemini API 비용 자주 묻는 질문",
      "faq.v1.q": "Claude·ChatGPT·제미나이 API 중 뭐가 가장 싼가요?",
      "faq.v1.a": "모델 등급에 따라 다릅니다. 이 계산기의 정가 기준으로 GPT-6 Luna와 Claude Haiku 5.5가 입력 $0.10 / 출력 $0.50(100만 토큰당)으로 공동 최저가이고(Claude Haiku 5.5는 10만 토큰 이하 프롬프트 기준), 그다음이 Gemini 3.5 Flash-Lite($0.30 / $2.50)입니다. 표준 등급에서는 Claude Sonnet 5.5와 GPT-6.2 Sol이 $2.00 / $10.00으로 같고 Gemini Neon은 $3.00 / $15.00입니다. 최상위 등급에서는 Gemini Carbon($4.00 / $20.00)이 GPT-6.3 Astra·Claude Fable 5.2($8.00 / $40.00)의 절반 가격입니다. 위 계산기에 내 하루 사용량을 넣어 월 예상 비용을 확인해 보세요.",
      "faq.v2.q": "Claude API가 ChatGPT API보다 비싼가요?",
      "faq.v2.a": "같은 등급끼리 비교하면 이제 가격이 같습니다. Claude Haiku 5.5는 GPT-6 Luna와 입력 $0.10 / 출력 $0.50(100만 토큰당)으로 같고(Claude Haiku 5.5는 10만 토큰 이하 프롬프트 기준), Claude Sonnet 5.5는 GPT-6.2 Sol과 $2 / $10, Claude Fable 5.2는 GPT-6.3 Astra와 $8 / $40으로 같습니다. Gemini는 그 사이이거나 더 저렴한 경우가 많습니다. Gemini 3.5 Flash-Lite는 $0.30 / $2.50, Gemini Neon은 $3 / $15, Gemini Carbon은 $4 / $20입니다.",
      "faq.v3.q": "Claude·ChatGPT API가 월 $20이 되려면 하루 몇 회나 써야 하나요?",
      "faq.v3.a": "보통 길이(약 1,200토큰), 입력 40% : 출력 60% 비중 기준으로 GPT-6.3 Astra와 Claude Fable 5.2는 하루 약 21회, GPT-6.2 Sol과 Claude Sonnet 5.5는 약 82회, Gemini Carbon은 약 41회, Gemini Neon은 약 55회에서 월 $20에 닿습니다. GPT-6 Luna와 Claude Haiku 5.5는 약 1,634회, Gemini 3.5 Flash-Lite는 약 343회가 필요합니다. 글을 짧게 쓰면 이 숫자는 늘고, 길게 쓰면 줄어듭니다.",
      "faq.v4.q": "ChatGPT Plus·Claude Pro 구독이 API보다 나은가요?",
      "faq.v4.a": "가볍거나 보통 수준 — 하루 수십 회의 짧은 대화 — 이라면 저가·표준 API 모델의 종량제 요금은 대개 월 몇 달러면 충분해 $20보다 훨씬 저렴합니다(보통 사용량의 GPT-6.2 Sol은 약 $6.12). 매일 많이 쓰거나(예: GPT-6.2 Sol 기준 3,000토큰 긴 대화를 하루 약 33회 이상) 채팅 앱·음성 모드·이미지 생성 같은 번들 기능이 필요할 때 정액제가 유리합니다. 다만 GPT-6.3 Astra·Claude Fable 5.2 같은 최상위 API 모델은 보통 사용량에서도 월 약 $24.48로 정액제보다 비쌉니다. API 키는 별도 청구이며 채팅 앱 기능은 포함되지 않습니다.",
      "faq.v5.q": "이 계산기에 제미나이 정액 요금제도 있나요?",
      "faq.v5.a": "아니요. 이 계산기는 Gemini 모델(Gemini 3.5 Flash-Lite, Gemini Neon, Gemini Carbon)을 API 종량제로만 비교하고, 월 $20 정액제는 ChatGPT Plus와 Claude Pro로 표시합니다. 현재 제미나이·Google One 구독 옵션은 Google 공식 페이지에서 확인하세요.",
      "faq.v6.q": "원화로도 볼 수 있나요?",
      "faq.v6.a": "네. 계산기의 ‘₩ KRW’ 버튼으로 달러와 원화를 오갈 수 있습니다. 환산은 편의상 $1 = 1,400원 기준(추정)입니다.",
      "faq.v7.q": "이 요금은 공식·최신 요금인가요?",
      "faq.v7.a": "100만 토큰당 정가는 2026년 12월에 OpenAI·Anthropic·Google Gemini 공식 요금 페이지에서 확인했습니다(2026년 12월 기준 확인). OpenAI 표준 단축 컨텍스트(입력 272K 토큰 이하), Claude Haiku 5.5는 10만 토큰 이하 프롬프트 기준, Gemini 유료 등급 정가를 사용했습니다. 다만 월 예상액은 여전히 추정치이고 업체가 가격과 모델 이름을 자주 바꾸므로, 결정 전에 공식 페이지에서 확인하세요.",
      "faq.v8.q": "AI 비용 계산기 페이지와 뭐가 다른가요?",
      "faq.v8.a": "이 페이지는 Claude·ChatGPT·제미나이를 나란히 비교하고 $20 손익분기 표를 더했습니다. AI 비용 계산기 페이지에는 전체 요금표와 자체 FAQ가 있고, 두 페이지 모두 같은 계산기·모델 목록·프리셋·원/달러 토글을 씁니다.",
      "vp.related.title": "관련 도구와 가이드",
      "vp.related.cost.t": "AI 비용 계산기",
      "vp.related.cost.d": "요금표와 FAQ가 있는 전용 페이지. 위와 같은 계산기입니다.",
      "vp.related.clean.t": "AI 글 청소기",
      "vp.related.clean.d": "ChatGPT·Claude 글의 마크다운 별표, # 제목, 지저분한 빈 줄을 정리합니다.",

      "kp.kicker": "무료 AI 비용 계산기 · 가입 없음",
      "kp.h1": "AI 구독 비용 비교 — ChatGPT Plus vs API, Claude Pro vs API",
      "kp.sub": "하루 대화 횟수와 글 길이를 고르면, 주요 AI 모델을 API 종량제로 쓸 때와 월 $20 정액 구독(ChatGPT Plus·Claude Pro)을 쓸 때의 월 예상 비용을 바로 비교해 드립니다.",
      "kp.how.title": "이렇게 계산해요",
      "kp.how.1.t": "대화량 세기",
      "kp.how.1.d": "하루 대화 수 × 30일 × 대화 한 건당 평균 토큰 수로 한 달 예상 토큰량을 구합니다. ‘대화당 턴 수’가 1보다 크면 이후 턴마다 입력으로 다시 전송되는 이전 턴의 토큰도 더합니다.",
      "kp.how.2.t": "입력·출력 나누기",
      "kp.how.2.d": "일반적인 채팅은 입력 40% : 출력 60% 비중이라 이 계산기도 같은 비율을 씁니다.",
      "kp.how.3.t": "API vs 구독 비교",
      "kp.how.3.d": "각 API 모델은 100만 토큰당 입력·출력 가격을 따로 매기고, 월 $20 구독은 정액 요금으로 비교합니다.",
      "kp.table.title": "계산에 쓰인 API 요금표",
      "kp.table.lead": "OpenAI·Anthropic·Google Gemini 공식 요금 페이지에서 2026년 12월에 확인한 100만 토큰당 미국 달러 정가입니다. 빠른 계산을 위해 페이지에 내장되어 있으니, 최신 요금은 공식 페이지에서 확인하세요.",
      "kp.table.col1": "모델 / 요금제",
      "kp.table.col2": "입력 / 100만 토큰",
      "kp.table.col3": "출력 / 100만 토큰",
      "kp.table.flat": "월 $20 정액",
      "kp.table.note": "원화 환산: $1 = 1,400원(추정). 글 길이 프리셋: 짧게 = 500 토큰, 보통 = 1,200 토큰, 길게 = 3,000 토큰. OpenAI 요금은 표준 단축 컨텍스트(입력 272K 토큰 이하) 기준이고, Claude Haiku 5.5는 10만 토큰 이하 프롬프트 기준입니다. 정액제: ChatGPT Plus 월 $20, Claude Pro 월간 결제 시 월 $20(연간 결제 시 월 $17).",
      "kp.when.title": "구독이 더 유리한 경우는?",
      "kp.when.p1": "가볍거나 보통 수준으로 쓴다면 GPT-6 Luna, Claude Haiku 5.5, Gemini 3.5 Flash-Lite 같은 API 종량제 모델이 월 몇 천 원대에 그쳐 $20 구독보다 훨씬 저렴한 경우가 많아요. 손익분기점은 사용량에 따라 빠르게 움직입니다. 보통 길이(약 1,200토큰)로 GPT-6.2 Sol API를 쓰면 하루 약 82회 대화에서 월 $20에 닿고, 3,000토큰짜리 긴 대화를 하루 100회 하면 정액제의 몇 배가 됩니다.",
      "kp.when.p2": "ChatGPT Plus·Claude Pro 같은 정액제에는 앱, 음성 모드, 이미지 생성, 더 높은 사용 한도가 함께 들어 있어 API 토큰 요금과는 구성이 다릅니다. 위 계산기로 내 습관에는 어느 쪽이 유리한지 확인해 보세요.",
      "kp.faq.title": "AI 구독 vs API 자주 묻는 질문",
      "faq.k1.q": "ChatGPT Plus가 API보다 싼가요?",
      "faq.k1.a": "사용량에 달려 있어요. 하루 몇 번 수준의 가벼운 채팅이라면 GPT-6 Luna·Claude Haiku 5.5·Gemini 3.5 Flash-Lite 같은 API 모델이 월 몇 달러면 충분하고, GPT-6.2 Sol도 하루 25회 기준 약 $6.12입니다. 매일 많이 쓴다면 보통 월 $20 정액 구독이 더 유리하며, GPT-6.3 Astra 같은 최상위 모델은 보통 사용량에서도 이미 월 약 $24.48입니다. 위의 가벼움·보통·헤비 버튼으로 내 습관의 손익분기점을 확인해 보세요.",
      "faq.k2.q": "$20 ChatGPT Plus 구독은 API로 치면 하루 몇 번인가요?",
      "faq.k2.a": "보통 길이(약 1,200토큰) 기준으로 GPT-6.2 Sol API는 하루 약 82회 대화에서 월 $20에 가까워지고, Gemini Carbon은 약 41회, GPT-6.3 Astra는 약 21회입니다. GPT-6 Luna·Claude Haiku 5.5·Gemini 3.5 Flash-Lite 같은 가벼운 모델은 헤비 프리셋에서도 $20보다 훨씬 저렴합니다.",
      "faq.k3.q": "원화 환율은 얼마로 계산하나요?",
      "faq.k3.a": "편의상 $1 = 1,400원으로 환산합니다. ‘₩ KRW’ 버튼을 눌러 달러 원금액으로 바꿔 볼 수 있어요.",
      "faq.k4.q": "이 요금은 공식·최신 요금인가요?",
      "faq.k4.a": "100만 토큰당 정가는 2026년 12월에 OpenAI·Anthropic·Google Gemini 공식 요금 페이지에서 확인했습니다(2026년 12월 기준 확인). OpenAI 표준 단축 컨텍스트(입력 272K 토큰 이하), Claude Haiku 5.5는 10만 토큰 이하 프롬프트 기준, Gemini 유료 등급 정가를 사용했습니다. 다만 월 예상액은 여전히 추정치이고 업체가 가격과 모델 이름을 자주 바꾸므로, 결정 전에 공식 페이지에서 확인하세요.",
      "faq.k5.q": "API 요금에는 구독 기능이 다 포함되나요?",
      "faq.k5.a": "아니요. 구독에는 보통 채팅 앱, 음성 모드, 이미지 생성, 더 높은 한도가 포함됩니다. 이 계산기는 텍스트 토큰 API 비용과 월 정액 요금만 비교합니다.",
      "faq.k6.q": "매 API 호출마다 다시 전송되는 이전 메시지도 계산에 포함되나요?",
      "faq.k6.a": "네, ‘대화당 턴 수’를 1보다 크게 두면 포함됩니다. 각 턴은 그 대화의 이전 턴 전체를 입력 토큰으로 다시 전송하고, 계산기는 이 누적 토큰을 입력 쪽에 더합니다. 기본값은 1턴(매 메시지가 새 대화)이라 이 FAQ의 숫자들은 이전 대화 재전송이 없는 기준입니다. 프롬프트 캐싱 할인(예: 캐시 입력 요금)과 추론(reasoning) 토큰은 반영하지 않았으므로 실제 청구액은 늘거나 줄 수 있습니다.",
      "kp.disclaimer.title": "꼭 확인하세요",
      "kp.disclaimer.body": "이 페이지의 모든 숫자는 견적이 아닌 추정치입니다. 언어마다 토큰 수가 달라서 한국어는 같은 내용이라도 영어보다 토큰을 더 쓸 수 있고, 실제 청구액은 모델 선택·프롬프트 캐싱 할인(계산기 미반영)·대화당 턴 수(이전 턴이 입력으로 재전송)·출력 길이에 따라 달라집니다. 가격은 2026년 12월에 OpenAI·Anthropic·Google 공식 요금 페이지를 기준으로 확인해 반영했습니다(2026년 12월 기준 확인). 구독하거나 갈아타기 전에 항상 각 서비스 공식 요금표를 확인하세요."
    }
  };

  /* Expose pure helpers (used by the build/test script too). */
  if (typeof window !== "undefined") {
    window.TrimAI = {
      I18N: I18N,
      MODELS: MODELS,
      FX: FX,
      TOKENS_MAP: TOKENS_MAP,
      cleanTextWith: cleanTextWith,
      runClean: runClean,
      computeRows: computeRows
    };
  }
  if (typeof document === "undefined") return;

  /* ------------------------------------------------------------------------
     DOM wiring (browser only)
     ------------------------------------------------------------------------ */
  var PAGE = document.documentElement.getAttribute("data-page") || "hub";
  var $ = function (id) { return document.getElementById(id); };

  function readStore(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeStore(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) {}
  }

  function detectLang() {
    var m = /[?&]lang=(ko|en)(?:&|$)/.exec(window.location.search || "");
    if (m) return m[1];
    var saved = readStore("trimai_lang");
    if (saved === "ko" || saved === "en") return saved;
    var nav = (navigator.language || (navigator.languages && navigator.languages[0]) || "en").toLowerCase();
    return nav.indexOf("ko") === 0 ? "ko" : "en";
  }

  var state = {
    lang: detectLang(),
    currency: "usd",
    preset: "email",
    msgs: 25,
    lenIdx: 2,
    turns: 1,
    optOpen: false
  };

  (function initState() {
    var savedCur = readStore("trimai_currency");
    if (savedCur === "krw" || savedCur === "usd") state.currency = savedCur;
    else state.currency = state.lang === "ko" ? "krw" : "usd";

    var savedPreset = readStore("trimai_preset");
    if (savedPreset === "email" || savedPreset === "chat" || savedPreset === "plain" || savedPreset === "md") {
      state.preset = savedPreset;
    } else {
      var pageDefaultPreset = document.documentElement.getAttribute("data-default-preset");
      if (pageDefaultPreset === "email" || pageDefaultPreset === "chat" || pageDefaultPreset === "plain" || pageDefaultPreset === "md") {
        state.preset = pageDefaultPreset;
      }
    }
    var savedMsgs = Number(readStore("trimai_msgs"));
    if (savedMsgs >= 2 && savedMsgs <= 200) state.msgs = Math.round(savedMsgs);
    var savedLen = Number(readStore("trimai_len"));
    if (savedLen >= 1 && savedLen <= 3) state.lenIdx = Math.round(savedLen);
    var savedTurns = Number(readStore("trimai_turns"));
    if (savedTurns >= 1 && savedTurns <= 20) state.turns = Math.round(savedTurns);
  })();

  /* ---------- Shared UI bits ---------- */
  var toastTimer = null;
  function showToast(msg) {
    var t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 1900);
  }

  function updateOptToggleLabel() {
    var span = $("t-opt-toggle");
    if (!span) return;
    var t = I18N[state.lang];
    span.textContent = state.optOpen ? t["c.optOpen"] : t["c.optClosed"];
  }

  function syncPresetChips() {
    var chips = $("preset-chips");
    if (!chips) return;
    var pills = chips.querySelectorAll(".pill");
    for (var i = 0; i < pills.length; i++) {
      var on = pills[i].getAttribute("data-preset") === state.preset;
      pills[i].classList.toggle("active", on);
      pills[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  function getCleanOptions() {
    var bold = $("opt-bold"), dash = $("opt-dash"), quotes = $("opt-quotes"), lines = $("opt-lines");
    return {
      preset: state.preset,
      bold: bold ? bold.checked : true,
      dash: dash ? dash.checked : true,
      quotes: quotes ? quotes.checked : true,
      lines: lines ? lines.checked : true
    };
  }

  function renderCleaner() {
    var input = $("input-text");
    var output = $("output-text");
    if (!input || !output) return;
    var t = I18N[state.lang];
    var raw = input.value || "";
    var detail = runClean(raw, getCleanOptions());
    var out = detail.text;

    var badge = $("diff-badge");
    if (badge) {
      if (!raw.length) {
        badge.textContent = "0" + t["c.chars"];
      } else if (raw.length > out.length) {
        badge.textContent = raw.length + " → " + out.length + " (-" + (raw.length - out.length) + ")";
      } else {
        badge.textContent = out.length + t["c.chars"];
      }
      badge.classList.toggle("cleaned", raw.length > 0 && out.length < raw.length);
    }

    if (out.length) {
      output.textContent = out;
      output.classList.remove("is-empty");
    } else {
      output.textContent = t["c.emptyHint"];
      output.classList.add("is-empty");
    }
    var copyBtn = $("btn-copy");
    if (copyBtn) copyBtn.disabled = !out.length;
    var dlBtn = $("btn-download");
    if (dlBtn) dlBtn.disabled = !out.length;
    var note = $("clean-note");
    if (note) {
      var noteText = raw.length && typeof t["c.statsLine"] === "function" ? t["c.statsLine"](detail.stats) : "";
      note.textContent = noteText;
      note.classList.toggle("hidden", !noteText);
    }
  }

  function selectOutput() {
    var box = $("output-text");
    if (!box) return;
    try {
      var range = document.createRange();
      range.selectNodeContents(box);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (e) {}
  }

  function legacyCopy(text, t) {
    var ok = false;
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    try {
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      ok = document.execCommand("copy");
    } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) { showToast(t["c.copied"]); return; }
    selectOutput();
    showToast(t["c.selectedHint"]);
  }

  function copyCleanResult() {
    var input = $("input-text");
    if (!input) return;
    var out = cleanTextWith(input.value, getCleanOptions());
    if (!out) return;
    var t = I18N[state.lang];
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        navigator.clipboard.writeText(out).then(function () {
          showToast(t["c.copied"]);
        }, function () {
          legacyCopy(out, t);
        });
        return;
      } catch (e) {}
    }
    legacyCopy(out, t);
  }

  function downloadCleanResult() {
    var input = $("input-text");
    if (!input) return;
    var out = cleanTextWith(input.value, getCleanOptions());
    if (!out) return;
    var t = I18N[state.lang];
    try {
      var blob = new Blob([out], { type: "text/plain;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      var d = new Date();
      var pad = function (n) { return (n < 10 ? "0" : "") + n; };
      a.href = url;
      a.download = "trimai-clean-" + d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + ".txt";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      showToast(t["c.downloaded"]);
    } catch (e) {}
  }

  function initCleaner() {
    var input = $("input-text");
    var output = $("output-text");
    if (!input || !output) return;

    if (!input.value) input.value = state.lang === "ko" ? SAMPLE_KO : SAMPLE_EN;

    var chips = $("preset-chips");
    if (chips) {
      chips.addEventListener("click", function (e) {
        var btn = e.target && e.target.closest ? e.target.closest(".pill") : null;
        if (!btn) return;
        state.preset = btn.getAttribute("data-preset");
        writeStore("trimai_preset", state.preset);
        syncPresetChips();
        renderCleaner();
      });
    }

    var optToggle = $("btn-opt-toggle");
    if (optToggle) {
      optToggle.addEventListener("click", function () {
        state.optOpen = !state.optOpen;
        var panel = $("opt-panel");
        if (panel) panel.classList.toggle("hidden", !state.optOpen);
        optToggle.setAttribute("aria-expanded", String(state.optOpen));
        updateOptToggleLabel();
      });
    }

    var optIds = ["opt-bold", "opt-dash", "opt-quotes", "opt-lines"];
    for (var i = 0; i < optIds.length; i++) {
      var el = $(optIds[i]);
      if (el) el.addEventListener("change", renderCleaner);
    }

    input.addEventListener("input", renderCleaner);

    var sampleBtn = $("btn-sample");
    if (sampleBtn) {
      sampleBtn.addEventListener("click", function () {
        input.value = state.lang === "ko" ? SAMPLE_KO : SAMPLE_EN;
        renderCleaner();
      });
    }
    var clearBtn = $("btn-clear");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        input.value = "";
        renderCleaner();
        try { input.focus(); } catch (e) {}
      });
    }
    var copyBtn = $("btn-copy");
    if (copyBtn) copyBtn.addEventListener("click", copyCleanResult);
    var dlBtn = $("btn-download");
    if (dlBtn) dlBtn.addEventListener("click", downloadCleanResult);

    syncPresetChips();
  }

  /* ---------- Cost calculator ---------- */
  function fmtMoney(usd) {
    if (state.currency === "krw") {
      var krw = Math.round(usd * FX);
      if (state.lang === "ko") return krw.toLocaleString("ko-KR") + "원";
      return "\u20A9" + krw.toLocaleString("en-US");
    }
    if (usd > 0 && usd < 0.005) return "<$0.01";
    var s = usd >= 100 ? usd.toFixed(0) : usd.toFixed(2);
    return "$" + s.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  }

  function renderCost() {
    var list = $("cost-list");
    if (!list) return;
    var t = I18N[state.lang];
    var result = computeRows(state.msgs, state.lenIdx, state.turns);
    var monthlyTokens = result.monthlyTokens;
    var historyTokens = result.historyTokens;
    var rows = result.rows;

    var vMsgs = $("v-msgs");
    if (vMsgs) vMsgs.textContent = state.msgs + t["k.msgUnit"];
    var vLen = $("v-len");
    if (vLen) vLen.textContent = t["k.len" + state.lenIdx];
    var vTurns = $("v-turns");
    if (vTurns) vTurns.textContent = t["k.turnsFmt"](state.turns);
    var mTok = $("t-monthly-tokens");
    if (mTok) {
      if (state.lang === "ko") {
        var koLine = t["k.monthlyPrefix"] + Math.round(monthlyTokens / 10000).toLocaleString("ko-KR") + t["k.monthlySuffix"];
        if (state.turns > 1) koLine += t["k.historyNoteFmt"](Math.round(historyTokens / 10000).toLocaleString("ko-KR"));
        mTok.textContent = koLine;
      } else {
        var enLine = t["k.monthlyPrefix"] + (monthlyTokens / 1000000).toFixed(2) + t["k.monthlySuffix"];
        if (state.turns > 1) enLine += t["k.historyNoteFmt"]((historyTokens / 1000000).toFixed(2));
        mTok.textContent = enLine;
      }
    }

    var quick = $("quick-presets");
    if (quick) {
      var qBtns = quick.querySelectorAll(".quick-btn");
      for (var i = 0; i < qBtns.length; i++) {
        var match = Number(qBtns[i].getAttribute("data-msgs")) === state.msgs &&
          Number(qBtns[i].getAttribute("data-len")) === state.lenIdx;
        qBtns[i].classList.toggle("active", match);
        qBtns[i].setAttribute("aria-pressed", match ? "true" : "false");
      }
    }

    var maxUsd = Math.max(rows[rows.length - 1].usd, 20);
    var cheapest = null;
    var cheapestNames = [];
    var flagship = null;
    for (var k = 0; k < rows.length; k++) {
      if (rows[k].name === "GPT-6.2 Sol") flagship = rows[k];
    }
    for (var c = 0; c < rows.length; c++) {
      if (rows[c].type !== "api") continue;
      if (!cheapest) cheapest = rows[c];
      if (Math.abs(rows[c].usd - cheapest.usd) < 1e-9) cheapestNames.push(rows[c].name);
    }
    if (!cheapest) cheapest = rows[0];
    var ref = flagship || rows[0];

    var heroTitle = $("hero-title");
    var heroSub = $("hero-sub");
    if (heroTitle && heroSub) {
      if (ref.usd > 20) {
        heroTitle.textContent = t["k.verdictSubFmt"](ref.name) + " · " + fmtMoney(20);
        heroSub.textContent = t["k.subDescFmt"](ref.name, fmtMoney(ref.usd), fmtMoney(ref.usd - 20));
      } else {
        heroTitle.textContent = t["k.verdictApiFmt"](ref.name) + " · " + fmtMoney(ref.usd);
        heroSub.textContent = t["k.saveFmt"](ref.name, fmtMoney(ref.usd), fmtMoney(Math.max(0, 20 - ref.usd)));
      }
    }
    var heroCheapest = $("hero-cheapest");
    if (heroCheapest) {
      var cheapLine = t["k.cheapestFmt"](cheapestNames.join(" & "), fmtMoney(cheapest.usd));
      cheapLine += cheapest.usd < 20 ? t["k.cheapestBelow"] : t["k.cheapestAbove"];
      heroCheapest.textContent = cheapLine;
    }

    var html = "";
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var pct = Math.max(5, Math.min(100, (row.usd / maxUsd) * 100));
      var isLowest = row.type === "api" && Math.abs(row.usd - cheapest.usd) < 1e-9;
      var isRef = row === ref && row.name === "GPT-6.2 Sol";
      var tagClass = isLowest ? "tag best" : (isRef ? "tag ref" : "tag");
      var tagText = isLowest ? t["k.bestTag"] : (isRef ? t["k.refTag"] : (row.type === "sub" ? t["k.subTag"] : t["k.apiTag"]));
      var fillClass = isLowest ? "fill best" : (row.type === "sub" ? "fill sub" : "fill");
      html +=
        '<div class="cost-item">' +
          '<div class="cost-top">' +
            '<span class="cost-name">' + row.name + '<span class="' + tagClass + '">' + tagText + '</span></span>' +
            '<span class="cost-val mono">' + fmtMoney(row.usd) + '</span>' +
          '</div>' +
          '<div class="track"><div class="' + fillClass + '" style="width:' + pct + '%"></div></div>' +
        '</div>';
    }
    list.innerHTML = html;
  }

  function initCost() {
    var list = $("cost-list");
    if (!list) return;

    var msgsRange = $("r-msgs");
    var lenRange = $("r-len");
    if (msgsRange) {
      msgsRange.value = state.msgs;
      msgsRange.addEventListener("input", function () {
        state.msgs = Number(this.value);
        writeStore("trimai_msgs", String(state.msgs));
        renderCost();
      });
    }
    if (lenRange) {
      lenRange.value = state.lenIdx;
      lenRange.addEventListener("input", function () {
        state.lenIdx = Number(this.value);
        writeStore("trimai_len", String(state.lenIdx));
        renderCost();
      });
    }
    var turnsRange = $("r-turns");
    if (turnsRange) {
      turnsRange.value = state.turns;
      turnsRange.addEventListener("input", function () {
        state.turns = Math.max(1, Math.min(20, Number(this.value) || 1));
        writeStore("trimai_turns", String(state.turns));
        renderCost();
      });
    }

    var quick = $("quick-presets");
    if (quick) {
      quick.addEventListener("click", function (e) {
        var btn = e.target && e.target.closest ? e.target.closest(".quick-btn") : null;
        if (!btn) return;
        state.msgs = Number(btn.getAttribute("data-msgs"));
        state.lenIdx = Number(btn.getAttribute("data-len"));
        if (msgsRange) msgsRange.value = state.msgs;
        if (lenRange) lenRange.value = state.lenIdx;
        writeStore("trimai_msgs", String(state.msgs));
        writeStore("trimai_len", String(state.lenIdx));
        renderCost();
      });
    }

    var curBtn = $("btn-currency");
    if (curBtn) {
      curBtn.addEventListener("click", function () {
        state.currency = state.currency === "krw" ? "usd" : "krw";
        writeStore("trimai_currency", state.currency);
        applyLang();
      });
    }
  }

  /* ---------- Hub tabs (index.html only) ---------- */
  function initHubTabs() {
    var tabCleaner = $("tab-cleaner");
    var tabCost = $("tab-cost");
    var panelCleaner = $("panel-cleaner");
    var panelCost = $("panel-cost");
    if (!tabCleaner || !tabCost || !panelCleaner || !panelCost) return;

    function setTab(tab, save) {
      var isCleaner = tab !== "cost";
      tabCleaner.classList.toggle("active", isCleaner);
      tabCost.classList.toggle("active", !isCleaner);
      tabCleaner.setAttribute("aria-selected", String(isCleaner));
      tabCost.setAttribute("aria-selected", String(!isCleaner));
      panelCleaner.classList.toggle("hidden", !isCleaner);
      panelCost.classList.toggle("hidden", isCleaner);
      if (save) {
        writeStore("trimai_tab", isCleaner ? "cleaner" : "cost");
        try { window.history.replaceState(null, "", isCleaner ? "#cleaner" : "#cost"); } catch (e) {}
      }
      if (!isCleaner) renderCost();
    }

    tabCleaner.addEventListener("click", function () { setTab("cleaner", true); });
    tabCost.addEventListener("click", function () { setTab("cost", true); });

    var initial = "cleaner";
    var hash = (window.location.hash || "").replace("#", "");
    if (hash === "cost" || hash === "cleaner") {
      initial = hash;
    } else {
      var savedTab = readStore("trimai_tab");
      if (savedTab === "cost" || savedTab === "cleaner") initial = savedTab;
    }
    setTab(initial, false);
  }

  /* ---------- Language ---------- */
  function applyLang() {
    var t = I18N[state.lang];
    document.documentElement.lang = state.lang;

    var titleKey = "meta." + PAGE + ".title";
    if (t[titleKey]) document.title = t[titleKey];
    var descKey = "meta." + PAGE + ".desc";
    var descEl = document.querySelector('meta[name="description"]');
    if (descEl && t[descKey]) descEl.setAttribute("content", t[descKey]);

    /* Keep Open Graph locale in step with the language actually shown. */
    var ogLocale = document.querySelector('meta[property="og:locale"]');
    if (ogLocale) ogLocale.setAttribute("content", state.lang === "ko" ? "ko_KR" : "en_US");
    var ogLocaleAlt = document.querySelector('meta[property="og:locale:alternate"]');
    if (ogLocaleAlt) ogLocaleAlt.setAttribute("content", state.lang === "ko" ? "en_US" : "ko_KR");

    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      if (typeof t[key] === "string") nodes[i].textContent = t[key];
    }
    var ariaNodes = document.querySelectorAll("[data-i18n-aria]");
    for (var j = 0; j < ariaNodes.length; j++) {
      var akey = ariaNodes[j].getAttribute("data-i18n-aria");
      if (typeof t[akey] === "string") ariaNodes[j].setAttribute("aria-label", t[akey]);
    }

    var curBtn = $("btn-currency");
    if (curBtn) curBtn.textContent = state.currency === "krw" ? t["k.curKrw"] : t["k.curUsd"];

    updateOptToggleLabel();
    renderCleaner();
    renderCost();
  }

  function init() {
    initCleaner();
    initCost();
    initHubTabs();

    var langBtn = $("btn-lang");
    if (langBtn) {
      langBtn.addEventListener("click", function () {
        state.lang = state.lang === "ko" ? "en" : "ko";
        writeStore("trimai_lang", state.lang);
        applyLang();
      });
    }

    applyLang();
  }

  init();
})();
