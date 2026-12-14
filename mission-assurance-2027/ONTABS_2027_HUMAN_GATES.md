# OnTabs 2027 — Human Gates Register

| Gate ID | Action Required | Why Required | Current Blocker | Safe Next Step |
|---|---|---|---|---|
| `HG-01` | Commercial license / compliance review for `@coderline/alphatab` (`MPL-2.0`) & neural weights (`HDEMUCS_HIGH_MUSDB_PLUS` trained on MUSDB18-HQ `CC BY-NC-SA 4.0`) | `CC BY-NC-SA 4.0` restricts commercial SaaS distribution of `HDEMUCS_HIGH_MUSDB_PLUS` weights | Legal/commercial procurement authority | Keep weights for local/non-commercial evaluation; acquire commercially cleared stem weights before paid launch |
| `HG-02` | Payment gateway (Stripe/Pix) credentials & activation | Paid plans (`pro`/`premium`) return HTTP `402 PAYMENT_GATEWAY_NOT_CONFIGURED` | External financial/merchant credentials | Keep honest HTTP 402 + clear UI disclosure |
| `HG-03` | Git commit, push, merge, deployment | Sovereign human gate | Explicit CTO authorization | Preserve all uncommitted work cleanly |
