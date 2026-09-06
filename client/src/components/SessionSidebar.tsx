import React from 'react';
import type { DictationSession } from '../types';
import { Clock, FileAudio, Trash2 } from 'lucide-react';

interface SessionSidebarProps {
  sessions: DictationSession[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  isRecording: boolean;
}

export const SessionSidebar: React.FC<SessionSidebarProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onDeleteSession,
  isRecording,
}) => {
  const formatDuration = (ms: number) => {
    const totalSecs = Math.floor(ms / 1000);
    const m = Math.floor(totalSecs / 60);
    const s = totalSecs % 60;
    return `${m}m ${s}s`;
  };

  return (
    <aside style={{
      width: '280px',
      backgroundColor: 'var(--bg-secondary)',
      borderRight: '1px solid var(--border-color)',
      display: 'flex',
      flexDirection: 'column',
      height: 'calc(100vh - 60px)',
    }}>
      <div style={{
        padding: '1rem',
        borderBottom: '1px solid var(--border-color)',
      }}>
        <h2 style={{
          fontSize: '0.8rem',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          color: 'var(--text-muted)',
        }}>
          Recorded Sessions ({sessions.length})
        </h2>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '0.5rem' }}>
        {sessions.length === 0 ? (
          <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            No saved sessions yet.<br />Start dictating above!
          </div>
        ) : (
          sessions.map((s) => {
            const isActive = s.id === activeSessionId;
            return (
              <div
                key={s.id}
                onClick={() => !isRecording && onSelectSession(s.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.75rem',
                  borderRadius: '8px',
                  backgroundColor: isActive ? 'var(--bg-tertiary)' : 'transparent',
                  cursor: isRecording ? 'not-allowed' : 'pointer',
                  marginBottom: '0.25rem',
                  opacity: isRecording && !isActive ? 0.5 : 1,
                  transition: 'background 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: 1 }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    backgroundColor: isActive ? 'rgba(59, 130, 246, 0.2)' : 'var(--bg-card)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: isActive ? '#38bdf8' : 'var(--text-muted)',
                    flexShrink: 0,
                  }}>
                    <FileAudio size={16} />
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{
                      fontWeight: isActive ? 600 : 500,
                      fontSize: '0.85rem',
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}>
                      {s.title}
                    </div>
                    <div style={{
                      fontSize: '0.7rem',
                      color: 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      marginTop: '0.15rem',
                    }}>
                      <Clock size={11} />
                      <span>{formatDuration(s.durationMs)}</span>
                      <span>•</span>
                      <span>{new Date(s.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>

                {!isRecording && (
                  <button
                    title="Delete session"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Delete session "${s.title}"?`)) {
                        onDeleteSession(s.id);
                      }
                    }}
                    style={{
                      color: 'var(--text-muted)',
                      padding: '0.35rem',
                      borderRadius: '4px',
                      marginLeft: '0.35rem',
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
