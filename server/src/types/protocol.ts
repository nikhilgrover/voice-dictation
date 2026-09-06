import { SessionStatus, TranscriptSegment } from './domain.js';

// ============================
// Client -> Server Protocol
// ============================

export type ClientControlMessageType =
  | 'START_SESSION'
  | 'PAUSE_SESSION'
  | 'RESUME_SESSION'
  | 'STOP_SESSION';

export interface StartSessionMessage {
  type: 'START_SESSION';
  payload?: {
    title?: string;
    sampleRate?: number; // Defaults to 16000
  };
}

export interface PauseSessionMessage {
  type: 'PAUSE_SESSION';
  payload: {
    sessionId: string;
  };
}

export interface ResumeSessionMessage {
  type: 'RESUME_SESSION';
  payload: {
    sessionId: string;
  };
}

export interface StopSessionMessage {
  type: 'STOP_SESSION';
  payload: {
    sessionId: string;
  };
}

export type ClientControlMessage =
  | StartSessionMessage
  | PauseSessionMessage
  | ResumeSessionMessage
  | StopSessionMessage;

// ============================
// Server -> Client Protocol
// ============================

export type ServerMessageType =
  | 'SESSION_STARTED'
  | 'VAD_STATUS'
  | 'TRANSCRIPT_INTERIM'
  | 'TRANSCRIPT_FINAL'
  | 'SESSION_PAUSED'
  | 'SESSION_RESUMED'
  | 'SESSION_STOPPED'
  | 'ERROR';

export interface SessionStartedServerMessage {
  type: 'SESSION_STARTED';
  payload: {
    sessionId: string;
    sampleRate: number;
    title: string;
    startTime: string;
  };
}

export interface VadStatusServerMessage {
  type: 'VAD_STATUS';
  payload: {
    isSpeech: boolean;
    energyDb: number;
    rms: number;
  };
}

export interface TranscriptInterimServerMessage {
  type: 'TRANSCRIPT_INTERIM';
  payload: {
    sessionId: string;
    text: string;
    timestampMs: number;
  };
}

export interface TranscriptFinalServerMessage {
  type: 'TRANSCRIPT_FINAL';
  payload: {
    sessionId: string;
    segment: TranscriptSegment;
  };
}

export interface SessionStateServerMessage {
  type: 'SESSION_PAUSED' | 'SESSION_RESUMED' | 'SESSION_STOPPED';
  payload: {
    sessionId: string;
    status: SessionStatus;
    durationMs: number;
    totalSegments: number;
  };
}

export interface ErrorServerMessage {
  type: 'ERROR';
  payload: {
    code: string;
    message: string;
  };
}

export type ServerMessage =
  | SessionStartedServerMessage
  | VadStatusServerMessage
  | TranscriptInterimServerMessage
  | TranscriptFinalServerMessage
  | SessionStateServerMessage
  | ErrorServerMessage;
