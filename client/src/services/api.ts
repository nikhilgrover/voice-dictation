import type { DictationSession } from '../types';

export const api = {
  async listSessions(): Promise<DictationSession[]> {
    const res = await fetch('/api/sessions');
    const data = await res.json();
    return data.sessions;
  },

  async getSession(id: string): Promise<DictationSession> {
    const res = await fetch(`/api/sessions/${id}`);
    const data = await res.json();
    return data.session;
  },

  async deleteSession(id: string): Promise<void> {
    await fetch(`/api/sessions/${id}`, { method: 'DELETE' });
  },

  getExportUrl(id: string, format: 'markdown' | 'txt' = 'markdown'): string {
    return `/api/sessions/${id}/export?format=${format}`;
  },
};
