import { db } from '../db/database.js';
import { TranscriptSegment } from '../types/domain.js';
import { v7 as uuidv7 } from 'uuid';
import { sql } from 'kysely';

export const transcriptRepository = {
  async createSegment(params: {
    sessionId: string;
    segmentIndex: number;
    text: string;
    startTimeMs: number;
    endTimeMs: number;
    confidence?: number;
  }): Promise<TranscriptSegment> {
    const id = uuidv7();

    await db
      .insertInto('transcript_segments')
      .values({
        id,
        session_id: params.sessionId,
        segment_index: params.segmentIndex,
        text: params.text,
        is_final: 1,
        start_time_ms: params.startTimeMs,
        end_time_ms: params.endTimeMs,
        confidence: params.confidence ?? 0.98,
      })
      .execute();

    const row = await db
      .selectFrom('transcript_segments')
      .select([
        'id',
        'session_id as sessionId',
        'segment_index as segmentIndex',
        'text',
        'is_final as isFinal',
        'start_time_ms as startTimeMs',
        'end_time_ms as endTimeMs',
        'confidence',
        'created_at as createdAt',
      ])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();

    return {
      ...row,
      isFinal: Boolean(row.isFinal),
    };
  },

  async getBySessionId(sessionId: string): Promise<TranscriptSegment[]> {
    const rows = await db
      .selectFrom('transcript_segments')
      .select([
        'id',
        'session_id as sessionId',
        'segment_index as segmentIndex',
        'text',
        'is_final as isFinal',
        'start_time_ms as startTimeMs',
        'end_time_ms as endTimeMs',
        'confidence',
        'created_at as createdAt',
      ])
      .where('session_id', '=', sessionId)
      .orderBy('segment_index', 'asc')
      .execute();

    return rows.map((r) => ({
      ...r,
      isFinal: Boolean(r.isFinal),
    }));
  },

  async getNextSegmentIndex(sessionId: string): Promise<number> {
    const row = await db
      .selectFrom('transcript_segments')
      .select(sql<number>`COALESCE(MAX(segment_index), -1) + 1`.as('nextIndex'))
      .where('session_id', '=', sessionId)
      .executeTakeFirst();

    return Number(row?.nextIndex ?? 0);
  },

  async formatAsMarkdown(sessionId: string, sessionTitle: string, createdAt: string): Promise<string> {
    const segments = await this.getBySessionId(sessionId);

    let md = `# ${sessionTitle}\n\n`;
    md += `*Recorded on: ${new Date(createdAt).toLocaleString()}*\n\n`;
    md += `## Transcript\n\n`;

    if (segments.length === 0) {
      md += `*(No transcription recorded)*\n`;
      return md;
    }

    for (const seg of segments) {
      const startSec = (seg.startTimeMs / 1000).toFixed(1);
      const endSec = (seg.endTimeMs / 1000).toFixed(1);
      md += `**[${startSec}s - ${endSec}s]** ${seg.text}\n\n`;
    }

    return md;
  },

  async formatAsPlainText(sessionId: string): Promise<string> {
    const segments = await this.getBySessionId(sessionId);
    return segments.map((s) => s.text).join(' ');
  },
};
