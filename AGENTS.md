# PulseVoice (voice-dictation) — Agent Context & Engineering Rules

## Overview
**PulseVoice** (`github.com/nikhilgrover/voice-dictation`) is a production-grade, distributed real-time voice dictation and streaming Speech-to-Text (ASR) reference architecture for Senior/Staff System Design. It streams 16kHz mono PCM binary audio over WebSockets through Nginx into an Express Voice Gateway backed by **Redis 7 Streams & Pub/Sub** and **SQLite WAL**.

## Repository Map
- `docker-compose.yml` — Full containerized stack:
  - `pulsevoice-client` (Nginx Edge Proxy + Web Client on `http://localhost:3001`)
  - `pulsevoice-server` (Express + WebSocket Voice Gateway on `http://localhost:4001`)
  - `pulsevoice-redis` (Redis 7 Alpine on `localhost:6380`)
- `client/` — Browser dictation UI with Web Audio API 16kHz PCM capture, Float32Array circular ring buffer (300ms), and live interim/final transcript view.
- `server/` — Node.js 22 + TypeScript gateway handling binary audio framing, RMS-energy VAD with silence hangover stabilization, Redis Streams (`voice:audio:{id}`) & Pub/Sub (`voice:events:{id}`), SQLite WAL persistence, and `/api/metrics` observability.
- `docs/SYSTEM_DESIGN_VOICE.md` — Staff-level system design blueprint.

## Key Commands
- Boot full stack: `docker compose up -d` (verify with `docker compose ps`)
- Run synthetic 440Hz E2E audio test harness: `npm run test:e2e`
- Live telemetry check: `curl -s http://localhost:3001/api/metrics | jq .`

## Architectural Rules & Gotchas
1. **Reliable Streaming over TCP WebSockets:** Keep binary 16kHz mono PCM streaming on WebSockets (not lossy UDP) with typed JSON downstream events for interim vs. stabilized final hypotheses.
2. **Bounded Buffers & Backpressure:** Preserve the bounded ring buffer and VAD silence hangover logic so runaway memory growth or premature sentence splits cannot occur.
3. **Redis Decoupling:** Maintain separate Redis Stream ingestion (`voice:audio:{id}`) and Pub/Sub event fanout (`voice:events:{id}`) so gateway nodes remain horizontally scalable.
4. **Port Hygiene:** PulseVoice intentionally uses offset ports (`3001`, `4001`, `6380`) so it can run side-by-side with `realtime-chat` (`3000`, `4000`, `6379`) without collisions.
5. **E2E Verification:** Any change to framing, VAD, or persistence should pass `npm run test:e2e` against the running gateway.
