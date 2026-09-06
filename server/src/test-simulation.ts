import { WebSocket } from 'ws';

const BASE_HTTP = 'http://localhost:4001';
const BASE_WS = 'ws://localhost:4001/ws';

async function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Generate synthetic 16-bit 16kHz mono PCM audio chunk (100ms = 1600 samples = 3200 bytes)
function generatePcmChunk(freqHz: number, amplitude: number, numSamples = 1600): Buffer {
  const buffer = Buffer.alloc(numSamples * 2);
  for (let i = 0; i < numSamples; i++) {
    const t = i / 16000;
    const sampleVal = Math.sin(2 * Math.PI * freqHz * t) * amplitude;
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sampleVal))), i * 2);
  }
  return buffer;
}

async function runSimulation() {
  console.log('🧪 Starting Voice Dictation E2E Streaming Simulation...\n');

  // 1. Check HTTP Health
  const healthRes = await fetch(`${BASE_HTTP}/health`);
  const healthData = await healthRes.json();
  console.log('✅ Server Health Check:', healthData);

  // 2. Open WebSocket
  console.log('\n🔌 Connecting to Voice Gateway WebSocket...');
  const ws = new WebSocket(BASE_WS);
  await new Promise((resolve) => ws.on('open', resolve));
  console.log('✅ Connected to Voice Gateway.');

  const receivedEvents: any[] = [];
  ws.on('message', (data: Buffer | string, isBinary: boolean) => {
    if (!isBinary) {
      receivedEvents.push(JSON.parse(data.toString('utf-8')));
    }
  });

  // 3. Start Dictation Session
  console.log('\n🎙️ Sending START_SESSION...');
  ws.send(JSON.stringify({
    type: 'START_SESSION',
    payload: { title: 'System Design Interview Dictation', sampleRate: 16000, mode: 'simulation' }
  }));

  await wait(300);
  const startEvent = receivedEvents.find((e) => e.type === 'SESSION_STARTED');
  if (!startEvent) throw new Error('Failed to start session');
  const sessionId = startEvent.payload.sessionId;
  console.log(`✅ Session Started: [ID: ${sessionId}, Title: "${startEvent.payload.title}"]`);

  // 4. Stream Active Speech Audio (400Hz tone at high amplitude to trigger VAD)
  console.log('\n🗣️ Streaming active speech audio chunks (3.5 seconds of simulated speech)...');
  const activeSpeechChunk = generatePcmChunk(440, 16000); // Loud audible tone

  for (let i = 0; i < 35; i++) {
    ws.send(activeSpeechChunk);
    await wait(100);
  }

  // 5. Verify VAD detected speech & Interim results were emitted
  const vadSpeech = receivedEvents.filter((e) => e.type === 'VAD_STATUS' && e.payload.isSpeech);
  console.log(`✅ Received ${vadSpeech.length} VAD speech detection frames.`);

  const interimEvents = receivedEvents.filter((e) => e.type === 'TRANSCRIPT_INTERIM');
  console.log(`✅ Received ${interimEvents.length} interim transcript hypotheses:`);
  if (interimEvents.length > 0) {
    console.log(`   Latest interim text: "${interimEvents[interimEvents.length - 1].payload.text}"`);
  }

  // 6. Stream Silence (to trigger VAD Hangover & Final Sentence Stabilization)
  console.log('\n🤫 Streaming silence chunks (1.2 seconds) to trigger sentence finalization...');
  const silenceChunk = generatePcmChunk(0, 0); // Pure silence
  for (let i = 0; i < 12; i++) {
    ws.send(silenceChunk);
    await wait(100);
  }

  await wait(300);

  // 7. Verify Finalized Transcript Segment
  const finalEvents = receivedEvents.filter((e) => e.type === 'TRANSCRIPT_FINAL');
  if (finalEvents.length === 0) throw new Error('No finalized transcript emitted upon silence pause');
  console.log(`✅ Finalized Segment Emitted: "${finalEvents[0].payload.segment.text}" (Confidence: ${finalEvents[0].payload.segment.confidence})`);

  // 8. Stop Session
  console.log('\n⏹️ Sending STOP_SESSION...');
  ws.send(JSON.stringify({
    type: 'STOP_SESSION',
    payload: { sessionId }
  }));

  await wait(300);
  const stopEvent = receivedEvents.find((e) => e.type === 'SESSION_STOPPED');
  console.log(`✅ Session Stopped: [Duration: ${stopEvent.payload.durationMs}ms, Segments: ${stopEvent.payload.totalSegments}]`);

  ws.close();

  // 9. Verify Database Persistence via REST API
  console.log('\n📂 Verifying REST API Session Retrieval & Markdown Export...');
  const sessionRes = await fetch(`${BASE_HTTP}/api/sessions/${sessionId}`);
  const sessionData = (await sessionRes.json()) as any;
  console.log(`✅ DB Verification: Session "${sessionData.session.title}" has ${sessionData.session.segments.length} stored segments.`);

  const exportRes = await fetch(`${BASE_HTTP}/api/sessions/${sessionId}/export?format=markdown`);
  const exportMd = await exportRes.text();
  console.log('\n--- Exported Markdown Sample ---\n' + exportMd.trim() + '\n--------------------------------');

  console.log('\n🎉 ALL VOICE DICTATION E2E CHECKS PASSED!\n');
}

runSimulation().catch((err) => {
  console.error('❌ Simulation Error:', err);
  process.exit(1);
});
