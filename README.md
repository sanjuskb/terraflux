<div align="center">

# TerraFlux

### Autonomous Parametric Climate Insurance & Instant Settlement Engine

**TECHSURGE 2K26 — Kalachakra (Problem Statement `PS-F03`)**  
**1st Place — Fintech Track** | **3rd Place — Overall Championship**

[![Frontend](https://img.shields.io/badge/Frontend-Next.js%2016.3.5%20%7C%20React%2019-0f172a?style=flat-square&logo=nextdotjs&logoColor=white)](https://terrafluxapp.xyz)
[![Backend](https://img.shields.io/badge/Backend-FastAPI%20%7C%20Python%203.11%2B-0f172a?style=flat-square&logo=fastapi&logoColor=10b981)](https://api.terrafluxapp.xyz/health)
[![Database](https://img.shields.io/badge/Database-PostgreSQL%2016%20%7C%20Supabase-0f172a?style=flat-square&logo=postgresql&logoColor=38bdf8)](#database-architecture--migrations)
[![Auth](https://img.shields.io/badge/Auth-Supabase%20JWT%20(ES256%20%2F%20HS256)-0f172a?style=flat-square&logo=supabase&logoColor=34d399)](#security--authorization-model)
[![Payments](https://img.shields.io/badge/Payments-Razorpay%20TEST%20Sandbox-0f172a?style=flat-square)](#policy-lifecycle--razorpay-sandbox)

[Overview](#overview) •
[Architecture](#system-architecture) •
[Tech Stack](#technology-stack) •
[Pipeline & Math](#end-to-end-pipeline--consensus-logic) •
[Database](#database-architecture--migrations) •
[API Reference](#complete-api-reference) •
[Frontend](#frontend-application) •
[Setup & Deployment](#local-development-setup) •
[Verification & Roadmap](#verification-limitations--roadmap)

</div>

---

> **Prototype & Basis Risk Notice**  
> TerraFlux is a hackathon and research prototype engineered for **zero-touch parametric verification and simulated settlement**. All payouts execute as integer **paise** credits to a synthetic internal wallet ledger (`1,000,000` paise = `₹10,000`), premium checkout runs strictly in **Razorpay TEST/Sandbox** mode, and voice calls default to `MockVoiceProvider` unless Twilio credentials are enabled.  
> *"This prototype settles against a predefined weather index; the index does not guarantee that the payout equals the policyholder's actual loss."* (`frontend/src/app/wallet/page.tsx`)

---

## Overview

Traditional agricultural and catastrophe indemnity insurance suffers from three structural bottlenecks: **14–90 day adjuster delays**, **high administrative investigation overhead**, and **trust asymmetry / dispute friction**.

**TerraFlux** eliminates manual claim filing and subjective loss inspection by replacing indemnity claims with a **12-stage, deterministic parametric verification and settlement engine**:

1. **Multi-Oracle Meteorological Ingestion:** Collects precipitation observations from three independent weather sources — **Open-Meteo**, **AccuWeather**, and **IMD** — alongside deterministic cockpit simulation injection.
2. **Telemetry Sanity & Deduplication:** Rejects `NaN`, `Inf`, negative rainfall, duplicate source submissions, and stale readings older than 2 hours (`stale_threshold_seconds = 7200`).
3. **2-of-3 Median Consensus with Outlier Rejection:** Computes the all-source median, admits observations within `±5.0 mm` (inclusive), and requires at least **2 agreeing sources** (`QUORUM = 2`) before reaching consensus.
4. **Deterministic Trigger Adjudication:** Evaluates whether trusted consensus rainfall crosses the policy threshold (`>= 100.0 mm` within a 60-minute window) on an `ACTIVE` policy within its validity period.
5. **Two-Layer Idempotent Settlement:** Credits **`₹10,000`** (`1,000,000` integer paise — never floating point) to the policyholder's synthetic wallet using both a fast-path `SELECT` check and a `SAVEPOINT`-protected database `UniqueConstraint` (`uq_payouts_idempotency_key`).
6. **Same-Transaction Alerting, 3-Hour SLA Escalation & Multilingual AI Voice Advisory:** Emits an `UNREAD` notification inside the exact same transaction as the wallet credit. If unacknowledged past its SLA deadline, a background `SKIP LOCKED` poller escalates it to a non-authoritative AI explainer & outbound voice job supporting **English, Hindi, and Telugu**.
7. **Immutable Append-Only Audit Trail:** Logs every consensus check, trigger evaluation, payout, duplicate replay, and Twilio webhook event to `audit_events`.

### Key Production & Repository Identifiers

| Item | Value |
|---|---|
| **GitHub Repository** | [`https://github.com/sanjuskb/terraflux`](https://github.com/sanjuskb/terraflux) |
| **Frontend Domain** | `https://terrafluxapp.xyz` (Vercel) |
| **Backend API Gateway** | `https://api.terrafluxapp.xyz` (Railway Docker Container) |
| **Database Engine** | PostgreSQL 16.15 on Supabase (`ap-northeast-1` Supavisor pooler `:6543`) |
| **Alembic Migration Head** | `15db173ea738` (10 sequential migrations, 17 SQLAlchemy ORM tables) |
| **Development History** | Phases 0–10 + post-hackathon JWKS/frontend hardening |

---

## Core Design Invariants

| Dimension | Specification | Implementation |
|---|---|---|
| **Weather Oracles** | 3 independent sources (Open-Meteo, AccuWeather, IMD) | `backend/providers/openmeteo.py`, `accuweather.py`, `imd.py` |
| **Consensus Quorum** | Minimum 2 of 3 accepted sources | `backend/services/consensus.py` (`QUORUM = 2`) |
| **Consensus Algorithm** | Median of accepted inliers | `backend/services/consensus.py` (`evaluate_consensus`) |
| **Outlier Tolerance** | `±5.0 mm` inclusive from all-source median | `backend/services/consensus.py` (`TOLERANCE_MM = 5.0`) |
| **Trigger Condition** | Precipitation `>= 100.0 mm` within `60` minutes | `backend/services/trigger.py` (`RAINFALL_THRESHOLD_MM = 100.0`) |
| **Currency Math** | Strictly `BigInteger` paise (`1,000,000` paise = `₹10,000`) | `backend/models/policy.py`, `payout.py`, `wallet.py` |
| **Settlement Idempotency** | Fast-path `SELECT` + `SAVEPOINT` DB `UniqueConstraint` | `backend/services/settlement.py` (`idempotency_key`) |
| **AI Authority Boundary** | Read-only advisory & multilingual explanation; **zero** financial authority | `backend/ai/`, `backend/services/trigger.py` |
| **Auth & Tenant Isolation** | `PyJWKClient` (`ES256` JWKS) + `HS256`; ownership derived solely from JWT `sub` | `backend/services/auth.py`, `frontend/src/middleware.ts` |
| **Premium Checkout** | Server-computed paise amount + Razorpay `HMAC-SHA256` verification | `backend/services/razorpay.py`, `backend/routers/payments.py` |

---

## System Architecture

### Rendered Architecture & Cloud Topology

![TerraFlux End-to-End System Architecture & Cloud Topology](docs/diagrams/01-system-architecture.png)

<details>
<summary>Interactive Mermaid Source — System Architecture & Topology</summary>

```mermaid
flowchart TD
    subgraph Oracles["Meteorological Oracles"]
        OM["Open-Meteo API"]
        AW["AccuWeather API"]
        IMD["IMD / Regional Oracle"]
    end

    subgraph Vercel["Client Tier (Vercel Edge — terrafluxapp.xyz)"]
        UI["Next.js 16.3.5 + React 19.2.8 UI"]
        MW["Edge Route Middleware (@supabase/ssr)"]
        UI --> MW
    end

    subgraph Railway["Application Tier (Railway Docker — api.terrafluxapp.xyz)"]
        FASTAPI["FastAPI Modular Monolith (uvicorn + alembic)"]
        AUTH["PyJWKClient ES256 / HS256 Auth Guard"]
        ROUTERS["13 API & Webhook Routers"]
        CORE["Consensus • Trigger • Settlement • Wallet • Audit"]
        POLLER["Background Weather & SLA Escalation Poller"]
        AI["Advisory-Only AI & Multilingual Voice Layer"]
        FASTAPI --> AUTH --> ROUTERS --> CORE
        FASTAPI --> POLLER --> AI
    end

    subgraph Supabase["Data & Auth Tier (Supabase Cloud)"]
        GOTRUE["Supabase GoTrue Auth (JWKS)"]
        POOLER["Supavisor Transaction Pooler (:6543)"]
        PG[("PostgreSQL 16.15 (17 ORM Tables)")]
        POOLER --> PG
    end

    subgraph Gateways["External Gateways"]
        RZP["Razorpay Sandbox (HMAC-SHA256)"]
        TWILIO["Twilio Voice / MockVoiceProvider"]
    end

    Oracles -->|HTTPS Telemetry| POLLER
    Oracles -->|HTTPS Telemetry| CORE
    UI -->|HTTPS REST + Bearer JWT| FASTAPI
    UI -.->|SSR Session Auth| GOTRUE
    UI -->|Checkout Modal| RZP
    FASTAPI -->|asyncpg statement_cache_size=0| POOLER
    ROUTERS -.->|Order & Verify HMAC| RZP
    AI -.->|Outbound Call| TWILIO
    TWILIO -.->|X-Twilio-Signature Callback| ROUTERS
```

</details>

### Component Boundaries

* **Frontend (`frontend/`):** Next.js App Router web application written in TypeScript + Tailwind CSS v4. Uses `@supabase/ssr` browser/server clients and `src/middleware.ts` to guard `/dashboard`, `/policies`, `/wallet`, and `/settings`. Injects the active Supabase JWT `access_token` on every request via `src/lib/api.ts`.
* **Backend Core (`backend/`):** Modular FastAPI monolith running under Uvicorn via `start.sh` (which runs `alembic upgrade head` prior to binding `${PORT:-8000}`). Separates thin HTTP routers (`routers/`) from domain services (`services/`) and SQLAlchemy 2.0 async ORM models (`models/`).
* **AI & Voice Layer (`backend/ai/` and `ai/`):** Isolated advisory subsystem (`anomaly.py`, `explainer.py`, `localizer.py`, `voice.py`, `adapter.py`, `router.py`). It explains settlements in English, Hindi, and Telugu and dispatches escalation calls, but **cannot** approve payouts, reject payouts, alter thresholds, or touch wallet balances.

---

## End-to-End Pipeline & Consensus Logic

### Rendered 12-Stage Lifecycle & Sequence Diagram

![TerraFlux End-to-End Parametric Lifecycle & Settlement Pipeline](docs/diagrams/02-parametric-pipeline-sequence.png)

<details>
<summary>Interactive Mermaid Source — End-to-End Sequence Diagram</summary>

```mermaid
sequenceDiagram
    autonumber
    actor User as Policyholder
    participant Web as Next.js Frontend
    participant Auth as Supabase Auth
    participant API as FastAPI Backend
    participant DB as PostgreSQL 16
    participant RZP as Razorpay Sandbox
    participant Oracles as 3x Weather Oracles
    participant Voice as Twilio / Mock Voice

    User->>Web: Sign up / Sign in
    Web->>Auth: Authenticate credentials
    Auth-->>Web: JWT (ES256 / HS256)
    User->>Web: Create policy (rainfall >= 100 mm / 60 min)
    Web->>API: POST /policies (Bearer JWT)
    API->>DB: Insert TriggerRule + Policy (PAYMENT_PENDING)
    Web->>API: POST /policies/{id}/payments/order
    API->>RZP: Create order (server-side premium_amount_paise)
    Web->>RZP: Complete Razorpay TEST checkout
    Web->>API: POST /policies/{id}/payments/verify
    API->>API: Verify HMAC-SHA256 signature
    API->>DB: Update PremiumPayment=SUCCESS & Policy=ACTIVE

    Oracles->>API: Poll /weather/poll or POST /simulations
    API->>API: Filter NaN, Inf, negative, duplicate, stale (>2h)
    API->>API: 2-of-3 Median Consensus (±5.0 mm tolerance)
    API->>DB: Persist ConsensusResult + AuditEvent
    API->>API: Deterministic Trigger (>= 100.0 mm & active window)
    API->>DB: Persist TriggerEvaluation (TRIGGERED)
    API->>DB: Layer 1 SELECT + Layer 2 SAVEPOINT Payout INSERT
    API->>DB: Credit Wallet (+1,000,000 paise) + Notification (UNREAD) + AuditEvent

    loop Background SLA Worker (services/polling.py)
        API->>DB: SELECT overdue UNREAD notifications FOR UPDATE SKIP LOCKED
        API->>DB: Mark ESCALATED + create AIAssistanceHandoff (PENDING)
        API->>DB: Commit transaction -> create VoiceCallJob
        API->>Voice: Outbound call (EN / HI / TE) if phone_verified=True
        Voice-->>API: POST /v1/voice/webhook/status (X-Twilio-Signature)
        API->>DB: Append CallLog & update monotonic STATE_RANKS
    end
```

</details>

### Rendered Consensus Matrix & Lifecycle State Machines

![TerraFlux Consensus Matrix & Core Lifecycle State Machines](docs/diagrams/04-consensus-and-state-machines.png)

#### Pure Median Consensus Math (`backend/services/consensus.py`)

Given observations $O = \{(s_i, v_i, t_i)\}$ for a micro-region:

1. **Filter & Deduplicate:** Keep the first observation per `source_id`; discard non-finite values (`not math.isfinite(v)`), negative rainfall (`v < 0`), missing timestamps, future timestamps, or readings older than `7200` seconds.
2. **All-Source Median:** Compute $M = \operatorname{median}(v_1, \dots, v_k)$.
3. **Tolerance Classification:** Accept source $i$ iff $|v_i - M| \le 5.0\text{ mm}$ (inclusive); otherwise classify as an outlier.
4. **Quorum Check:**
   * If $|\text{accepted}| < 2$: status is `NO_CONSENSUS` (`consensus_value_mm = None`); trigger & payout do not fire.
   * If $|\text{accepted}| \ge 2$: status is `REACHED` and $\text{consensus\_value\_mm} = \operatorname{median}(v_i \mid i \in \text{accepted})$.

#### Verified Demo Scenarios (`POST /simulations`)

| Scenario Key | Input Readings (mm) | All-Source Median | Accepted Inliers (`±5.0 mm`) | Final Consensus | Outcome |
|---|---|---|---|---|---|
| `NORMAL` | `[110, 108, 111]` | `110.0 mm` | All 3 (`110, 108, 111`) | `110.0 mm` | `TRIGGERED` → `+₹10,000` (`1,000,000` paise) |
| `CORRUPTED_SOURCE` | `[110, 108, 7]` | `108.0 mm` | 2 of 3 (`110, 108`; `7` rejected) | `109.0 mm` | `TRIGGERED` → `+₹10,000` (`1,000,000` paise) |
| `NO_CONSENSUS` | `[120, 50, 5]` | `50.0 mm` | 1 of 3 (`50`; `< quorum 2`) | `None` | `NO_CONSENSUS` → Payout blocked |
| `DUPLICATE_REPLAY` | Replay trigger ID | — | — | — | `ALREADY_SETTLED` → `₹0` additional credit |

---

## Technology Stack

Verified directly against [`frontend/package.json`](frontend/package.json), [`backend/pyproject.toml`](backend/pyproject.toml), [`backend/requirements.txt`](backend/requirements.txt), [`backend/Dockerfile`](backend/Dockerfile), and [`backend/railway.json`](backend/railway.json):

| Layer | Technologies & Exact Versions |
|---|---|
| **Frontend Framework** | Next.js `16.3.5` (App Router + Turbopack), React `19.2.8`, TypeScript `^5` |
| **Styling & Icons** | Tailwind CSS `^4` (`@tailwindcss/postcss`), Lucide React `^1.47.0` |
| **Frontend Auth & Session** | `@supabase/ssr` `^0.12.7`, `@supabase/supabase-js` `^2.117.1`, Edge `middleware.ts` |
| **Backend API & Server** | Python `3.11+` (`python:3.11-slim` Docker), FastAPI `>=0.111.0`, Uvicorn `[standard]` `>=0.29.0`, Pydantic `>=2.7.0`, `pydantic-settings` `>=2.3.0` |
| **Database & ORM** | PostgreSQL `16.15` (Supabase Cloud + Supavisor `:6543`), SQLAlchemy `[asyncio]` `>=2.0.30`, `asyncpg` `>=0.29.0`, Alembic `>=1.13.0` |
| **Security & Cryptography** | `PyJWT` `>=2.14.0` (`PyJWKClient` for `ES256` JWKS + `HS256`), HMAC-SHA256 (`razorpay`), `twilio.request_validator.RequestValidator` |
| **Integrations & AI/Voice** | `razorpay` `>=2.0.0` (Test Mode), `twilio` `>=9.11.1` (`Polly.Aditi` neural voice + `MockVoiceProvider`), `httpx` `>=0.27.0`, `numpy` `>=2.4.6`, `python-ulid` `>=2.7.0` |
| **Testing & Tooling** | `pytest` `>=9.1.1`, `pytest-asyncio`, `aiosqlite` (in-memory SQLite tests), `@playwright/test` `^1.63.0`, ESLint `^9`, `uv` |
| **Cloud Infrastructure** | Vercel (Frontend Edge), Railway (`Dockerfile` + `start.sh`), Supabase (PostgreSQL + GoTrue Auth) |

---

## Database Architecture & Migrations

### Rendered Database ERD & Multi-Tenant Ownership

![TerraFlux PostgreSQL 16 Relational Schema & Multi-Tenant Ownership ERD](docs/diagrams/03-database-erd.png)

<details>
<summary>Interactive Mermaid Source — Database ERD</summary>

```mermaid
erDiagram
    POLICYHOLDERS ||--o{ POLICIES : owns
    POLICYHOLDERS ||--|| WALLETS : possesses
    POLICYHOLDERS ||--o{ NOTIFICATIONS : receives
    POLICYHOLDERS ||--o{ VOICE_CALL_JOBS : targets

    MICRO_REGIONS ||--o{ POLICIES : covers
    MICRO_REGIONS ||--o{ TELEMETRY_EVENTS : locates
    MICRO_REGIONS ||--o{ CONSENSUS_RESULTS : evaluates
    WEATHER_SOURCES ||--o{ TELEMETRY_EVENTS : supplies

    POLICIES ||--|| TRIGGER_RULES : configures
    POLICIES ||--o{ PREMIUM_PAYMENTS : funds
    POLICIES ||--o{ TRIGGER_EVALUATIONS : assesses
    POLICIES ||--o{ PAYOUTS : yields
    POLICIES ||--o{ AUDIT_EVENTS : logs

    CONSENSUS_RESULTS ||--o| TRIGGER_EVALUATIONS : informs
    TRIGGER_EVALUATIONS ||--o| PAYOUTS : triggers
    WALLETS ||--o{ WALLET_TRANSACTIONS : records
    PAYOUTS ||--|| WALLET_TRANSACTIONS : settles_to
    PAYOUTS ||--o| NOTIFICATIONS : alerts

    NOTIFICATIONS ||--o| AI_ASSISTANCE_HANDOFFS : escalates_to
    AI_ASSISTANCE_HANDOFFS ||--|| VOICE_CALL_JOBS : dispatches
    VOICE_CALL_JOBS ||--o{ CALL_LOGS : records
```

</details>

### Complete 17-Table ORM Inventory (`backend/models/__init__.py`)

| Domain | Tables | Key Constraints & Invariants |
|---|---|---|
| **Identity & Wallets** | `policyholders`, `wallets`, `wallet_transactions` | `uq_policyholders_auth_user` (1:1 Supabase UUID), `uq_wallets_policyholder_id` (1:1 user wallet), `uq_wallet_tx_payout_id` |
| **Policies & Payments** | `policies`, `trigger_rules`, `premium_payments` | Circular `Policy` ↔ `TriggerRule` FKs solved via deferred update; `uq_premium_payments_provider_order_id`, `provider_payment_id` |
| **Oracles & Telemetry** | `micro_regions`, `weather_sources`, `telemetry_events`, `consensus_results` | Deduplicated `event_id` on `telemetry_events`; JSONB `accepted_source_ids` & `outlier_source_ids` on `consensus_results` |
| **Trigger & Settlement** | `trigger_evaluations`, `payouts` | `uq_payouts_idempotency_key` (`{policy_id}::{trigger_evaluation_id}`), `uq_payouts_trigger_evaluation_id`; integer `BigInteger` paise |
| **Notifications & Escalation** | `notifications`, `ai_assistance_handoffs`, `voice_call_jobs`, `call_logs` | `uq_notifications_payout_id`, `uq_ai_handoffs_notification_id`, `uq_voice_call_jobs_handoff_id`; 14 `VoiceCallStatus` states |
| **Compliance Audit** | `audit_events` | Append-only event stream linked via `correlation_id` and `policy_id` |

### Alembic Migration Chronology (`backend/migrations/versions/`)

| Revision | Migration File | Purpose |
|---|---|---|
| `0001` | `0001_initial_schema.py` | Base tables (`micro_regions`, `weather_sources`, `policies`, `trigger_rules`, `telemetry_events`, `consensus_results`, `trigger_evaluations`, `payouts`, `wallets`, `wallet_transactions`, `audit_events`) |
| `0002` | `0002_add_policyholder_identity.py` | `policyholders` table (`auth_user_id`, `phone_number`, `phone_verified`) |
| `0003` | `0003_add_phase3b_premium_coverage.py` | `PAYMENT_PENDING`, `premium_amount_paise`, `coverage_amount_paise` |
| `0004` | `0004_add_phase3c_premium_payments.py` | `premium_payments` table for Razorpay TEST orders |
| `0005` | `0005_reconcile_production_schema.py` | Foreign key & enum reconciliation for Supabase production |
| `198f035a1a5a` | `20260927_1713_198f035a1a5a_wallet_ownership.py` | Migrated wallet ownership from `policy_id` to `policyholder_id` |
| `phase4` | `phase4_add_notifications.py` | `notifications` table (`UNREAD`, `ACKNOWLEDGED`, `ESCALATED`, `escalation_due_at`) |
| `5525a7a05172` | `20260928_1241_5525a7a05172_phase5_escalation.py` | `ai_assistance_handoffs` table for 3-hour SLA escalation |
| `40d6ad434813` | `20260929_0430_40d6ad434813_phase6_voice_call_job.py` | `voice_call_jobs` durable state machine & retry tracking |
| `15db173ea738` | `20260929_0506_15db173ea738_phase7_call_logs.py` | `call_logs` webhook audit table **(Current Alembic Head)** |

---

## Complete API Reference

Every route below is verified directly against `backend/routers/*.py` and `backend/ai/router.py` (Swagger UI served at `/docs`, ReDoc at `/redoc`):

| Method | Path | Auth | Handler / Description |
|---|---|---|---|
| `GET` | `/health` | Public | `health.py` — Service & DB readiness probe (`{"status": "ok"}`) |
| `GET` | `/metrics` | Public | `metrics.py` — Research instrumentation: total policies, payouts, paise disbursed, avg latency vs 14-day baseline (`acceleration_factor`) |
| `GET` | `/me` | Bearer JWT | `me.py` — Auto-provisions/returns current `Policyholder`, `wallet_id`, and owned `policies` |
| `POST` | `/policies` | Bearer JWT | `policies.py` — Creates `TriggerRule` + `Policy` initialized strictly to `PAYMENT_PENDING` (`201`) |
| `GET` | `/policies/{policy_id}` | Bearer JWT | `policies.py` — Retrieves policy details with BOLA ownership check (`403` on mismatch) |
| `POST` | `/policies/{policy_id}/payments/order` | Bearer JWT | `payments.py` — Creates Razorpay TEST order using server-side `premium_amount_paise` (`201`) |
| `POST` | `/policies/{policy_id}/payments/verify` | Bearer JWT | `payments.py` — Verifies Razorpay `HMAC-SHA256` signature & atomically activates policy (`ACTIVE`) |
| `GET` | `/policies/{policy_id}/payments/status` | Bearer JWT | `payments.py` — Returns latest payment verification status |
| `POST` | `/telemetry` | Public/Internal | `telemetry.py` — Ingests single rainfall observation (`201` new, `200` duplicate) |
| `POST` | `/simulations` | Bearer JWT | `simulations.py` — Runs full E2E pipeline (`NORMAL`, `CORRUPTED_SOURCE`, `NO_CONSENSUS`, `DUPLICATE_REPLAY`) |
| `GET` | `/weather/sources` | Public | `weather.py` — Checks live health & latency of Open-Meteo, AccuWeather, IMD providers |
| `POST` | `/weather/poll` | `token` (`INTERNAL_API_KEY`) | `weather.py` — Manually triggers live multi-oracle polling cycle |
| `GET` | `/wallets/me` | Bearer JWT | `wallets.py` — Returns authenticated user's synthetic wallet & transaction ledger |
| `GET` | `/payouts/{payout_id}` | Bearer JWT | `payouts.py` — Fetches payout details with BOLA policy-owner check |
| `GET` | `/notifications` | Bearer JWT | `notifications.py` — Lists settlement alerts for authenticated policyholder |
| `POST` | `/notifications/{notification_id}/acknowledge` | Bearer JWT | `notifications.py` — Idempotently marks notification `ACKNOWLEDGED` (canceling SLA escalation) |
| `GET` | `/policies/{policy_id}/audit` | Bearer JWT | `audit.py` — Fetches append-only `AuditEvent` records for an owned policy |
| `POST` | `/v1/ai/anomaly` | Bearer JWT | `ai/router.py` — Statistical telemetry anomaly scoring (advisory only) |
| `POST` | `/v1/ai/explain` | Bearer JWT | `ai/router.py` — Natural-language event explanation (`EN`, `HI`, `TE`) |
| `POST` | `/v1/ai/notify` | Bearer JWT | `ai/router.py` — Localized settlement message synthesis |
| `POST` | `/v1/ai/event` | Bearer JWT | `ai/router.py` — Unified frontend AI response (anomaly + EN/HI/TE explanations + notifications) |
| `POST` | `/v1/ai/voice/call` | Bearer JWT | `ai/router.py` — Initiates outbound voice call (requires `phone_verified=True` & matching phone) |
| `POST` | `/v1/voice/webhook/status` | `X-Twilio-Signature` | `voice.py` — Validates Twilio signature, enforces monotonic `STATE_RANKS`, persists `CallLog` |
| `POST` | `/v1/voice/webhook/gather` | `X-Twilio-Signature` | `voice.py` — Handles TwiML DTMF acknowledgement input (`1` to acknowledge payout alert) |

---

## Security & Authorization Model

1. **Dual-Algorithm JWT Verification (`backend/services/auth.py`):**
   * Inspects the unverified JWT header for `alg`.
   * **`HS256`:** Verifies against `SUPABASE_JWT_SECRET` with `verify_signature=True`, `verify_exp=True`, and `require=["sub", "exp"]`.
   * **`ES256`:** Resolves live elliptic-curve public keys via `jwt.PyJWKClient` from `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`.
   * Rejects any missing, expired, malformed, or unsupported-algorithm token with `401 Unauthorized`.
2. **BOLA / IDOR Enforcement:** All user-scoped endpoints derive identity exclusively via `get_current_policyholder` from the verified JWT `sub` claim—client-supplied IDs are verified against `policyholder.id` (`403 Forbidden` on cross-user access).
3. **Payment Integrity:** Order amounts come strictly from `Policy.premium_amount_paise` on the server; client checkout callbacks cannot activate a policy until `razorpay_signature` passes `HMAC-SHA256` verification.
4. **Webhook Integrity:** `POST /v1/voice/webhook/status` and `/gather` validate `X-Twilio-Signature` with `RequestValidator(TWILIO_AUTH_TOKEN)`, reject invalid signatures with `403`, and record both accepted and rejected callbacks in `audit_events`.

---

## Frontend Application

The Next.js `16.3.5` frontend (`frontend/src/app/`) provides **12 App Router routes** with dark/light mode support and Supabase cookie sessions:

| Route | Purpose |
|---|---|
| `/` | Entry landing & session redirect |
| `/login`, `/register`, `/auth/callback` | Supabase email/password authentication & PKCE callback handling |
| `/dashboard` | Live pipeline status stepper, trusted rainfall KPI, payout summary, notifications, recent audit events, and system health |
| `/policies` | Policy details card, coverage period, trigger threshold, and Razorpay TEST Checkout modal (`Pay Premium`) |
| `/weather` | Live Weather Telemetry cockpit with 4 deterministic scenarios (`Normal Event`, `Corrupted Source`, `No Consensus`, `Duplicate Settlement`) |
| `/providers` | Real-time weather oracle health/latency monitor (`Open-Meteo`, `AccuWeather`, `IMD`) & manual poll trigger |
| `/wallet` | Synthetic INR balance (converted from integer paise), transaction ledger, and mandatory Basis Risk Notice |
| `/events`, `/events/[eventId]` | Immutable audit evidence table & correlation-ID drill-down view |
| `/settings` | Policyholder notification, security, region, and theme preferences |

### Rendered UI Screenshots

| Authentication Portal (`/login`) | Live Weather & Consensus Cockpit (`/weather`) |
|---|---|
| ![TerraFlux Login Screen](docs/screenshots/login-screen.png) | ![TerraFlux Live Weather Monitor](docs/screenshots/weather-monitor.png) |

---

## Repository Structure

```text
terraflux/
├── backend/
│   ├── ai/                         # Advisory AI layer (anomaly, explainer, localizer, voice, router, tests)
│   ├── migrations/versions/        # 10 Alembic migrations (0001 -> 15db173ea738)
│   ├── models/                     # 17 SQLAlchemy 2.0 async ORM entities
│   ├── providers/                  # Open-Meteo, AccuWeather, IMD weather provider adapters & registry
│   ├── routers/                    # 13 FastAPI REST & webhook routers
│   ├── schemas/                    # Pydantic v2 request/response contracts
│   ├── seeds/                      # Deterministic demo region, weather source, & policy seeding
│   ├── services/                   # Consensus, trigger, settlement, wallet, escalation, polling, auth, audit
│   ├── tests/                      # Unit, scenario, BOLA/authz, Razorpay, & Phase 10 Postgres suites
│   ├── Dockerfile                  # Production Python 3.11-slim container
│   ├── start.sh                    # Runs `alembic upgrade head` & starts Uvicorn on $PORT
│   ├── pyproject.toml              # Python dependencies & pytest configuration
│   └── requirements.txt            # Pip dependencies for Railway/Docker builds
├── frontend/
│   ├── src/
│   │   ├── app/                    # 12 Next.js App Router pages & auth callback
│   │   ├── components/             # AppLayout, Header, Sidebar, NotificationsPanel, Footer
│   │   ├── lib/                    # Typed API client, Supabase SSR/browser clients, Context, Types
│   │   └── middleware.ts           # Edge route protection via @supabase/ssr
│   └── package.json                # Next.js 16.3.5 + React 19 + Tailwind CSS v4
├── supabase/migrations/            # Supabase SQL schema & seed definitions
├── docs/
│   ├── diagrams/                   # 4 rendered high-DPI architecture, sequence, ERD & state-machine PNGs
│   ├── screenshots/                # Verified UI screenshots
│   └── ...                         # Architecture, security, decisions, & engineering history docs
├── ai/                             # Top-level AI package module & tests
├── FINAL_*_REPORT.md               # Deployment, security, research metrics, E2E & system verification reports
└── package.json                    # Root Playwright configuration & metadata
```

---

## Local Development Setup

### Prerequisites

* **Python** `3.11+` (`uv` or `pip`)
* **Node.js** `20.x+` (`npm`)
* **PostgreSQL** `16.x` (local instance or Supabase)

### 1. Environment Variables

Copy [`backend/.env.example`](backend/.env.example) to `backend/.env` and configure variables defined in [`backend/config.py`](backend/config.py):

```env
ENVIRONMENT=development
PORT=8000
ALLOWED_ORIGINS=["http://localhost:3000"]
DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/terraflux

# Supabase Auth
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_JWT_SECRET=<your-supabase-jwt-secret>

# Razorpay TEST Mode
RAZORPAY_KEY_ID=rzp_test_<your-key-id>
RAZORPAY_KEY_SECRET=<your-razorpay-test-secret>
RAZORPAY_MODE=test

# Optional Twilio Voice (defaults to MockVoiceProvider when false/unset)
TWILIO_VOICE_ENABLED=false
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=
TWILIO_WEBHOOK_BASE_URL=http://localhost:8000

# Optional Weather API Keys (Open-Meteo requires no key)
ACCUWEATHER_API_KEY=
IMD_API_KEY=
INTERNAL_API_KEY=changeme-dev-only
```

Create `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-key>
```

### 2. Database Migration & Seeding

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt

alembic upgrade head
python -m seeds.seed_demo_data
```

### 3. Start Backend & Frontend

```bash
# Terminal 1 — FastAPI Backend (http://localhost:8000/docs)
cd backend
uvicorn main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2 — Next.js Frontend (http://localhost:3000)
cd frontend
npm install
npm run dev
```

### 4. Production Deployment Topology

* **Backend (Railway):** Deployed from `backend/Dockerfile` + `backend/start.sh` (`alembic upgrade head` then `uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}"`) behind `api.terrafluxapp.xyz`. Connect to Supabase Supavisor Transaction Pooler on port `6543` (`backend/database.py` passes `statement_cache_size=0` for `asyncpg` pooler compatibility).
* **Frontend (Vercel):** Deployed from `frontend/` behind `terrafluxapp.xyz` with `NEXT_PUBLIC_API_URL=https://api.terrafluxapp.xyz`.

---

## Verification, Limitations & Roadmap

### Verification Checks Observed in Current Workspace

| Check | Command | Observed Result | Scope & Notes |
|---|---|---|---|
| **Frontend TypeScript & Build** | `cd frontend && npx tsc --noEmit && npm run build` | **Passed (0 errors)** — all 14 Next.js static/dynamic routes compiled | Verified after fixing `policyholder_id` on `WalletResponse` in `frontend/src/app/wallet/page.tsx` |
| **Backend Unit & AI Suites** | `cd backend && SUPABASE_JWT_SECRET=... pytest tests/test_auth.py tests/test_consensus.py tests/test_trigger.py tests/test_providers.py tests/test_scenarios.py tests/test_engine_config.py tests/test_alembic_config.py tests/test_T20_cross_user_settlement.py tests/test_phase5_escalation.py ai/tests` | **105 passed, 2 skipped, 0 failed** | Uses pure Python + in-memory SQLite (`2` skips are Postgres savepoint/single-AsyncSession concurrency guards). Requires `SUPABASE_JWT_SECRET` for `test_auth_expired_jwt` |
| **Postgres Integration Suites** | `pytest tests/phase10/ tests/test_authz_phase3a.py tests/test_policy_lifecycle_phase3b.py tests/test_payment_phase3c.py` | Requires live PostgreSQL (`asyncpg` connection) | Historical live-Postgres run recorded **145 passed, 2 skipped, 0 failed** in [`FINAL_TERRAFLUX_SYSTEM_VERIFICATION.md`](FINAL_TERRAFLUX_SYSTEM_VERIFICATION.md) |

### Scientific Honesty & Limitations

* **Synthetic Settlement Only:** Wallets track simulated INR balances in integer paise; no real UPI, NEFT, or IMPS bank transfers execute.
* **Payment & Telecom Sandboxes:** Razorpay operates exclusively in `TEST` mode; Twilio defaults to `MockVoiceProvider` unless `TWILIO_VOICE_ENABLED=true` with verified numbers and carrier registration.
* **UI Gaps:** The `Add New Policy` button on `/policies` is currently disabled in the UI (although `POST /policies` and `api.createPolicy` exist), and `/voice/jobs` has no dedicated frontend log viewer yet.
* **Basis Risk:** Weather-index triggers may over- or under-compensate relative to physical farm losses.

### Roadmap (Phase 11+)

* **Phase 11 — Regulated Payout Rails:** RazorpayX / Cashfree Payouts API + licensed underwriter escrow integration.
* **Phase 12 — Hyperlocal & Decentralized Oracles:** Hardware LoRaWAN rain gauges with cryptographic signing + Chainlink oracle verification.
* **Phase 13 — Multi-Peril Coverage:** Heatwave (WBGT), Drought (NDVI satellite + dry days), and Cyclone wind-speed triggers.
* **Phase 14 — Digital Rupee / Account Abstraction:** Programmable e-Rupee / stablecoin disbursement rails.

---

## Team & Attribution

Built during **TECHSURGE 2K26 — Kalachakra** by **Team TerraFlux (SyNtRax)**:

* **Sanju (`@sanjuskb`)** — *Team Leader, Principal Architect, AI/Voice, Auth Hardening & Production DevOps*
* **Nikhil Yadav (`@Nikhil-Yadav-glitc`)** — *Frontend Architecture, Next.js UI/UX & Simulation Cockpit*
* **Akshaya Reddy** — *PostgreSQL Schema Design, Infrastructure & Playwright Testing Foundation*
* **Rama Raju (`@chVramaraju`)** — *Core Financial Systems, Consensus Engine, Trigger Adjudication & Settlement Ledger*

---

<div align="center">
  <sub>Licensed under ISC • Preserved & maintained at <a href="https://github.com/sanjuskb/terraflux">github.com/sanjuskb/terraflux</a></sub>
</div>
