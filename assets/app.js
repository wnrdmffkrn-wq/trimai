/* ==========================================================================
   TrimAI — shared i18n + tool logic
   No dependencies. Everything runs 100% in the browser (no network calls).
   ========================================================================== */
(function () {
  "use strict";

  var FX = 1400;
  var TOKENS_MAP = [0, 500, 1200, 3000];
  var MODELS = [
    { name: "Gemini 2.5 Flash", type: "api", inPrice: 0.15, outPrice: 0.60 },
    { name: "GPT-4o mini", type: "api", inPrice: 0.15, outPrice: 0.60 },
    { name: "Claude 3.5 Haiku", type: "api", inPrice: 0.80, outPrice: 4.00 },
    { name: "GPT-4o", type: "api", inPrice: 2.50, outPrice: 10.00 },
    { name: "Claude Sonnet", type: "api", inPrice: 3.00, outPrice: 15.00 },
    { name: "ChatGPT Plus / Claude Pro", type: "sub", flatUsd: 20.00 }
  ];

  var SAMPLE_EN = "## AI Draft \u2014 Quick Summary\n\nHi team! Here are the **key takeaways** from today\u2019s call.\n\n---\n\n* **Next Step** \u2014 Launch beta on Monday at 10 AM \u201Csharp\u201D\n* Check the [project brief](https://example.com) before Friday.\n* Feel free to reach out anytime!\n\n\nBest regards.";
  var SAMPLE_KO = "## AI \uc791\uc131 \ucd08\uc548 \u2014 \ud68c\uc758 \uc694\uc57d\n\n\uc548\ub155\ud558\uc138\uc694! **\uc624\ub298 \ud68c\uc758 \ud575\uc2ec \ub0b4\uc6a9**\uc744 \uc815\ub9ac\ud588\uc2b5\ub2c8\ub2e4.\n\n---\n\n* **\uc77c\uc815 \ud655\uc815** \u2014 \ub2e4\uc74c \uc8fc \uc6d4\uc694\uc77c \uc624\uc804 10\uc2dc \u201C\uc628\ub77c\uc778 \ud0a5\uc624\ud504\u201D\n* [\ucc38\uace0 \uc790\ub8cc](https://example.com) \ubbf8\ub9ac \ud655\uc778 \ubd80\ud0c1\ub4dc\ub9bd\ub2c8\ub2e4.\n* \ucd94\uac00 \uc9c8\ubb38\uc740 \uc5b8\uc81c\ub4e0 \u2018\ud3b8\ud558\uac8c\u2019 \ub9d0\uc500\ud574 \uc8fc\uc138\uc694!\n\n\n\uac10\uc0ac\ud569\ub2c8\ub2e4.";

  /* ------------------------------------------------------------------------
     Pure helpers (no DOM) — also exposed for tests via window.TrimAI
     ------------------------------------------------------------------------ */
  function cleanTextWith(raw, opts) {
    opts = opts || {};
    var s = String(raw == null ? "" : raw).replace(/\r\n?/g, "\n");
    var preset = opts.preset || "email";
    var removeBold = opts.bold !== false;
    var fixDash = opts.dash !== false;
    var fixQuotes = opts.quotes !== false;
    var fixLines = opts.lines !== false;

    if (fixQuotes) s = s.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");
    if (fixDash) s = s.replace(/\s*[\u2014\u2013]\s*/g, " - ");

    if (preset !== "md") {
      s = s.replace(/^#{1,6}\s*/gm, "");
      s = s.replace(/^\s*([-*_]){3,}\s*$/gm, "");
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)");
      s = s.replace(/`([^`]+)`/g, "$1");
      if (removeBold) {
        s = s.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1").replace(/\*([^*\n]+)\*/g, "$1");
      }
      if (preset === "email") {
        s = s.replace(/^\s*[*+-]\s+/gm, "\u2022 ");
      } else if (preset === "chat") {
        s = s.replace(/^\s*[*+-]\s+/gm, "- ");
        s = s.replace(/\n{2,}/g, "\n");
      } else if (preset === "plain") {
        s = s.replace(/^\s*[*+-]\s+/gm, "");
        s = s.replace(/\s*\((https?:\/\/[^\s)]+)\)/g, " $1");
      }
    } else {
      s = s.replace(/^\s*\*\s+/gm, "- ");
    }

    if (fixLines) {
      s = s.replace(/[ \t]+$/gm, "");
      s = s.replace(/\n{3,}/g, "\n\n");
    }
    return s.replace(/^\s+|\s+$/g, "");
  }

  function computeRows(msgs, lenIdx) {
    var tok = TOKENS_MAP[lenIdx] || 1200;
    var monthlyTokens = msgs * 30 * tok;
    var inM = (monthlyTokens * 0.4) / 1000000;
    var outM = (monthlyTokens * 0.6) / 1000000;
    var rows = MODELS.map(function (m) {
      return {
        name: m.name,
        type: m.type,
        usd: m.type === "sub" ? m.flatUsd : inM * m.inPrice + outM * m.outPrice
      };
    });
    rows.sort(function (a, b) { return a.usd - b.usd; });
    return { monthlyTokens: monthlyTokens, rows: rows };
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

      "nav.aria": "Main navigation",
      "nav.home": "Home",
      "nav.clean": "Text Cleaner",
      "nav.cost": "Cost Calculator",
      "brand.aria": "TrimAI home",
      "lang.btn": "한국어",
      "lang.aria": "Switch language to Korean",
      "crumbs.aria": "Breadcrumb",
      "crumb.home": "Home",
      "crumb.clean": "AI Text Cleaner",
      "crumb.cost": "AI Cost Calculator",

      "footer.aria": "Footer",
      "footer.tagline": "Free AI text cleaner & AI cost calculator. Everything runs in your browser.",
      "footer.privacy": "All processing happens on your device. No text is uploaded or stored.",
      "footer.estimate": "Costs are estimates — check official pricing pages before deciding.",
      "footer.rights": "© 2026 TrimAI",
      "footer.feedback.title": "Found a bug or have a feature idea?",
      "footer.feedback.email": "Send feedback (Email)",
      "footer.feedback.github": "GitHub Issues",

      "hub.kicker": "TRIMAI · FREE · NO SIGN-UP",
      "hub.h1": "AI text cleaner & AI cost calculator",
      "hub.sub": "Paste any ChatGPT, Claude, or Gemini reply to strip messy formatting in one click — or compare ChatGPT Plus and Claude Pro with API pricing in seconds. Everything runs privately in your browser.",
      "hub.badge1": "100% in-browser",
      "hub.badge2": "No sign-up",
      "hub.badge3": "Free forever",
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
      "c.copied": "Copied to clipboard!",
      "c.selectedHint": "Selected — press Ctrl/⌘+C to copy",
      "c.emptyHint": "Paste an AI reply on the left and it will be cleaned instantly.",
      "c.chars": " chars",

      "k.heroKicker": "Best option for this usage",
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
      "k.len1": "Short (500 tokens)",
      "k.len2": "Medium (1,200 tokens)",
      "k.len3": "Long (3,000 tokens)",
      "k.msgUnit": "/day",
      "k.monthlyPrefix": "Est. monthly: ~",
      "k.monthlySuffix": "M tokens",
      "k.bestTag": "Lowest",
      "k.subTag": "Flat",
      "k.apiTag": "API",
      "k.verdictApi": "Pay-as-you-go wins",
      "k.verdictSub": "Flat subscription wins",
      "k.saveFmt": function (m) { return "Save about " + m + "/mo vs a flat $20 plan."; },
      "k.subDesc": "At this volume, a flat monthly plan is the safer pick.",
      "k.note": "* Estimates only: 40% input / 60% output tokens, 30-day month, $1 = 1,400 KRW. Check each provider's official pricing page for current rates.",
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
      "cp.how.3.d": "The result updates as you type. Press Copy clean text and paste it anywhere — email, docs, Notion, or KakaoTalk.",
      "cp.clean.title": "What the cleaner removes",
      "cp.clean.lead": "Every option runs locally in JavaScript. Turn any rule off under Options.",
      "cp.f1.t": "Bold and italic asterisks",
      "cp.f1.d": "Strips **, __, and * wrappers around bold and italic words while keeping the words themselves.",
      "cp.f2.t": "Markdown headings",
      "cp.f2.d": "Removes #, ##, and ### prefixes at the start of lines so headings read like plain sentences.",
      "cp.f3.t": "Horizontal rules",
      "cp.f3.d": "Deletes --- and *** divider lines that clutter pasted AI answers.",
      "cp.f4.t": "Links and inline code",
      "cp.f4.d": "Turns [label](url) into label (url) and removes backticks from `code`.",
      "cp.f5.t": "Smart quotes and em-dashes",
      "cp.f5.d": "Curly quotes become straight quotes and long dashes (—) become simple hyphens (-).",
      "cp.f6.t": "Extra blank lines",
      "cp.f6.d": "Trims trailing spaces and collapses runs of empty lines into clean paragraph breaks.",
      "cp.faq.title": "AI text cleaner FAQ",
      "faq.c1.q": "How do I remove asterisks from ChatGPT text?",
      "faq.c1.a": "Paste the ChatGPT reply into the cleaner above. The “Remove **bold** asterisks” option is on by default, so double and single asterisks around bold and italic words disappear as you type. Then press “Copy clean text” to copy the result.",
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

      "kp.kicker": "FREE AI COST CALCULATOR · NO SIGN-UP",
      "kp.h1": "AI Cost Calculator — ChatGPT Plus vs API, Claude Pro vs API",
      "kp.sub": "Choose how much you chat — or drag the sliders — to estimate your monthly bill on pay-as-you-go API pricing versus a flat $20/month subscription like ChatGPT Plus or Claude Pro.",
      "kp.how.title": "How the estimate works",
      "kp.how.1.t": "Count your messages",
      "kp.how.1.d": "Daily messages × 30 days × average tokens per message gives your estimated monthly token volume.",
      "kp.how.2.t": "Split input and output",
      "kp.how.2.d": "A typical chat is about 40% input tokens and 60% output tokens, which is the ratio used here.",
      "kp.how.3.t": "Compare API vs subscription",
      "kp.how.3.d": "Each API model is priced per 1M tokens (input and output separately). The $20 subscription is compared as a flat monthly fee.",
      "kp.table.title": "API prices used in this calculator",
      "kp.table.lead": "Reference list prices per 1 million tokens in USD. They are built into this page for speed and offline use — check the official pages for current rates.",
      "kp.table.col1": "Model / plan",
      "kp.table.col2": "Input / 1M tokens",
      "kp.table.col3": "Output / 1M tokens",
      "kp.table.flat": "$20 / month (flat)",
      "kp.table.note": "Exchange rate used for KRW: $1 = 1,400 KRW. Message size presets: Short = 500 tokens, Medium = 1,200 tokens, Long = 3,000 tokens.",
      "kp.when.title": "When is a subscription the better deal?",
      "kp.when.p1": "For light and regular chat, pay-as-you-go API models such as GPT-4o mini, Gemini 2.5 Flash, and Claude 3.5 Haiku are often only a few dollars a month — well under a $20 subscription. The break-even moves quickly with usage: at medium message length (about 1,200 tokens), GPT-4o API usage reaches $20 around 80 messages a day, and long 3,000-token conversations at 100 messages a day cost several times the flat fee.",
      "kp.when.p2": "A flat plan like ChatGPT Plus or Claude Pro bundles apps, voice mode, image generation, and higher usage limits that API token pricing does not include. Use the calculator above to see which side wins for your own habits.",
      "kp.faq.title": "AI subscription vs API FAQ",
      "faq.k1.q": "Is ChatGPT Plus cheaper than using the API?",
      "faq.k1.a": "It depends on usage. For light chat — a handful of messages a day — API models like GPT-4o mini or Gemini Flash can cost only a few dollars a month. For heavy daily use, the flat $20 subscription is usually the better deal. Try the Light, Regular, and Heavy presets above to see the break-even for your habits.",
      "faq.k2.q": "How many messages does a $20 ChatGPT Plus plan equal on the API?",
      "faq.k2.a": "At medium message length (about 1,200 tokens), GPT-4o API pricing reaches about $20 a month at roughly 80 messages a day. Lighter models such as GPT-4o mini and Gemini 2.5 Flash stay well below $20 even at the Heavy preset.",
      "faq.k3.q": "What exchange rate is used for KRW?",
      "faq.k3.a": "The calculator converts at $1 = 1,400 KRW as a convenience estimate. Use the ₩ KRW button to switch to raw US dollars.",
      "faq.k4.q": "Are these prices official and up to date?",
      "faq.k4.a": "No. They are reference estimates based on published API list prices when this page was built. AI providers change prices and model names often, so confirm on the official OpenAI, Anthropic, and Google pricing pages before deciding.",
      "faq.k5.q": "Does API pricing include everything a subscription does?",
      "faq.k5.a": "No. Subscriptions usually bundle chat apps, voice mode, image generation, and higher limits. This calculator compares only text-token API cost with the flat monthly fee.",
      "kp.disclaimer.title": "Please note",
      "kp.disclaimer.body": "Every number on this page is an estimate, not a quote. Token counts vary by language — Korean text can use more tokens per character than English — and real bills depend on model choice, cached input, and output length. Prices were hard-coded in December 2026. Always check the provider's official pricing page before subscribing or switching."
    },

    ko: {
      "meta.hub.title": "TrimAI — AI 복붙 글 정리 & AI 구독 비용 계산기 (무료)",
      "meta.hub.desc": "ChatGPT·Claude 답변의 마크다운 기호를 1초 만에 정리하고, ChatGPT Plus·Claude Pro 구독과 API 비용을 바로 비교하세요. 무료, 가입 없음, 브라우저에서 바로 실행.",
      "meta.clean.title": "AI 복붙 글 정리 — ChatGPT 마크다운·별표 제거 | TrimAI",
      "meta.clean.desc": "AI가 쓴 글의 별표(**), # 제목, 마크다운을 1초 만에 정리하세요. 설치·가입 없이 브라우저에서만 실행되는 무료 AI 텍스트 청소기.",
      "meta.cost.title": "AI 구독 비용 비교 — ChatGPT Plus vs API 계산기 | TrimAI",
      "meta.cost.desc": "ChatGPT Plus($20)·Claude Pro 구독과 API 종량제 요금을 하루 사용량 기준으로 비교해 보세요. 가벼움·보통·헤비 원탭 버튼이 있는 무료 AI 비용 계산기.",

      "nav.aria": "주요 메뉴",
      "nav.home": "홈",
      "nav.clean": "글 청소기",
      "nav.cost": "비용 계산기",
      "brand.aria": "TrimAI 홈",
      "lang.btn": "English",
      "lang.aria": "언어를 영어로 전환",
      "crumbs.aria": "현재 위치",
      "crumb.home": "홈",
      "crumb.clean": "AI 글 청소기",
      "crumb.cost": "AI 비용 계산기",

      "footer.aria": "바닥글",
      "footer.tagline": "무료 AI 복붙 글 정리 & AI 비용 계산기. 모든 기능은 브라우저 안에서만 실행됩니다.",
      "footer.privacy": "모든 처리는 내 기기에서만 이뤄집니다. 붙여넣은 글은 어디에도 전송·저장되지 않습니다.",
      "footer.estimate": "비용은 추정치입니다 — 결정 전 각 서비스 공식 요금표를 확인하세요.",
      "footer.rights": "© 2026 TrimAI",
      "footer.feedback.title": "오류 제보나 추가했으면 하는 기능이 있나요?",
      "footer.feedback.email": "의견 보내기 (이메일)",
      "footer.feedback.github": "GitHub 이슈 등록",

      "hub.kicker": "TRIMAI · 무료 · 가입 없음",
      "hub.h1": "AI 복붙 글 정리 & AI 비용 계산기",
      "hub.sub": "ChatGPT·Claude·제미나이 답변의 지저분한 서식을 1초 만에 지우고, ChatGPT Plus·Claude Pro 구독과 API 요금을 바로 비교하세요. 모든 처리는 브라우저 안에서만 이뤄집니다.",
      "hub.badge1": "브라우저에서만 처리",
      "hub.badge2": "가입 없음",
      "hub.badge3": "평생 무료",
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
      "c.copied": "클립보드에 복사했어요!",
      "c.selectedHint": "선택됐어요 — 길게 누르거나 Ctrl/⌘+C로 복사하세요",
      "c.emptyHint": "왼쪽에 AI 답변을 붙여넣으면 바로 정리돼요.",
      "c.chars": "자",

      "k.heroKicker": "이 사용량에서 가장 유리한 선택",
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
      "k.len1": "짧게 (500 토큰)",
      "k.len2": "보통 (1,200 토큰)",
      "k.len3": "길게 (3,000 토큰)",
      "k.msgUnit": "회",
      "k.monthlyPrefix": "월 예상: ~",
      "k.monthlySuffix": "만 토큰",
      "k.bestTag": "최저가",
      "k.subTag": "정액",
      "k.apiTag": "API",
      "k.verdictApi": "API 종량제 추천",
      "k.verdictSub": "정액 구독 추천",
      "k.saveFmt": function (m) { return "$20 구독 대신 상위 API 기준 매달 약 " + m + " 절약돼요."; },
      "k.subDesc": "이 사용량이라면 정액 구독(ChatGPT Plus / Claude Pro)이 더 든든해요.",
      "k.note": "* 입력 40% : 출력 60%, 한 달 30일, 환율 $1 = 1,400원 기준 추정치입니다. 실제 요금은 각 서비스 공식 요금표를 확인하세요.",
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
      "cp.how.3.d": "결과는 입력하는 즉시 바뀝니다. ‘결과 복사하기’를 누르고 메일·문서·Notion·카톡 어디든 붙여넣으세요.",
      "cp.clean.title": "이런 것들을 지워 드려요",
      "cp.clean.lead": "모든 옵션은 자바스크립트로 이 기기에서만 실행됩니다. 세부 옵션에서 각 규칙을 켜고 끌 수 있어요.",
      "cp.f1.t": "굵게·기울임 별표",
      "cp.f1.d": "굵게(**), 기울임(*)을 감싸던 별표·밑줄 기호만 제거하고 단어는 그대로 둡니다.",
      "cp.f2.t": "마크다운 제목",
      "cp.f2.d": "줄 앞의 #, ##, ### 기호를 지워 제목도 평범한 문장처럼 읽히게 합니다.",
      "cp.f3.t": "구분선",
      "cp.f3.d": "붙여넣은 글을 어지럽히는 ---, *** 구분선을 삭제합니다.",
      "cp.f4.t": "링크·인라인 코드",
      "cp.f4.d": "[라벨](주소)는 ‘라벨 (주소)’로 바꾸고, `코드`의 백틱은 제거합니다.",
      "cp.f5.t": "곡선 따옴표·긴 대시",
      "cp.f5.d": "둥근 따옴표(“ ”)는 곧은 따옴표로, 긴 대시(—)는 짧은 하이픈(-)으로 바꿉니다.",
      "cp.f6.t": "과한 빈 줄",
      "cp.f6.d": "줄 끝 공백을 지우고, 여러 줄로 이어진 빈 줄을 깔끔한 문단 간격으로 줄입니다.",
      "cp.faq.title": "AI 글 청소기 자주 묻는 질문",
      "faq.c1.q": "ChatGPT 글에서 별표(*)를 없애려면?",
      "faq.c1.a": "ChatGPT 답변을 위 청소기에 붙여넣으세요. ‘**굵게** 별표 제거’ 옵션이 기본으로 켜져 있어서, 굵게·기울임을 감싸던 별표가 입력하는 즉시 사라집니다. 그다음 ‘결과 복사하기’를 누르면 끝.",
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

      "kp.kicker": "무료 AI 비용 계산기 · 가입 없음",
      "kp.h1": "AI 구독 비용 비교 — ChatGPT Plus vs API, Claude Pro vs API",
      "kp.sub": "하루 대화 횟수와 글 길이를 고르면, 주요 AI 모델을 API 종량제로 쓸 때와 월 $20 정액 구독(ChatGPT Plus·Claude Pro)을 쓸 때의 월 예상 비용을 바로 비교해 드립니다.",
      "kp.how.title": "이렇게 계산해요",
      "kp.how.1.t": "대화량 세기",
      "kp.how.1.d": "하루 대화 수 × 30일 × 대화 한 건당 평균 토큰 수로 한 달 예상 토큰량을 구합니다.",
      "kp.how.2.t": "입력·출력 나누기",
      "kp.how.2.d": "일반적인 채팅은 입력 40% : 출력 60% 비중이라 이 계산기도 같은 비율을 씁니다.",
      "kp.how.3.t": "API vs 구독 비교",
      "kp.how.3.d": "각 API 모델은 100만 토큰당 입력·출력 가격을 따로 매기고, 월 $20 구독은 정액 요금으로 비교합니다.",
      "kp.table.title": "계산에 쓰인 API 요금표",
      "kp.table.lead": "100만 토큰당 미국 달러 기준 참고 가격입니다. 빠른 계산을 위해 페이지에 내장되어 있으니, 최신 요금은 공식 페이지에서 확인하세요.",
      "kp.table.col1": "모델 / 요금제",
      "kp.table.col2": "입력 / 100만 토큰",
      "kp.table.col3": "출력 / 100만 토큰",
      "kp.table.flat": "월 $20 정액",
      "kp.table.note": "원화 환산: $1 = 1,400원. 글 길이 프리셋: 짧게 = 500 토큰, 보통 = 1,200 토큰, 길게 = 3,000 토큰.",
      "kp.when.title": "구독이 더 유리한 경우는?",
      "kp.when.p1": "가볍거나 보통 수준으로 쓴다면 GPT-4o mini, Gemini 2.5 Flash, Claude 3.5 Haiku 같은 API 종량제 모델이 월 몇 천 원대에 그쳐 $20 구독보다 훨씬 저렴한 경우가 많아요. 손익분기점은 사용량에 따라 빠르게 움직입니다. 보통 길이(약 1,200토큰)로 GPT-4o API를 쓰면 하루 약 80회 대화에서 월 $20에 닿고, 3,000토큰짜리 긴 대화를 하루 100회 하면 정액제의 몇 배가 됩니다.",
      "kp.when.p2": "ChatGPT Plus·Claude Pro 같은 정액제에는 앱, 음성 모드, 이미지 생성, 더 높은 사용 한도가 함께 들어 있어 API 토큰 요금과는 구성이 다릅니다. 위 계산기로 내 습관에는 어느 쪽이 유리한지 확인해 보세요.",
      "kp.faq.title": "AI 구독 vs API 자주 묻는 질문",
      "faq.k1.q": "ChatGPT Plus가 API보다 싼가요?",
      "faq.k1.a": "사용량에 달려 있어요. 하루 몇 번 수준의 가벼운 채팅이라면 GPT-4o mini·Gemini Flash 같은 API 모델이 월 몇 달러면 충분합니다. 매일 많이 쓴다면 보통 월 $20 정액 구독이 더 유리합니다. 위의 가벼움·보통·헤비 버튼으로 내 습관의 손익분기점을 확인해 보세요.",
      "faq.k2.q": "$20 ChatGPT Plus 구독은 API로 치면 하루 몇 번인가요?",
      "faq.k2.a": "보통 길이(약 1,200토큰) 기준으로 GPT-4o API는 하루 약 80회 대화에서 월 $20에 가까워집니다. GPT-4o mini나 Gemini 2.5 Flash 같은 가벼운 모델은 헤비 프리셋에서도 $20보다 훨씬 저렴합니다.",
      "faq.k3.q": "원화 환율은 얼마로 계산하나요?",
      "faq.k3.a": "편의상 $1 = 1,400원으로 환산합니다. ‘₩ KRW’ 버튼을 눌러 달러 원금액으로 바꿔 볼 수 있어요.",
      "faq.k4.q": "이 요금은 공식·최신 요금인가요?",
      "faq.k4.a": "아니요. 페이지를 만들 당시 공개된 API 정가를 바탕으로 한 참고 추정치입니다. AI 업체는 가격과 모델 이름을 자주 바꾸므로, 결정 전에 OpenAI·Anthropic·Google 공식 요금 페이지에서 확인하세요.",
      "faq.k5.q": "API 요금에는 구독 기능이 다 포함되나요?",
      "faq.k5.a": "아니요. 구독에는 보통 채팅 앱, 음성 모드, 이미지 생성, 더 높은 한도가 포함됩니다. 이 계산기는 텍스트 토큰 API 비용과 월 정액 요금만 비교합니다.",
      "kp.disclaimer.title": "꼭 확인하세요",
      "kp.disclaimer.body": "이 페이지의 모든 숫자는 견적이 아닌 추정치입니다. 언어마다 토큰 수가 달라서 한국어는 같은 내용이라도 영어보다 토큰을 더 쓸 수 있고, 실제 청구액은 모델 선택·입력 캐시·출력 길이에 따라 달라집니다. 가격은 2026년 12월 기준으로 직접 입력해 둔 값입니다. 구독하거나 갈아타기 전에 항상 각 서비스 공식 요금표를 확인하세요."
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
    optOpen: false
  };

  (function initState() {
    var savedCur = readStore("trimai_currency");
    if (savedCur === "krw" || savedCur === "usd") state.currency = savedCur;
    else state.currency = state.lang === "ko" ? "krw" : "usd";

    var savedPreset = readStore("trimai_preset");
    if (savedPreset === "email" || savedPreset === "chat" || savedPreset === "plain" || savedPreset === "md") {
      state.preset = savedPreset;
    }
    var savedMsgs = Number(readStore("trimai_msgs"));
    if (savedMsgs >= 2 && savedMsgs <= 200) state.msgs = Math.round(savedMsgs);
    var savedLen = Number(readStore("trimai_len"));
    if (savedLen >= 1 && savedLen <= 3) state.lenIdx = Math.round(savedLen);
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
    var out = cleanTextWith(raw, getCleanOptions());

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
    var result = computeRows(state.msgs, state.lenIdx);
    var monthlyTokens = result.monthlyTokens;
    var rows = result.rows;

    var vMsgs = $("v-msgs");
    if (vMsgs) vMsgs.textContent = state.msgs + t["k.msgUnit"];
    var vLen = $("v-len");
    if (vLen) vLen.textContent = t["k.len" + state.lenIdx];
    var mTok = $("t-monthly-tokens");
    if (mTok) {
      if (state.lang === "ko") {
        mTok.textContent = t["k.monthlyPrefix"] + Math.round(monthlyTokens / 10000).toLocaleString("ko-KR") + t["k.monthlySuffix"];
      } else {
        mTok.textContent = t["k.monthlyPrefix"] + (monthlyTokens / 1000000).toFixed(2) + t["k.monthlySuffix"];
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
    var flagship = null;
    for (var k = 0; k < rows.length; k++) {
      if (rows[k].name === "GPT-4o") flagship = rows[k];
    }

    var heroTitle = $("hero-title");
    var heroSub = $("hero-sub");
    if (heroTitle && heroSub) {
      if (flagship && flagship.usd > 20) {
        heroTitle.textContent = t["k.verdictSub"] + " · " + fmtMoney(20);
        heroSub.textContent = t["k.subDesc"];
      } else {
        var refUsd = flagship ? flagship.usd : rows[0].usd;
        heroTitle.textContent = t["k.verdictApi"] + " · " + fmtMoney(refUsd);
        heroSub.textContent = t["k.saveFmt"](fmtMoney(Math.max(0, 20 - refUsd)));
      }
    }

    var html = "";
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var pct = Math.max(5, Math.min(100, (row.usd / maxUsd) * 100));
      var tagClass = r === 0 ? "tag best" : "tag";
      var tagText = r === 0 ? t["k.bestTag"] : (row.type === "sub" ? t["k.subTag"] : t["k.apiTag"]);
      var fillClass = r === 0 ? "fill best" : (row.type === "sub" ? "fill sub" : "fill");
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
