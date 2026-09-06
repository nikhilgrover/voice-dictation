# PulseVoice: Real-Time Voice Dictation & Streaming ASR

A production-grade, end-to-end real-time voice dictation and Speech-to-Text (STT) application engineered as a reference implementation for **Senior & Staff-level System Design Interviews (SDIs)**.

---

## 🚀 Quick Start

### 1. Start the Voice Gateway Server (Port 4001)
```bash
cd server
npm install
npm run dev
```
* **REST API**: `http://localhost:4001`
* **Voice WebSocket Gateway**: `ws://localhost:4001/ws`

### 2. Start the Web Frontend (Port 3001)
In another terminal:
```bash
cd client
npm install
npm run dev
```
* Open `http://localhost:3001` in your browser.
* Allow microphone access, click **"Start Dictation"**, and speak!

### 3. Run the Automated E2E Test Simulation
Runs an automated streaming simulation verifying WebSocket audio streaming, VAD speech detection, interim hypotheses, silence pause stabilization, database persistence, and Markdown export:
```bash
npm run test:e2e
```

---

## 🧠 System Design Interview (SDI) Talking Points & Core Concepts

### 1. Why WebSockets over WebRTC for Voice Dictation?
- **WebRTC (UDP)** is designed for live conversational calls where dropping occasional packets is preferred over latency delays. In Speech Recognition, dropping audio packets creates garbled, missing, or hallucinated words.
- **WebSockets (TCP)** provides reliable, in-order packet delivery with minimal framing overhead and bidirectional communication: streaming raw binary PCM audio upstream while streaming JSON transcript tokens downstream.

### 2. The Dual-Layer Hypothesis Problem (Interim vs. Final Stabilization)
- Neural speech models require acoustic context. Syllables change meaning based on subsequent words (*"their"* vs. *"there"* vs. *"they're"*).
- The system emits fast **Interim Hypotheses** ($< 250\text{ ms}$) rendered in italicized cyan to give instant visual feedback.
- When Voice Activity Detection signals a pause ($> 700\text{ ms}$ silence), the ASR engine normalizes capitalization, applies punctuation, and commits the **Final Segment** to the database.

### 3. Voice Activity Detection (VAD) & Dead Air Pruning
- 40–60% of natural human speech streams consist of silence, breathing, and ambient noise. Running continuous neural inference on dead air causes hallucinations and wastes server compute.
- The server processes incoming PCM frames through an acoustic analyzer calculating **RMS Energy (dBFS)** and **Zero-Crossing Rate (ZCR)**:
  $$\text{RMS} = \sqrt{\frac{1}{N} \sum_{i=1}^{N} x[i]^2}, \quad \text{dBFS} = 20 \log_{10}\left(\frac{\text{RMS}}{32768}\right)$$
- An adaptive **hangover timer (700ms)** prevents clipping natural pauses between words.

### 4. Audio Format & Nyquist Rationale
- Standard audio is captured at 44.1kHz or 48kHz stereo.
- We use **16 kHz, 16-bit Mono PCM**:
  - Human speech intelligibility fundamental frequencies live under 4kHz (harmonics up to 8kHz). By the Nyquist theorem, a 16kHz sampling rate captures all speech frequencies perfectly while reducing bandwidth by 66% ($\approx 32\text{ KB/sec}$).

---

## 📁 Repository Structure

```
voice-dictation/
├── package.json               # Root scripts (server, client, test:e2e)
├── README.md                  # Quickstart and interview architecture guide
├── docs/
│   └── SYSTEM_DESIGN_VOICE.md # Comprehensive System Design Blueprint & diagrams
├── server/                    # Node.js + TypeScript backend
│   ├── src/
│   │   ├── audio/             # Voice Activity Detector (RMS, ZCR, Hangover)
│   │   ├── asr/               # Streaming ASR Engine & Hypothesis Stabilizer
│   │   ├── db/                # SQLite setup (WAL mode) & Kysely schema
│   │   ├── gateway/           # Voice WebSocket Handler (binary + JSON)
│   │   ├── repositories/      # SessionRepository & TranscriptRepository
│   │   ├── routes/            # REST endpoints (sessions, export)
│   │   ├── types/             # Domain & Protocol envelope types
│   │   ├── index.ts           # Server bootstrap (Express + ws on :4001)
│   │   └── test-simulation.ts # Automated streaming audio simulation test
│   └── package.json
└── client/                    # React + Vite frontend
    ├── src/
    │   ├── audio/             # Web Audio API (16kHz PCM downsampler & analyser)
    │   ├── components/        # Header, DictationCanvas, WaveformVisualizer, Sidebar
    │   ├── services/          # WebSocket binary audio streamer & REST API
    │   ├── types.ts           # Shared client domain types
    │   ├── App.tsx            # Main reactive orchestrator
    │   └── index.css          # Modern dark styling
    ├── vite.config.ts         # Dev proxy config for /api and /ws
    └── package.json
```

For the complete architectural deep dive, check out [`docs/SYSTEM_DESIGN_VOICE.md`](docs/SYSTEM_DESIGN_VOICE.md).
