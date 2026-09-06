export type SessionStatus = 'RECORDING' | 'PAUSED' | 'COMPLETED';

export interface DictationSession {
  id: string;
  title: string;
  sampleRate: number;
  status: SessionStatus;
  durationMs: number;
  createdAt: string;
  updatedAt: string;
  segments?: TranscriptSegment[];
}

export interface TranscriptSegment {
  id: string;
  sessionId: string;
  segmentIndex: number;
  text: string;
  isFinal: boolean;
  startTimeMs: number;
  endTimeMs: number;
  confidence: number;
  createdAt: string;
}

export interface VadStatus {
  isSpeech: boolean;
  energyDb: number;
  rms: number;
}
