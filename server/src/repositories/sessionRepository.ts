import { db } from '../db/database.js';
import { DictationSession, SessionStatus } from '../types/domain.js';
import { v7 as uuidv7 } from 'uuid';
import { sql } from 'kysely';

export const sessionRepository = {
  async createSession(params: {
    title?: string;
    sampleRate?: number;
  }): Promise<DictationSession> {
    const id = uuidv7();
    const title = params.title || `Dictation - ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const sampleRate = params.sampleRate || 16000;

    await db
      .insertInto('dictation_sessions')
      .values({
        id,
        title,
        sample_rate: sampleRate,
        status: 'RECORDING',
        duration_ms: 0,
      })
      .execute();

    return (await this.getById(id))!;
  },

  async getById(id: string): Promise<DictationSession | null> {
    const row = await db
      .selectFrom('dictation_sessions')
      .select([
        'id',
        'title',
        'sample_rate as sampleRate',
        'status',
        'duration_ms as durationMs',
        'created_at as createdAt',
        'updated_at as updatedAt',
      ])
      .where('id', '=', id)
      .executeTakeFirst();

    if (!row) return null;

    // Fetch segments
    const segments = await db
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
      .where('session_id', '=', id)
      .orderBy('segment_index', 'asc')
      .execute();

    return {
      id: row.id,
      title: row.title,
      sampleRate: row.sampleRate,
      status: row.status as SessionStatus,
      durationMs: row.durationMs,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      segments: segments.map((s) => ({
        ...s,
        isFinal: Boolean(s.isFinal),
      })),
    };
  },

  async listAll(): Promise<DictationSession[]> {
    const rows = await db
      .selectFrom('dictation_sessions')
      .select([
        'id',
        'title',
        'sample_rate as sampleRate',
        'status',
        'duration_ms as durationMs',
        'created_at as createdAt',
        'updated_at as updatedAt',
      ])
      .orderBy('created_at', 'desc')
      .execute();

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      sampleRate: r.sampleRate,
      status: r.status as SessionStatus,
      durationMs: r.durationMs,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  },

  async updateStatus(id: string, status: SessionStatus, durationMs?: number): Promise<void> {
    let updateQuery = db
      .updateTable('dictation_sessions')
      .set({
        status,
        updated_at: sql`datetime('now')`,
      })
      .where('id', '=', id);

    if (typeof durationMs === 'number') {
      updateQuery = updateQuery.set({ duration_ms: durationMs });
    }

    await updateQuery.execute();
  },

  async updateTitle(id: string, title: string): Promise<void> {
    await db
      .updateTable('dictation_sessions')
      .set({
        title,
        updated_at: sql`datetime('now')`,
      })
      .where('id', '=', id)
      .execute();
  },

  async deleteSession(id: string): Promise<void> {
    await db.deleteFrom('dictation_sessions').where('id', '=', id).execute();
  },
};
