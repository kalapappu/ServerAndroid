# Pappu Only Etsy — User Instructions (SPEC)

> Rule: user ki permission ke baghair koi code / koi zip nahi banega.
> Ye file user ke faisle record karti hai. Har faisla yahan save hoga.

## 1. Trending Niches tab (DISCUSSED 2026-12-01 — implementation PENDING, permission chahiye)

- Curated/default hardcoded niche list **nahi** hogi. Trend badalta rehta hai, static list ka koi faida nahi.
- "Trending Niches" dabane par **LIVE top-10 trending niches** ayenge.
- Usi tab me **uper Manual Niche Research** hoga: input + Analyze button (apna lafz likho, khud analyze kare).
- Layout: uper manual analyzer, neeche live top-10 list.
- Per-card "Analyze Niche" ka matlab: us niche par live analyzer chalana (engine ek hi).

### Faisla (user CONFIRMED 2026-12-01): source khud chune — OPTION C
Priority order:
1. **Etsy connected (OAuth/API keystring)** → asal Etsy data wahin se.
2. **Nahi to Live Web Search** (Etsy API → Web Search wala auto-rasta, jaise research me likha ata hai).
3. **Nahi to AI estimate** (fallback chain: jo bhi keys save hain — Gemini → Groq → OpenRouter → ... khud shift).
4. Har result par label batayega source konsa tha (Live Etsy / Live Google Search / AI Market Estimate) — pehle se pattern hai.
- "Konsa model sahi dhundhega" = Auto khud faisla karega (v2.29 policy), user ko sochna nahi parega.
- (Purani A/B/C options is faisle me zam ho gayin — uper priority order final hai.)

## 2. Tab naming (DECIDED 2026-12-01 — implementation PENDING, permission chahiye)
- Analyzer sub-tab ka naam: **"Niche Research"** (user: "Niche research hi sahi hai").
- Bara button (1 · Hunting & Research) aur baqi sub-tabs (Trending Niches, Score Card...) — jaisa hai waisa, jab tak user aur na kahe.

## 3. AI model policy (DONE v2.29 — already shipped)
- Default koi fixed model nahi — har jagah **Auto** (server official live list se khud uthata hai).
- Har provider me **Manual Model ID** input (manual ID hamesha pehle try hota hai).
- Hunting me model select nahi — pure-Auto.
- Purani saved dead settings Auto par reset hoti hain.
- Model marne par software update ki zaroorat nahi.

## 4. Deploy links (yaad rakhne wale)
- RUN: https://github.com/kalapappu/ServerAndroid/actions/workflows/up.yml
- GREEN: https://github.com/kalapappu/ServerAndroid/actions
- Render disk har deploy par saaf hoti hai — keys Render dashboard Environment me ek dafa dalni hain (persistent).

## 6. Model dropdown UX (DISCUSSED 2026-12-01 — implementation PENDING, permission chahiye)
- Masla (user screenshot 19:11, Tab 2): dropdown me SIRF model ID likha hai — pata nahi chalta konsa model kis provider ka hai aur kis kaam ka hai.
- Faisla: har option ke sath **provider tag + ek lafz kaam** likha hoga. Misal: "llama-3.3-70b-versatile — Groq · tez", "gemini-3.8-flash — Gemini · Live Search".
- **Manual option dropdown me pehle se HAI** (sab se neeche "Manual Model ID (khud likhein)..." — screenshot me nazar araha hai). Usay chunne par neeche likhne ki jagah khulti hai. User ko nahi mili → input ko zyada saaf karna hai (permission par).

## 5. BUTTON-WISE MAP — kya chahiye, kahan se, kaise (LOCKED 2026-12-01, code se verify)

> Rule: jis button ko jo chahiye wo ready na ho to app error nahi, seedha batata hai (jaise "Connect Etsy Shop").
> AI text wale HAR button me auto-fallback hai: pehla chuna provider → phir JO BHI keys save hain sab (Gemini → Groq → OpenRouter → GitHub → Mistral → NVIDIA → Cloudflare).

### Setup (ek dafa)
- License verify (internet chahiye).
- Kam se kam **1 AI key** (Gemini free). Fallback ke liye baqi free keys bhi save karo.
- **Etsy keystring** (optional, free, bina shop ke banti hai): niche/shop/listing me ASAL numbers.
- **Etsy OAuth login** (optional, sirf shop walon ke liye): apni shop ka live data — Shop Report, Publish/Queue.

### Tab 1 · Hunting & Research
- **Niche Research** (analyzer): apna lafz + Run. Chahiye: 1 AI key. Keystring ho to asal data, nahi to AI andaza (label batata hai).
- **Trending Niches**: (plan section 1 — live top-10 + manual, PENDING).
- **Score Card / Tag Insights / Audit / Seasonal / Calendar**: pehle Niche Research ka result chahiye. Alag key nahi.
- **Library + CSV**: local, koi key nahi.
- **Watchlist check**: AI key (peeche research chalta hai).
- **Listing Analyser**: Etsy link/ID + 1 AI key (keystring ho to asal listing data).
- **Review Insights / Product Seeker**: 1 AI key.

### Tab 2 · Keyword & SEO
- Provider (Auto) + Model (Auto/Manual) + Generate. Chahiye: us provider ki key (Auto = jo bhi save ho, khud uthata hai).

### Tab 3 · Design & Mockups
- Templates: built-in, koi key nahi.
- **Puter**: browser me Puter.com sign-in (free), koi key nahi.
- **Cloudflare FLUX**: CLOUDFLARE keys. **Pollinations**: bina key free.
- **Brand Builder / Logo&Banner / Make Products**: 1 AI key.

### Tab 4 · Draft, Optimize & Publish (Packs)
- Draft/Save/Optimize: local + AI key (optimize ke liye).
- **Publish / Queue: Etsy OAuth connected shop LAZMI** (apni shop ke baghair publish nahi hota).

### Tab 5 · Bot & Webhooks
- **Telegram**: BotFather token (free). **WhatsApp**: QR scan + pairing-code DONO on (user faisla 2026-12-01: "qr bhi ho code wala bhi ho"; code sirf 20 second chalta hai).

### Tab 6 · Shop Report
- **Etsy OAuth connected shop LAZMI.** Bina OAuth: "Connect Etsy Shop" message. Revenue/fees sirf asal shop data.

### Tab 7 · AI Chat
- 1 AI key (Auto).

### Manual coverage (user manual 14 pages me)
- HAI: install, 7 AI providers setup, keystring guide, Telegram, hunting, mockups, commands/WhatsApp, Phase 1-4 buttons, legal.
- **BAQI (manual me jorna — permission par)**: (a) yehi button-wise "kya chahiye" table, (b) Etsy OAuth connect steps, (c) Render Environment me keys (hosting).

### User ke 2 sawal — jawab lock
- Shop Analyzer OAuth ke baghair chalta hai (keystring ho to asal data, nahi to AI andaza). **Shop REPORT + Publish** OAuth ke baghair NAHI hote — wahan apni shop ka data hai.
- Trending default list kyun hai: purani design thi; section 1 ke mutabiq live top-10 ayega (permission par).
