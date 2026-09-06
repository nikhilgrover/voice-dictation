# System Design Blueprint: Real-Time Voice Dictation & Distributed Streaming ASR

> **Role Level**: Senior to Staff Software Engineer / Tech Lead  
> **Domain**: Real-Time Audio Streaming, Speech-to-Text (STT), Voice Activity Detection (VAD), Distributed Systems, and Low-Latency Event Processing  
> **Benchmark Systems**: Google Docs Voice Typing, Google Meet Live Captions, Meta Voice Assistant, OpenAI Whisper Streaming Fleet, Otter.ai  

---

## 1. Executive Summary & Architecture Overview

Real-time voice dictation is an **asymmetric, distributed streaming system**. Unlike conventional request-response REST services, voice streaming demands continuous, bi-directional, sub-300ms latency pipelines under strict bandwidth and CPU constraints.

The system is decoupled into four decoupled tiers:
1. **Edge Client Tier**: Captures 16kHz mono PCM audio via Web Audio API, downsampling 32-bit float to 16-bit signed integer, and utilizes synchronous on-device Neural Speech Recognition with seamless fallback.
2. **Edge Reverse Proxy & Gateway Tier (Nginx + WebSocket Pods)**: Accepts binary audio streams, terminates TLS, enforces backpressure via Bounded Ring Buffers, and performs real-time Voice Activity Detection (RMS dBFS + ZCR).
3. **Distributed Event & Audio Stream Broker (Redis)**: Decouples IO-bound WebSocket gateways from heavy GPU inference workers via **Redis Streams (`voice:audio:{sessionId}`)** and **Redis Pub/Sub (`voice:events:{sessionId}`)**.
4. **Persistence & Storage Tier**: High-throughput SQLite with Write-Ahead Logging (WAL) and Kysely ORM (or distributed PostgreSQL), with cold audio blobs archived to object storage (S3/GCS).

```mermaid
flowchart TD
    subgraph ClientTier["1. Edge Client Tier (Browser / Mobile)"]
        Mic["Microphone Input"]
        Downsampler["Web Audio API Downsampler\n(16kHz 16-bit Mono PCM)"]
        BrowserSTT["Edge Neural Recognizer\n(Web Speech API / Apple Neural Engine)"]
        Mic --> Downsampler
        Mic --> BrowserSTT
    end

    subgraph EdgeProxy["2. Ingress & Edge Gateway (Nginx Reverse Proxy)"]
        Nginx["Nginx Edge Proxy (Port 3001)\n- Upgrade: WebSocket\n- proxy_read_timeout: 86400s\n- Gzip & HTTP Caching"]
    end

    subgraph GatewayTier["3. Voice Gateway Cluster (Node.js / Port 4001)"]
        RingBuffer["Bounded Audio Ring Buffer\n(Leaky Bucket / Backpressure Drop)"]
        VAD["Voice Activity Detector (VAD)\n(RMS dBFS & Zero-Crossing Rate)"]
        FSM["Session Finite State Machine\n(Interim vs Final Stabilization)"]
    end

    subgraph MessageBus["4. Distributed Pub/Sub & Streaming Broker (Redis 7)"]
        RedisStream["Redis Streams (XADD)\nkey: voice:audio:{sessionId}"]
        RedisPubSub["Redis Pub/Sub\nchannel: voice:events:{sessionId}"]
        RedisCache["Distributed Session Meta\nkey: voice:session:{sessionId}:meta"]
    end

    subgraph InferencePool["5. Distributed GPU Inference Fleet (Whisper / Conformer)"]
        Worker1["ASR GPU Worker 1"]
        Worker2["ASR GPU Worker 2"]
    end

    subgraph StorageTier["6. Durable Storage Tier"]
        DB[(SQLite WAL / PostgreSQL\nSessions & Transcript Segments)]
        S3[("Object Storage (S3 / MinIO)\nArchived Audio WAV")]
    end

    Downsampler -->|Binary 16kHz PCM Chunks| Nginx
    BrowserSTT -->|JSON Commit Segments| Nginx
    Nginx -->|WebSocket Connection| RingBuffer
    RingBuffer --> VAD
    VAD --> FSM
    FSM --> DB
    FSM --> RedisPubSub
    RingBuffer --> RedisStream
    FSM --> RedisCache
    RedisStream --> Worker1
    RedisStream --> Worker2
    Worker1 -.->|Finalized Hypothesis| DB
```

---

## 2. Capacity Planning & Latency Budget (Staff Level Estimation)

### 2.1 Bandwidth & Throughput Calculation
- **Sample Rate**: $16,000 \text{ Hz}$ ($16\text{ kHz}$)
- **Bit Depth**: $16\text{-bit signed integer}$ ($2\text{ bytes per sample}$)
- **Channels**: $1\text{ (Mono)}$
- **Chunk Window**: $100\text{ ms}$ ($1,600\text{ samples}$ per chunk)
- **Bytes per Chunk**:
  $$\text{Chunk Size} = 1,600 \text{ samples} \times 2 \text{ bytes} = 3,200 \text{ bytes} \approx 3.125 \text{ KB}$$
- **Ingestion Bitrate per Active Speaker**:
  $$\text{Bitrate} = 16,000 \times 2 \times 8 = 256 \text{ kbps} = 32 \text{ KB/sec}$$
- **Cluster Scale ($100,000$ concurrent dictation sessions)**:
  $$\text{Network Ingress} = 100,000 \times 32 \text{ KB/s} = 3.2 \text{ GB/sec} \approx 25.6 \text{ Gbps}$$
  *Trade-off insight*: At $25.6\text{ Gbps}$, standard 100GbE network interfaces on AWS/GCP (e.g. `c6in.32xlarge`) can handle $\approx 30,000\text{--}40,000$ concurrent streams per 100GbE gateway node.

### 2.2 Latency Budget Breakdown ($< 300\text{ ms}$ Target)
To feel like instantaneous "live" typing, end-to-end latency from spoken utterance to screen display must remain below $300\text{ ms}$:

| Pipeline Stage | Target Latency | Staff-Level Optimization Technique |
| :--- | :--- | :--- |
| **Microphone Capture & Downsampling** | $100\text{ ms}$ | Native Web Audio `AudioContext({ sampleRate: 16000 })` with $2048\text{-sample}$ script processor chunks. |
| **Network Uplink (Client $\to$ Gateway)** | $35\text{ ms}$ | Raw binary WebSocket frames over TCP (avoiding JSON base64 serialization overhead). |
| **VAD & Energy Calculation** | $5\text{ ms}$ | Single-pass SIMD RMS calculation ($O(N)$) without floating-point allocations. |
| **Sliding Window Inference / Stabilizer** | $80\text{ ms}$ | Dual-layer interim hypothesis emission; cached phoneme prefix tree. |
| **Downstream Broadcast (Gateway $\to$ Client)** | $35\text{ ms}$ | Low-overhead JSON delta frames over established WebSocket. |
| **Client Render & DOM Paint** | $15\text{ ms}$ | Virtualized transcript container with pure text node mutations. |
| **Total End-to-End Latency** | $\approx 270\text{ ms}$ | **Well below the $300\text{ ms}$ conversational human threshold.** |

---

## 3. Mathematical Foundations: Voice Activity Detection (VAD)

Running full neural inference (Whisper/Conformer) over continuous audio streams consumes massive GPU compute. In typical dictation, **$40\%\text{--}60\%$ of an audio stream consists of silence, breathing, or background noise**. VAD acts as an ultra-fast, zero-GPU gatekeeper.

### 3.1 Root-Mean-Square (RMS) Energy & Decibels Full Scale (dBFS)
For a discrete frame of $N$ audio samples $x[0], x[1], \dots, x[N-1]$:
$$\text{RMS} = \sqrt{\frac{1}{N} \sum_{i=0}^{N-1} x[i]^2}$$
Normalized against 16-bit maximum integer amplitude ($32,768$):
$$\text{Energy}_{\text{dBFS}} = 20 \log_{10}\left(\frac{\text{RMS} + \epsilon}{32768}\right)$$
*Threshold*: If $\text{Energy}_{\text{dBFS}} \ge -42\text{ dBFS}$, acoustic energy qualifies as potential speech.

### 3.2 Zero-Crossing Rate (ZCR) for Fricative Discrimination
High energy alone can be triggered by low-frequency HVAC or background hums. Zero-Crossing Rate measures the frequency at which the signal sign changes:
$$\text{ZCR} = \frac{1}{2(N-1)} \sum_{i=1}^{N-1} |\text{sgn}(x[i]) - \text{sgn}(x[i-1])|$$
- **Low ZCR + High Energy**: Low-frequency mechanical noise (reject as non-speech).
- **High ZCR + Moderate Energy**: Unvoiced fricatives like "s", "sh", "f", "th" (retain as critical human speech phonemes).

### 3.3 Hangover Window (Clause Boundary Smoothing)
Human speech contains natural micro-pauses ($150\text{--}400\text{ ms}$) between syllables and words. A naive VAD cuts off the audio stream mid-word.
- **Hangover Counter**: When energy drops below threshold, VAD remains in `SPEECH_ACTIVE` state for **$700\text{ ms}$**.
- If no new speech occurs within $700\text{ ms}$, the clause boundary is locked and sentence finalization triggers.

---

## 4. Flow Control & Backpressure: The Bounded Ring Buffer

### The Problem
If downstream database writes slow down or an ASR inference worker takes $150\text{ ms}$ to process a $100\text{ ms}$ chunk, an unconstrained in-memory queue will continuously grow ($\mathcal{O}(T)$ memory leak). Eventually, this causes out-of-memory (OOM) crashes and runaway transcript lag.

### Staff Solution: Leaky Bucket Ring Buffer
```mermaid
flowchart LR
    Ingress["Incoming 100ms Chunks"] --> Buffer{"Audio Ring Buffer\nCapacity: 50 chunks (5s)"}
    Buffer -->|Depth < 50| Processing["VAD & ASR Processing"]
    Buffer -->|Depth >= 50| Drop["Shed Oldest Non-Speech Chunk\n(Log Telemetry Drop)"]
```
1. **Bounded Ceiling**: Buffer maximum depth is hard-capped at 50 packets ($5.0\text{ seconds}$).
2. **Latency Shedding**: If the queue fills up, the oldest audio packet is dropped. In live speech dictation, **stale audio is worthless**; catching up to the live speaker is paramount.
3. **Telemetry Tracking**: Every dropped frame increments `totalFramesDropped`, which is exposed on `GET /api/metrics` for alerting when drop rate exceeds $0.5\%$.

---

## 5. Dual-Layer ASR Stabilization State Machine

```mermaid
stateDiagram-v2
    [*] --> Listening: START_SESSION
    Listening --> SpeechDetected: VAD Energy >= -42dB
    SpeechDetected --> EmittingInterim: Accumulate Audio (~300ms)
    EmittingInterim --> SpeechDetected: More speech arrives (Emit non-final hypothesis)
    SpeechDetected --> Hangover: Energy < -42dB
    Hangover --> SpeechDetected: Speech resumes before 700ms
    Hangover --> Finalizing: Silence duration > 700ms
    Finalizing --> Listening: Capitalize, Punctuate & Commit to DB
    Listening --> [*]: STOP_SESSION
```

1. **Layer 1: Live Interim Hypotheses (Non-Final)**:
   - High churn, sub-100ms emission.
   - Visually rendered on client in italic cyan with dotted underline.
   - Not written to durable database storage (ephemeral).
2. **Layer 2: Stabilized Committed Segments (Final)**:
   - Triggered by VAD pause ($>700\text{ ms}$) or Web Speech API `isFinal`.
   - Automatic punctuation normalization (period vs question mark detection).
   - Committed to SQLite WAL database with millisecond timestamps and confidence score ($0.95\text{--}0.99$).
   - Replaces interim text seamlessly without UI jitter.

---

## 6. Distributed Scaling with Redis & Message Queues

### Why Redis Streams + Pub/Sub?
A single Node.js WebSocket gateway handles $\approx 10,000$ concurrent idle sockets, but streaming 16kHz binary audio creates significant I/O. In production:
1. **Decoupled Architecture**: Gateway pods only handle WebSocket termination, chunking, and VAD. They push raw audio chunks directly to **Redis Streams** via `XADD voice:audio:{sessionId} MAXLEN ~ 1000 * timestamp {ts} chunk {base64}`.
2. **Worker Pool (Consumer Groups)**: Dedicated GPU workers (Python / Triton Inference Server / C++ Whisper.cpp) join a consumer group (`XREADGROUP GROUP asr-workers`) to pull audio chunks, run batched tensor inference, and publish transcript results.
3. **Horizontal Gateway Scaling**: Multiple gateway instances behind an Nginx or AWS ALB reverse proxy can participate in the same session. Redis Pub/Sub fans out `TRANSCRIPT_FINAL` events to any gateway holding an active viewer socket.

---

## 7. Production Database Schema (SQLite WAL & PostgreSQL)

```sql
-- Dictation Sessions
CREATE TABLE dictation_sessions (
    id TEXT PRIMARY KEY,               -- UUIDv7 (Time-ordered, k-sortable)
    title TEXT NOT NULL,               -- Auto-derived from first spoken sentence
    sample_rate INTEGER DEFAULT 16000,
    status TEXT CHECK(status IN ('RECORDING', 'PAUSED', 'COMPLETED')) NOT NULL,
    duration_ms INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Transcript Segments
CREATE TABLE transcript_segments (
    id TEXT PRIMARY KEY,               -- UUIDv7
    session_id TEXT NOT NULL REFERENCES dictation_sessions(id) ON DELETE CASCADE,
    segment_index INTEGER NOT NULL,    -- 0-indexed sequential counter
    text TEXT NOT NULL,
    is_final INTEGER DEFAULT 1,
    start_time_ms INTEGER NOT NULL,    -- Offset from session start
    end_time_ms INTEGER NOT NULL,
    confidence REAL DEFAULT 1.0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Compound Index for Sub-Millisecond Timeline Lookups
CREATE INDEX idx_segments_session_order ON transcript_segments (session_id, segment_index ASC);
```

---

## 8. Telemetry & Observability Matrix

Monitored in real-time via `GET /api/metrics`:

| Metric Name | Type | Target SLA | Description |
| :--- | :--- | :--- | :--- |
| `activeConnections` | Gauge | $< 10,000\text{/node}$ | Current active WebSocket connections |
| `totalAudioDurationSeconds` | Counter | Monotonic | Aggregate audio seconds ingested |
| `speechDutyCyclePercent` | Gauge | $35\%\text{--}65\%$ | Percentage of audio containing active speech vs background noise |
| `totalFramesDropped` | Counter | $< 0.1\%$ | Audio frames dropped due to backpressure ring buffer saturation |
| `totalSegmentsCommitted` | Counter | Monotonic | Punctuated sentences committed to durable persistence |
| `memoryUsageMb.heapUsed` | Gauge | $< 512\text{ MB}$ | Node.js V8 heap memory footprint |

---

## 9. Production Runbook & Deployment

### Quickstart with Docker Compose
```bash
# 1. Build and boot the entire stack (Redis + Server + Client)
docker compose up -d

# 2. Verify all containers are healthy
docker compose ps

# 3. Check live gateway health and Redis integration
curl http://localhost:3001/health

# 4. Query live production telemetry
curl http://localhost:3001/api/metrics

# 5. Run end-to-end automated test suite
npm --prefix server run test:e2e
```
