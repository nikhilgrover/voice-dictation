# PulseVoice: Real-Time Voice Dictation & Distributed Streaming ASR

[![Docker Compose](https://img.shields.io/badge/docker--compose-v2.0%2B-blue?logo=docker)](docker-compose.yml)
[![Node.js](https://img.shields.io/badge/node.js-22.x-green?logo=node.js)](server/package.json)
[![Redis](https://img.shields.io/badge/redis-7--alpine-red?logo=redis)](https://redis.io)
[![TypeScript](https://img.shields.io/badge/typescript-5.8-blue?logo=typescript)](tsconfig.json)
[![System Design](https://img.shields.io/badge/System%20Design-Senior%20%2F%20Staff-purple)](docs/SYSTEM_DESIGN_VOICE.md)

A production-grade, distributed real-time voice dictation and Speech-to-Text (STT) application engineered as a reference implementation for **Senior & Staff-level System Design Interviews (SDIs)** at companies like Google, Meta, Netflix, and OpenAI.

---

## 🚀 Quick Start (Production Docker Compose)

The entire distributed stack (Nginx Edge Proxy, Express Voice Gateway, and Redis 7 Event Bus) boots with a single command:

```bash
# 1. Start all containers in the background
docker compose up -d

# 2. Verify all services are healthy
docker compose ps
```

| Service | Container | Port | Description |
| :--- | :--- | :--- | :--- |
| **Nginx Edge Proxy & Web Client** | `pulsevoice-client` | `http://localhost:3001` | High-performance Nginx reverse proxy serving static SPA + routing `/api` and `/ws` with WebSocket connection upgrades. |
| **Voice Gateway Server** | `pulsevoice-server` | `http://localhost:4001` | Binary 16kHz PCM audio chunking, Voice Activity Detection (VAD), SQLite WAL persistence, and Redis orchestration. |
| **Distributed Broker & Stream Store** | `pulsevoice-redis` | `localhost:6380` | Redis 7 Streams (`voice:audio:{id}`), Pub/Sub event fanout (`voice:events:{id}`), and distributed session caching. |

* Open **http://localhost:3001** in Google Chrome or Safari.
* Click **"Start Dictation"**, speak into your microphone, and observe real-time interim hypotheses and stabilized sentence commits!

---

## 🧪 Automated End-to-End Verification

Run the automated streaming audio simulation script against the live gateway:

```bash
# In the repository root:
npm run test:e2e
```
* Generates synthetic 16kHz mono PCM frames (440Hz audible tones + silence intervals).
* Verifies binary WebSocket transmission, VAD RMS energy calculation, interim hypotheses, silence hangover stabilization, SQLite WAL persistence, and Markdown export.

---

## 📊 Live Observability & Telemetry

The gateway exposes a production telemetry endpoint at `GET /api/metrics` (or `http://localhost:3001/api/metrics` via Nginx):

```bash
curl -s http://localhost:3001/api/metrics | jq .
```

```json
{
  "metrics": {
    "activeConnections": 1,
    "totalSessions": 4,
    "totalAudioFramesIngested": 188,
    "totalAudioDurationSeconds": 18.8,
    "totalSpeechFrames": 164,
    "totalSilenceFrames": 24,
    "speechDutyCyclePercent": 87.23,
    "totalSegmentsCommitted": 4,
    "totalFramesDropped": 0,
    "serverUptimeSeconds": 120,
    "memoryUsageMb": {
      "rss": 78.8,
      "heapUsed": 16.4,
      "heapTotal": 28.1
    }
  },
  "redisConnected": true,
  "timestamp": "2026-09-06T04:10:00.000Z"
}
```

---

## 🧠 System Design Interview (SDI) Architectural Talking Points

### 1. WebSockets vs. WebRTC for Voice Dictation
- **WebRTC (UDP)** is designed for live conversational calls where dropping occasional packets is preferred over latency delays. In Speech Recognition, dropping audio packets creates garbled, missing, or hallucinated words.
- **WebSockets (TCP)** provides reliable, in-order packet delivery with minimal framing overhead: streaming raw binary 16kHz PCM audio upstream while streaming typed JSON transcript events downstream.

### 2. The Dual-Layer Hypothesis Problem (Interim vs. Final Stabilization)
- Neural speech models operate on acoustic context windows. Syllables change meaning based on subsequent phonemes (*"their"* vs. *"there"* vs. *"they're"*).
- The system emits fast **Interim Hypotheses** ($< 100\text{ ms}$) rendered in italic cyan to provide immediate visual feedback.
- When Voice Activity Detection signals a clause boundary ($> 700\text{ ms}$ silence pause), the engine normalizes capitalization, applies terminal punctuation, and commits the **Final Segment** to the database.

### 3. Voice Activity Detection (VAD) & Dead Air Pruning
- 40–60% of natural speech consists of pauses, breathing, and ambient noise. Running continuous neural ASR on silence wastes server compute and produces hallucinations.
- The server processes incoming PCM frames through an acoustic analyzer calculating **RMS Energy (dBFS)** and **Zero-Crossing Rate (ZCR)**:
  $$\text{RMS} = \sqrt{\frac{1}{N} \sum_{i=1}^{N} x[i]^2}, \quad \text{dBFS} = 20 \log_{10}\left(\frac{\text{RMS}}{32768}\right)$$
- An adaptive **700ms hangover window** prevents clipping natural pauses between words.

### 4. Audio Flow Control & Backpressure: Bounded Ring Buffer
- If network latency spikes or a downstream worker slows down, unbounded buffering causes memory leaks (OOM) and latency lag.
- The gateway implements a **Bounded Ring Buffer (capacity: 50 chunks / 5.0s)** with a leaky-bucket policy: shedding stale frames to preserve real-time proximity while tracking drop rates.

### 5. Distributed Scaling with Redis
- **Worker Decoupling via Redis Streams**: WebSocket gateways are IO-bound; heavy neural models (Whisper/Conformer) are compute-bound (GPU). Gateways push raw audio to `voice:audio:{sessionId}` via `XADD`. A GPU worker pool consumes chunks via consumer groups (`XREADGROUP`) without stalling the WebSocket event loop.
- **Redis Pub/Sub**: Fans out `TRANSCRIPT_FINAL` events across any gateway pod holding viewer sockets.
- **Distributed Session Cache**: O(1) session resolution via Redis hashes (`voice:session:{id}:meta`).

---

## 📁 Repository Structure

```
voice-dictation/
├── docker-compose.yml         # Production multi-container orchestration (Redis + Server + Client)
├── package.json               # Root scripts (server, client, test:e2e)
├── README.md                  # Quickstart, production runbook & SDI architecture guide
├── docs/
│   └── SYSTEM_DESIGN_VOICE.md # Comprehensive Senior/Staff System Design Blueprint & diagrams
├── server/                    # Node.js + TypeScript Voice Gateway & REST API
│   ├── Dockerfile             # Multi-stage production build (node:22-alpine)
│   ├── src/
│   │   ├── audio/             # Voice Activity Detector (RMS, ZCR, Hangover) & Bounded Ring Buffer
│   │   ├── asr/               # Streaming ASR Engine & Dual-Layer Stabilizer
│   │   ├── db/                # SQLite setup (WAL mode) & Kysely schema
│   │   ├── gateway/           # WebSocket Handler (binary 16kHz PCM + JSON envelopes)
│   │   ├── repositories/      # SessionRepository & TranscriptRepository
│   │   ├── routes/            # REST API (sessions, export, metrics)
│   │   ├── services/          # RedisService (Pub/Sub & Streams) & MetricsService (Telemetry)
│   │   ├── types/             # Domain & Protocol envelope types
│   │   ├── index.ts           # Server bootstrap (Express + ws on :4001)
│   │   └── test-simulation.ts # Automated E2E streaming simulation test
│   └── package.json
└── client/                    # React 19 + TypeScript + Vite frontend
    ├── Dockerfile             # Multi-stage production build (Vite + Alpine Nginx)
    ├── nginx.conf             # Production Nginx reverse proxy with WebSocket upgrade & timeouts
    ├── src/
    │   ├── audio/             # Web Audio API (16kHz PCM downsampler & analyser) & Web Speech API
    │   ├── components/        # Header, DictationCanvas, WaveformVisualizer, SessionSidebar
    │   ├── services/          # WebSocket binary audio streamer & REST API
    │   ├── types.ts           # Shared client domain types
    │   ├── App.tsx            # Reactive orchestrator & engine fallback coordinator
    │   └── index.css          # Modern dark styling
    └── vite.config.ts         # Local dev proxy config
```

---

## 📖 Complete System Design Blueprint

For the complete architectural deep dive covering capacity estimations, failure mode analyses, and interview scenarios, read [`docs/SYSTEM_DESIGN_VOICE.md`](docs/SYSTEM_DESIGN_VOICE.md).
