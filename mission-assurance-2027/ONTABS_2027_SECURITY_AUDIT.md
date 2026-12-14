# OnTabs 2027 — Cybersecurity Audit & Threat Model (`STRIDE`)

## 1. Threat Model & Remediations Applied (`VERIFIED`)
1. **Privilege Escalation (`Elevation of Privilege`):** `POST /api/auth/register` previously promoted any `@ontabs.com`/`@ontabs.test` signup to `role='owner'`. **Remediated:** wildcard domain promotion removed; only explicit `ONTABS_ADMIN_EMAILS` retain initial admin bootstrap, and all other signups receive `role='user'`.
2. **Broken Access Control / IDOR (`Information Disclosure` / `Tampering`):** `/api/practice` and `/api/setlists` previously shared a literal `'visitor'` bucket, and `GET /api/setlists/:id` had no ownership check. **Remediated:** per-actor `actorOwnerId = user?.id || visitorId`, and `GET /api/setlists/:id` enforces owner/system/admin check (`403` otherwise).
3. **Timing Side-Channel (`Spoofing`):** `ONTABS_ADMIN_SECRET` comparisons in `extractAuthUser` and `/api/admin/bootstrap` now use `crypto.timingSafeEqual`.
4. **Missing Security Headers & Permissive CORS:** Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Content-Security-Policy` headers; replaced wildcard `*` with `ONTABS_ALLOWED_ORIGIN || 'http://localhost:5173'`. Added rate limiting on `/api/admin/bootstrap` and strict `416` Range validation on `/api/media/audio/:id`.
5. **Worker & Audio Bounds (`DoS` / `Path Traversal`):** `LocalNeuralStemSeparationProvider` & `scripts/neuralStemWorker.py` validate file existence, `100 MB` max size, `8000..192000 Hz` sample rate, `1..8` channels, `<= 600s` duration, `os.path.realpath`, and `AbortSignal` cancellation.

## 2. Residual Risks & External Gates
- Client-supplied `X-Visitor-Id` remains an unauthenticated convenience identifier for anonymous trial tracking (`LOW` risk; authenticated users use 32-byte random session tokens).
- Payment gateway remains inactive (`HTTP 402 PAYMENT_GATEWAY_NOT_CONFIGURED`, `HG-02`).
