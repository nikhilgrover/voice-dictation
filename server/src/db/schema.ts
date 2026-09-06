import { Generated } from 'kysely';
import { SessionStatus } from '../types/domain.js';

export interface DictationSessionTable {
  id: string;
  title: string;
  sample_rate: number;
  status: SessionStatus;
  duration_ms: number;
  created_at: Generated<string>;
  updated_at: Generated<string>;
}

export interface TranscriptSegmentTable {
  id: string;
  session_id: string;
  segment_index: number;
  text: string;
  is_final: number; // 1 = true, 0 = false in SQLite
  start_time_ms: number;
  end_time_ms: number;
  confidence: number;
  created_at: Generated<string>;
}

export interface DatabaseSchema {
  dictation_sessions: DictationSessionTable;
  transcript_segments: TranscriptSegmentTable;
}
