import React from 'react';
import type { VadStatus } from '../types';
import { MicOff, Plus, Radio } from 'lucide-react';

interface HeaderProps {
  isRecording: boolean;
  isPaused: boolean;
  vadStatus: VadStatus | null;
  durationSeconds: number;
  onNewSession: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isRecording,
  isPaused,
  vadStatus,
  durationSeconds,
  onNewSession,
}) => {
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const isSpeaking = isRecording && !isPaused && (vadStatus?.isSpeech ?? false);

  return (
    <header style={{
      height: '60px',
      backgroundColor: 'var(--bg-secondary)',
      borderBottom: '1px solid var(--border-color)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 1.5rem',
      userSelect: 'none',
      zIndex: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div style={{
          width: '34px',
          height: '34px',
          borderRadius: '8px',
          background: 'linear-gradient(135deg, #ef4444, #f97316)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
        }}>
          <Radio size={18} />
        </div>
        <div>
          <h1 style={{ fontSize: '1rem', fontWeight: 600, letterSpacing: '-0.01em' }}>
            PulseVoice <span style={{ fontSize: '0.75rem', fontWeight: 400, color: 'var(--text-muted)' }}>Speech-to-Text Lab</span>
          </h1>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
        {/* VAD Speech Activity Pill */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.78rem',
          padding: '0.3rem 0.75rem',
          borderRadius: '9999px',
          backgroundColor: isSpeaking
            ? 'rgba(16, 185, 129, 0.15)'
            : isRecording
            ? 'rgba(234, 179, 8, 0.15)'
            : 'rgba(107, 114, 128, 0.15)',
          color: isSpeaking ? '#10b981' : isRecording ? '#eab308' : '#9ca3af',
          border: `1px solid ${isSpeaking ? 'rgba(16, 185, 129, 0.3)' : isRecording ? 'rgba(234, 179, 8, 0.3)' : 'rgba(107, 114, 128, 0.3)'}`,
        }}>
          {isSpeaking ? (
            <>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#10b981' }} />
              <span style={{ fontWeight: 600 }}>Speaking ({vadStatus?.energyDb ?? 0} dB)</span>
            </>
          ) : isRecording ? (
            <>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#eab308' }} />
              <span>{isPaused ? 'Paused' : 'Listening (Silence)'}</span>
            </>
          ) : (
            <>
              <MicOff size={14} />
              <span>Mic Standby</span>
            </>
          )}
        </div>

        {/* Live Duration Timer */}
        {isRecording && (
          <div style={{
            fontSize: '0.9rem',
            fontFamily: 'monospace',
            fontWeight: 700,
            color: isPaused ? 'var(--text-muted)' : 'var(--text-primary)',
          }}>
            {formatTime(durationSeconds)}
          </div>
        )}

        {/* New Session Button */}
        <button
          onClick={onNewSession}
          disabled={isRecording}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            backgroundColor: isRecording ? 'var(--bg-tertiary)' : 'var(--bg-primary-accent)',
            color: isRecording ? 'var(--text-muted)' : '#fff',
            padding: '0.4rem 0.8rem',
            borderRadius: '6px',
            fontSize: '0.8rem',
            fontWeight: 500,
            cursor: isRecording ? 'not-allowed' : 'pointer',
          }}
        >
          <Plus size={15} />
          <span>New Session</span>
        </button>
      </div>
    </header>
  );
};
