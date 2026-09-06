import { WebSocket, WebSocketServer } from 'ws';
import { ClientControlMessage, ServerMessage } from '../types/protocol.js';
import { VoiceActivityDetector } from '../audio/vad.js';
import { StreamingAsrEngine } from '../asr/StreamingAsrEngine.js';
import { AudioRingBuffer } from '../audio/audioBuffer.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { transcriptRepository } from '../repositories/transcriptRepository.js';
import { redisService } from '../services/redisService.js';
import { metricsService } from '../services/metricsService.js';

interface ActiveStreamSession {
  sessionId: string;
  title: string;
  mode: 'native' | 'simulation';
  sampleRate: number;
  startTime: number;
  vad: VoiceActivityDetector;
  asr: StreamingAsrEngine;
  audioBuffer: AudioRingBuffer;
  segmentIndex: number;
  isPaused: boolean;
}

export function setupVoiceSocketHandler(wss: WebSocketServer): void {
  wss.on('connection', (ws: WebSocket) => {
    metricsService.incrementConnections();
    console.log('[Voice Gateway] New client connected.');
    let session: ActiveStreamSession | null = null;

    ws.on('message', async (data: Buffer | string, isBinary: boolean) => {
      try {
        if (isBinary) {
          // Binary frame: Raw PCM 16-bit audio chunk
          if (!session || session.isPaused) return;

          const pcmBuffer = data as Buffer;
          const currentTimestampMs = Date.now() - session.startTime;

          // Push into Bounded Audio Ring Buffer (Leaky bucket for backpressure management)
          const accepted = session.audioBuffer.push(pcmBuffer, currentTimestampMs);
          if (!accepted) {
            metricsService.recordFramesDropped();
          }

          // 1. Process Voice Activity Detection (VAD)
          const vadResult = session.vad.processChunk(pcmBuffer, currentTimestampMs);
          metricsService.recordAudioFrame(vadResult.isSpeech);

          // Stream audio chunk to Redis Streams (for distributed inference worker pool)
          redisService.pushAudioStreamChunk(session.sessionId, pcmBuffer, currentTimestampMs);

          // Emit live VAD energy status to client (for VU meter & visualizer)
          const vadStatusMsg: ServerMessage = {
            type: 'VAD_STATUS',
            payload: {
              isSpeech: vadResult.isSpeech,
              energyDb: vadResult.energyDb,
              rms: vadResult.rms,
            },
          };
          sendJson(ws, vadStatusMsg);

          // 2. Feed audio into Streaming ASR ONLY if in simulation mode
          if (session.mode === 'simulation') {
            const asrResult = await session.asr.processAudioChunk(
              pcmBuffer,
              vadResult.isSpeech,
              currentTimestampMs
            );

            // If interim text updated, stream to client immediately
            if (asrResult.interimText) {
              const interimMsg: ServerMessage = {
                type: 'TRANSCRIPT_INTERIM',
                payload: {
                  sessionId: session.sessionId,
                  text: asrResult.interimText,
                  timestampMs: currentTimestampMs,
                },
              };
              sendJson(ws, interimMsg);
              redisService.publishSessionEvent(session.sessionId, interimMsg);
            }

            // If a phrase was finalized, commit to SQLite DB and emit final event
            if (asrResult.finalSegment) {
              const finalSeg = asrResult.finalSegment;
              const saved = await transcriptRepository.createSegment({
                sessionId: session.sessionId,
                segmentIndex: session.segmentIndex++,
                text: finalSeg.text,
                startTimeMs: finalSeg.startMs,
                endTimeMs: finalSeg.endMs,
                confidence: finalSeg.confidence,
              });

              metricsService.recordSegmentCommitted();

              const finalMsg: ServerMessage = {
                type: 'TRANSCRIPT_FINAL',
                payload: {
                  sessionId: session.sessionId,
                  segment: saved,
                },
              };
              sendJson(ws, finalMsg);
              redisService.publishSessionEvent(session.sessionId, finalMsg);
            }
          }
        } else {
          // Text frame: JSON Control message (START, PAUSE, RESUME, STOP)
          const message: ClientControlMessage = JSON.parse(data.toString('utf-8'));
          await handleControlMessage(ws, message, (newSession) => {
            session = newSession;
          }, () => session);
        }
      } catch (err: any) {
        console.error('[Voice Gateway] Error processing frame:', err);
        sendJson(ws, {
          type: 'ERROR',
          payload: {
            code: 'GATEWAY_ERROR',
            message: err.message || 'Internal processing error',
          },
        });
      }
    });

    ws.on('close', async () => {
      metricsService.decrementConnections();
      if (session) {
        console.log(`[Voice Gateway] Socket closed. Concluding session: ${session.sessionId}`);
        await finalizeSession(session);
        session = null;
      }
    });

    ws.on('error', (err) => {
      console.error('[Voice Gateway] Socket error:', err);
    });
  });
}

async function handleControlMessage(
  ws: WebSocket,
  msg: ClientControlMessage,
  setSession: (s: ActiveStreamSession | null) => void,
  getSession: () => ActiveStreamSession | null
): Promise<void> {
  switch (msg.type) {
    case 'START_SESSION': {
      const sampleRate = msg.payload?.sampleRate || 16000;
      const title = msg.payload?.title;
      const mode = msg.payload?.mode || 'native';

      const created = await sessionRepository.createSession({
        title,
        sampleRate,
      });

      const newSession: ActiveStreamSession = {
        sessionId: created.id,
        title: created.title,
        mode,
        sampleRate,
        startTime: Date.now(),
        vad: new VoiceActivityDetector({ sampleRate }),
        asr: new StreamingAsrEngine(),
        audioBuffer: new AudioRingBuffer(60),
        segmentIndex: 0,
        isPaused: false,
      };

      setSession(newSession);
      metricsService.incrementSessions();

      const sessionStartedMsg: ServerMessage = {
        type: 'SESSION_STARTED',
        payload: {
          sessionId: created.id,
          sampleRate,
          title: created.title,
          startTime: created.createdAt,
        },
      };

      sendJson(ws, sessionStartedMsg);

      // Async cache and distributed event fanout via Redis
      redisService.cacheSessionState(created.id, {
        sessionId: created.id,
        title: created.title,
        sampleRate,
        mode,
        createdAt: created.createdAt,
      });
      redisService.publishSessionEvent(created.id, sessionStartedMsg);
      break;
    }

    case 'COMMIT_SEGMENT': {
      const session = getSession();
      if (!session) return;

      const text = msg.payload.text?.trim();
      if (!text) return;

      const startTimeMs = msg.payload.startTimeMs ?? Math.max(0, Date.now() - session.startTime - 2000);
      const endTimeMs = msg.payload.endTimeMs ?? (Date.now() - session.startTime);
      const confidence = msg.payload.confidence ?? 0.98;

      const saved = await transcriptRepository.createSegment({
        sessionId: session.sessionId,
        segmentIndex: session.segmentIndex++,
        text,
        startTimeMs,
        endTimeMs,
        confidence,
      });

      metricsService.recordSegmentCommitted();

      let updatedTitle: string | undefined;
      // Auto-update session title from first spoken segment if generic
      if (session.segmentIndex === 1 && (session.title.startsWith('Dictation -') || !session.title)) {
        updatedTitle = text.length > 35 ? text.slice(0, 35) + '...' : text;
        session.title = updatedTitle;
        await sessionRepository.updateTitle(session.sessionId, updatedTitle);
      }

      const finalMsg: ServerMessage = {
        type: 'TRANSCRIPT_FINAL',
        payload: {
          sessionId: session.sessionId,
          segment: saved,
          sessionTitle: updatedTitle,
        },
      };

      sendJson(ws, finalMsg);
      redisService.publishSessionEvent(session.sessionId, finalMsg);
      break;
    }

    case 'SWITCH_MODE': {
      const session = getSession();
      if (!session) return;
      session.mode = msg.payload.mode;
      console.log(`[Voice Gateway] Session ${session.sessionId} dynamically switched mode to: ${session.mode}`);
      break;
    }

    case 'PAUSE_SESSION': {
      const session = getSession();
      if (!session) return;

      session.isPaused = true;
      const durationMs = Date.now() - session.startTime;
      await sessionRepository.updateStatus(session.sessionId, 'PAUSED', durationMs);

      sendJson(ws, {
        type: 'SESSION_PAUSED',
        payload: {
          sessionId: session.sessionId,
          status: 'PAUSED',
          durationMs,
          totalSegments: session.segmentIndex,
        },
      });
      break;
    }

    case 'RESUME_SESSION': {
      const session = getSession();
      if (!session) return;

      session.isPaused = false;
      await sessionRepository.updateStatus(session.sessionId, 'RECORDING');

      sendJson(ws, {
        type: 'SESSION_RESUMED',
        payload: {
          sessionId: session.sessionId,
          status: 'RECORDING',
          durationMs: Date.now() - session.startTime,
          totalSegments: session.segmentIndex,
        },
      });
      break;
    }

    case 'STOP_SESSION': {
      const session = getSession();
      if (!session) return;

      const durationMs = await finalizeSession(session);

      sendJson(ws, {
        type: 'SESSION_STOPPED',
        payload: {
          sessionId: session.sessionId,
          status: 'COMPLETED',
          durationMs,
          totalSegments: session.segmentIndex,
        },
      });

      setSession(null);
      break;
    }
  }
}

async function finalizeSession(session: ActiveStreamSession): Promise<number> {
  const currentTimestampMs = Date.now() - session.startTime;

  // Flush any remaining active phrase in ASR (only in simulation mode)
  if (session.mode === 'simulation') {
    const remaining = await session.asr.flush(currentTimestampMs);
    if (remaining) {
      await transcriptRepository.createSegment({
        sessionId: session.sessionId,
        segmentIndex: session.segmentIndex++,
        text: remaining.text,
        startTimeMs: remaining.startMs,
        endTimeMs: remaining.endMs,
        confidence: remaining.confidence,
      });
    }
  }

  await sessionRepository.updateStatus(session.sessionId, 'COMPLETED', currentTimestampMs);
  return currentTimestampMs;
}

function sendJson(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}
