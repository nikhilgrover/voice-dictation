import type { TranscriptSegment, VadStatus } from '../types';

type SessionStartedHandler = (payload: { sessionId: string; sampleRate: number; title: string; startTime: string }) => void;
type VadStatusHandler = (status: VadStatus) => void;
type InterimHandler = (payload: { sessionId: string; text: string; timestampMs: number }) => void;
type FinalHandler = (payload: { sessionId: string; segment: TranscriptSegment; sessionTitle?: string }) => void;
type SessionStateHandler = (payload: { sessionId: string; status: string; durationMs: number; totalSegments: number }) => void;

export class DictationSocket {
  private ws: WebSocket | null = null;
  private isConnected = false;

  private onSessionStartedCallbacks = new Set<SessionStartedHandler>();
  private onVadStatusCallbacks = new Set<VadStatusHandler>();
  private onInterimCallbacks = new Set<InterimHandler>();
  private onFinalCallbacks = new Set<FinalHandler>();
  private onSessionStateCallbacks = new Set<SessionStateHandler>();

  public connect(): Promise<void> {
    if (this.ws && this.isConnected) return Promise.resolve();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/ws`;

    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        console.log('[Voice WS] Connected to Gateway');
        this.isConnected = true;
        resolve();
      };

      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          this.handleIncoming(msg);
        } catch (e) {
          console.error('[Voice WS] Failed to parse message:', e);
        }
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        this.ws = null;
      };

      this.ws.onerror = (err) => {
        console.error('[Voice WS] Error:', err);
        reject(err);
      };
    });
  }

  private handleIncoming(msg: any): void {
    switch (msg.type) {
      case 'SESSION_STARTED':
        this.onSessionStartedCallbacks.forEach((cb) => cb(msg.payload));
        break;
      case 'VAD_STATUS':
        this.onVadStatusCallbacks.forEach((cb) => cb(msg.payload));
        break;
      case 'TRANSCRIPT_INTERIM':
        this.onInterimCallbacks.forEach((cb) => cb(msg.payload));
        break;
      case 'TRANSCRIPT_FINAL':
        this.onFinalCallbacks.forEach((cb) => cb(msg.payload));
        break;
      case 'SESSION_PAUSED':
      case 'SESSION_RESUMED':
      case 'SESSION_STOPPED':
        this.onSessionStateCallbacks.forEach((cb) => cb(msg.payload));
        break;
      case 'ERROR':
        console.error('[Voice Gateway Error]', msg.payload);
        break;
    }
  }

  public startSession(title?: string, sampleRate = 16000, mode: 'native' | 'simulation' = 'native'): void {
    this.sendJson({
      type: 'START_SESSION',
      payload: { title, sampleRate, mode },
    });
  }

  public commitSegment(
    sessionId: string,
    text: string,
    startTimeMs?: number,
    endTimeMs?: number,
    confidence = 0.98
  ): void {
    this.sendJson({
      type: 'COMMIT_SEGMENT',
      payload: { sessionId, text, startTimeMs, endTimeMs, confidence },
    });
  }

  public pauseSession(sessionId: string): void {
    this.sendJson({
      type: 'PAUSE_SESSION',
      payload: { sessionId },
    });
  }

  public resumeSession(sessionId: string): void {
    this.sendJson({
      type: 'RESUME_SESSION',
      payload: { sessionId },
    });
  }

  public stopSession(sessionId: string): void {
    this.sendJson({
      type: 'STOP_SESSION',
      payload: { sessionId },
    });
  }

  public switchMode(mode: 'native' | 'simulation'): void {
    this.sendJson({
      type: 'SWITCH_MODE',
      payload: { mode },
    });
  }

  public sendAudioChunk(chunk: ArrayBuffer): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(chunk);
    }
  }

  private sendJson(data: any): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  public onSessionStarted(cb: SessionStartedHandler): () => void {
    this.onSessionStartedCallbacks.add(cb);
    return () => this.onSessionStartedCallbacks.delete(cb);
  }

  public onVadStatus(cb: VadStatusHandler): () => void {
    this.onVadStatusCallbacks.add(cb);
    return () => this.onVadStatusCallbacks.delete(cb);
  }

  public onInterim(cb: InterimHandler): () => void {
    this.onInterimCallbacks.add(cb);
    return () => this.onInterimCallbacks.delete(cb);
  }

  public onFinal(cb: FinalHandler): () => void {
    this.onFinalCallbacks.add(cb);
    return () => this.onFinalCallbacks.delete(cb);
  }

  public onSessionState(cb: SessionStateHandler): () => void {
    this.onSessionStateCallbacks.add(cb);
    return () => this.onSessionStateCallbacks.delete(cb);
  }

  public disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
  }
}

export const dictationSocket = new DictationSocket();
