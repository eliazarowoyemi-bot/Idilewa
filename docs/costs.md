# Idilewa — production cost sheet

Last verified: 2026-12-29. Currency: USD, excluding tax. These are public list prices. Confirm the actual plan and usage in each vendor dashboard before committing.

This is the single source of truth for what the platform costs to run. It covers the fixed subscriptions, the usage-based services, the optional items, and the risks that change the budget.

## 1. Fixed subscriptions (commercial launch)

| Service | Plan | Monthly billing | Annual billing (per month / per year) | Why it is needed |
| --- | --- | --- | --- | --- |
| Vercel | Pro (1 seat) | $25.00 | $20.00 / $240.00 | Hosts the site and 12 serverless functions. Hobby is non-commercial and caps at 12 functions. |
| Supabase | Pro | $25.00 | $25.00 / $300.00 | Postgres, Auth, Realtime and Storage. Free pauses after 1 week idle. |
| Brevo | Starter | $9.00 | $8.08 / $97.00 | All transactional email. 5,000 emails per month. |
| Zoom | Pro (1 seat) | ~$16.99 | $14.16 / ~$170.00 | Meeting creation, backup link, start/end emails. Basic is capped at 40 minutes. |
| Metered | Growth (150 GB) | $99.00 | $99.00 / $1,188.00 | TURN relay for the in-app WebRTC lesson. Overage $0.40/GB. |
| Plotweaver | Starter (1,000 min) | $49.00 | $44.08 / $529.00 | Speech, transcription and translation. Extra minutes $0.055. |
| Domain | idilewa.com | ~$1.25 | ~$1.25 / ~$15.00 | Registration and DNS. Enable auto-renew. |
| **Total** | | **$225.24** | **$211.57 / $2,538.92** | Before usage, Stripe fees and tax. |

Lean launch: ride the existing 50 Metered credits and the Gemini free tier. That removes the $99 Metered line and puts the floor at about **$113–155 per month**.

## 2. Scenario totals

| Scenario | Active learners | Lessons / month | Total monthly | Total yearly | Key assumptions |
| --- | --- | --- | --- | --- | --- |
| Lean launch | 0–50 | ~300 | $120–155 | $1,440–1,860 | 50 Metered credits, Gemini free tier, annual billing |
| Launch | 0–50 | ~300 | $220–265 | $2,640–3,180 | Metered Growth paid, Plotweaver Starter |
| Growth | 200–500 | ~3,000 | $350–685 | $4,200–8,220 | Plotweaver Growth, Metered Growth/Business, Supabase overage |
| Scale | 1,000+ | ~15,000 | $1,000–2,400 | $12,000–28,800 | Plotweaver Business, Metered Business, possible Supabase Team |

## 3. Variable cost per 30-minute lesson

| Item | Low | High | Note |
| --- | --- | --- | --- |
| Plotweaver (TTS, clips, translation) | $0.10 | $0.30 | Billed by audio minute |
| Metered relay (only when direct fails) | $0.00 | $0.35 | 0.2–0.9 GB at $0.40/GB |
| Supabase storage + egress | $0.005 | $0.02 | ~225 MB recording, 30-day retention |
| Gemini chat | $0.01 | $0.05 | A few messages per lesson |
| **Total** | **$0.15** | **$0.70** | Compare with the plan price before setting prices |

## 4. Optional and one-time

- **Judge0 self-host VPS:** $6–12/month, only if the coding/STEM centre launches.
- **Plotweaver pilot:** $750 (Lite) or $2,500 (Pro), credited to an annual plan. Not required.
- **Hugging Face PRO:** about $9/month if the optional fallback is enabled.
- **Groq:** free tier or paid per token. Optional.
- **Stripe:** 1.5% + 20p per UK card payment (2.9% + 30c US). No monthly fee.
- **TLS certificate:** free on Vercel.

## 5. Free or removable

- **Convex:** `VITE_CONVEX_URL` is configured but no queries were found. Remove it or stay on the free tier.
- **Netlify / Cloudflare Workers:** build integrations only, not serving the domain.
- **GitHub:** free for a public repo; 2,000 Actions minutes per month if private.
- **Web Push (VAPID), Google Fonts, Canva Connect:** free.

## 6. Must-do before launch (cost risks)

1. **Protect the Metered credits.** `VITE_TURN_USERNAME` and `VITE_TURN_CREDENTIAL` are static and public in the browser bundle. Anyone can drain them. Move to ephemeral TURN REST credentials.
2. **Add recording cleanup.** The code stores a 30-day "kept until" label but has no scheduled delete. One 30-minute recording is about 225 MB. Storage and egress will grow every month.
3. **Set the Plotweaver monthly cap.** Plotweaver is the largest variable cost. It emails at 75% and 100% and pauses new audio at the cap.
4. **Do not run production on Vercel Hobby or Supabase Free.** Hobby is non-commercial and caps at 12 functions. Supabase Free pauses after one week idle and gives only 1 GB storage.
5. **Keep Zoom on Pro.** Basic's 40-minute cap cannot host 45/60/90-minute lessons, and Server-to-Server OAuth needs a paid seat.
6. **Remember `VITE_*` is build-time.** Rotating a TURN, Stripe or Supabase key needs a redeploy.

## 7. Client checklist

**Accounts and cards:** Vercel Pro, Supabase Pro, Brevo Starter, Zoom Pro, Metered Growth, Plotweaver Starter, Google AI Studio billing, Stripe live keys, domain auto-renew.

**Budget to approve:** about **$220 per month (~$2,600 per year)** fixed at launch, plus **$100–400 per month** variable reserve as learners grow.

**Decisions to make:** launch the coding centre (Judge0) or not; keep Zoom in the path or fund the change to remove it; add recording cleanup before launch; move to ephemeral TURN credentials before launch.

---

Companion files: `docs/idilewa-costs.csv` (line items), `docs/idilewa-cost-scenarios.csv` (scenario totals), `docs/costs.pdf` (this sheet, one page).
