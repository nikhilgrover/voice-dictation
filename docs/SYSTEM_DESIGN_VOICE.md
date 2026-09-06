# System Design Blueprint: Real-Time Voice Dictation & Streaming ASR

## 1. Requirements & System Constraints

### Functional Requirements
- **Continuous Audio Streaming**: Stream live microphone audio from client to backend with minimal overhead.
- **Dual-Layer Real-Time Transcription**:
  - **Interim (Partial) Hypotheses**: Display unstable transcription in real time ($< 250\text{ ms}$) as words are being spoken.
  - **Final (Committed) Transcripts**: Commit punctuated, high-confidence sentence segments with start and end timestamps once pauses are detected.
- **Voice Activity Detection (VAD)**: Real-time calculation of audio energy / speech activity to filter out background silence and delineate sentence boundaries.
- **Audio Waveform Visualization**: Real-time frequency / volume meter for immediate user feedback.
- **Session History & Export**: Store dictation sessions and segment timelines; export transcripts to Markdown or clean text.

### Non-Functional Requirements & Latency Budget
- **Latency Budget ($< 300\text{ ms}$ target)**:
  - Client capture & chunking: $\approx 100\text{ ms}$
  - Network transit (WebSocket): $\approx 40\text{ ms}$
  - Audio decoding & VAD: $\approx 10\text{ ms}$
  - Streaming ASR inference: $\approx 100\text{ ms}$
  - Downstream JSON delivery: $\approx 40\text{ ms}$
  - **Total**: $\approx 290\text{ ms}$ (feels instantaneous to human perception).
- **Audio Fidelity vs. Bandwidth**:
  - $16\text{ kHz}, 16\text{-bit single-channel (mono) PCM}$:
    $$\text{Data Rate} = 16,000 \text{ samples/sec} \times 2 \text{ bytes/sample} = 32\text{ KB/sec} = 256\text{ kbps}$$
    Compact enough for standard broadband/cellular, uncompressed to eliminate codec latency.
- **Fault Tolerance**: Client buffering during network reconnects; automatic stream recovery.

---

## 2. Audio Streaming Protocol & Envelope Design

### Transport Protocol
We use **WebSockets** for client-gateway streaming:
- **Binary Frames**: Upstream raw PCM audio chunks ($100\text{ ms} = 3,200\text{ bytes}$).
- **Text Frames**: Downstream JSON protocol envelopes for transcription events and control signals.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Browser as Client (Web Audio API)
    participant Gateway as Voice Gateway (Node.js)
    participant VAD as VAD & Audio Buffer
    participant ASR as Streaming ASR Engine
    participant DB as SQLite / Kysely

    User->>Browser: Clicks "Start Dictation"
    Browser->>Gateway: WS Text: START_SESSION { sampleRate: 16000 }
    Gateway->>DB: Create Session [Status: RECORDING]
    Gateway-->>Browser: WS Text: SESSION_STARTED { sessionId }

    loop Audio Stream (Every 100ms)
        Browser->>Gateway: WS Binary: [PCM Int16 Array (3200 bytes)]
        Gateway->>VAD: Compute RMS Energy & Speech Activity
        Gateway-->>Browser: WS Text: VAD_STATUS { isSpeech: true, energyDb: -18.4 }
        
        alt Speech Detected
            Gateway->>ASR: Feed chunk to sliding window buffer
            ASR-->>Gateway: Partial hypothesis
            Gateway-->>Browser: WS Text: TRANSCRIPT_INTERIM { text: "I want to design" }
        else Silence Timeout Detected (>700ms pause)
            ASR-->>Gateway: Finalized sentence with punctuation
            Gateway->>DB: Persist Segment [is_final: true, timestamps]
            Gateway-->>Browser: WS Text: TRANSCRIPT_FINAL { segmentId, text: "I want to design.", startMs, endMs }
        end
    end

    User->>Browser: Clicks "Stop Dictation"
    Browser->>Gateway: WS Text: STOP_SESSION
    Gateway->>DB: Update Session [Status: COMPLETED, durationMs]
    Gateway-->>Browser: WS Text: SESSION_STOPPED { totalSegments, durationMs }
```

---

## 3. Database Schema Design (Kysely + SQLite WAL)

```sql
-- Dictation Sessions
CREATE TABLE dictation_sessions (
    id TEXT PRIMARY KEY,               -- K-sortable UUIDv7
    title TEXT NOT NULL,               -- Auto-derived from first sentence or user-defined
    sample_rate INTEGER DEFAULT 16000,
    status TEXT CHECK(status IN ('RECORDING', 'PAUSED', 'COMPLETED')) NOT NULL,
    duration_ms INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Transcript Segments (Punctuated Sentences with Timestamps)
CREATE TABLE transcript_segments (
    id TEXT PRIMARY KEY,               -- UUIDv7
    session_id TEXT NOT NULL REFERENCES dictation_sessions(id) ON DELETE CASCADE,
    segment_index INTEGER NOT NULL,
    text TEXT NOT NULL,
    is_final INTEGER DEFAULT 1,
    start_time_ms INTEGER NOT NULL,
    end_time_ms INTEGER NOT NULL,
    confidence REAL DEFAULT 1.0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_segments_session ON transcript_segments (session_id, segment_index ASC);
```

---

## 4. Key System Design Interview Concepts

### 1. Voice Activity Detection (VAD) at the Edge vs. Server
- **Why VAD matters**: 40–60% of natural audio streams consist of pauses, breathing, and background noise. Running continuous neural ASR on silence wastes server compute and produces phantom hallucinations.
- **Our Implementation**:
  - Calculate **Root Mean Square (RMS)** amplitude and **Zero Crossing Rate (ZCR)**:
    $$\text{RMS} = \sqrt{\frac{1}{N} \sum_{i=1}^{N} x[i]^2}, \quad \text{Energy (dB)} = 20 \log_{10}(\text{RMS})$$
  - If energy is above threshold (e.g. $-42\text{ dB}$), speech is active.
  - A silence hangover counter (e.g. $700\text{ ms}$) prevents cutting off speakers between words.

### 2. Interim vs. Final Text Stabilization
- Human speech lacks explicit sentence delimiters.
- Acoustic models change preceding words as trailing phonetic context arrives.
- The server maintains a sliding window buffer. When VAD signals a phrase boundary (silence $> 700\text{ ms}$), the ASR engine stabilizes the segment, applies capitalization and punctuation, and emits `TRANSCRIPT_FINAL`.

### 3. Backpressure in Streaming ASR
- If the ASR worker takes $120\text{ ms}$ to process a $100\text{ ms}$ audio chunk, the server buffer will continuously grow ($\mathcal{O}(T)$ memory leak).
- **Solutions**:
  - Asynchronous worker pool with queue depth threshold.
  - WebSocket backpressure: monitoring `socket.bufferedAmount` and signaling client to temporarily adjust chunk windowing.
