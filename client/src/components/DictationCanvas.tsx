import React, { useRef, useEffect } from 'react';
import type { DictationSession, TranscriptSegment } from '../types';
import { WaveformVisualizer } from './WaveformVisualizer';
import { Copy, Download, FileText, Mic, Pause, Play, Square } from 'lucide-react';

interface DictationCanvasProps {
  session: DictationSession | null;
  segments: TranscriptSegment[];
  interimText: string;
  isRecording: boolean;
  isPaused: boolean;
  onStartRecording: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onStopRecording: () => void;
  onExport: (format: 'markdown' | 'txt') => void;
  getFrequencyData: () => Uint8Array;
}

export const DictationCanvas: React.FC<DictationCanvasProps> = ({
  session,
  segments,
  interimText,
  isRecording,
  isPaused,
  onStartRecording,
  onPauseRecording,
  onResumeRecording,
  onStopRecording,
  onExport,
  getFrequencyData,
}) => {
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = React.useState(false);

  // Auto-scroll when new segment or interim text arrives
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [segments.length, interimText]);

  const totalWords = segments.reduce((acc, s) => acc + s.text.split(/\s+/).filter(Boolean).length, 0)
    + (interimText ? interimText.split(/\s+/).filter(Boolean).length : 0);

  const handleCopy = () => {
    const fullText = segments.map((s) => s.text).join(' ') + (interimText ? ' ' + interimText : '');
    navigator.clipboard.writeText(fullText.trim());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      height: 'calc(100vh - 60px)',
      backgroundColor: 'var(--bg-primary)',
    }}>
      {/* Action Control Bar */}
      <div style={{
        padding: '0.75rem 1.5rem',
        backgroundColor: 'var(--bg-secondary)',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
      }}>
        {/* Left: Recording Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {!isRecording ? (
            <button
              onClick={onStartRecording}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                backgroundColor: 'var(--bg-accent)',
                color: '#fff',
                padding: '0.55rem 1.1rem',
                borderRadius: '8px',
                fontWeight: 600,
                fontSize: '0.88rem',
                boxShadow: '0 4px 6px -1px rgba(239, 68, 68, 0.3)',
              }}
            >
              <Mic size={16} />
              <span>Start Dictation</span>
            </button>
          ) : (
            <>
              {isPaused ? (
                <button
                  onClick={onResumeRecording}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    backgroundColor: '#10b981',
                    color: '#fff',
                    padding: '0.55rem 1rem',
                    borderRadius: '8px',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                  }}
                >
                  <Play size={15} />
                  <span>Resume</span>
                </button>
              ) : (
                <button
                  onClick={onPauseRecording}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    backgroundColor: 'var(--bg-tertiary)',
                    color: 'var(--text-primary)',
                    padding: '0.55rem 1rem',
                    borderRadius: '8px',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <Pause size={15} />
                  <span>Pause</span>
                </button>
              )}

              <button
                onClick={onStopRecording}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  backgroundColor: '#ef4444',
                  color: '#fff',
                  padding: '0.55rem 1rem',
                  borderRadius: '8px',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                }}
              >
                <Square size={15} />
                <span>Stop</span>
              </button>
            </>
          )}

          {/* Real-time Waveform Canvas */}
          <div style={{ width: '220px', marginLeft: '0.5rem' }}>
            <WaveformVisualizer isRecording={isRecording && !isPaused} getFrequencyData={getFrequencyData} />
          </div>
        </div>

        {/* Right: Export & Copy Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            onClick={handleCopy}
            disabled={segments.length === 0 && !interimText}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              backgroundColor: 'var(--bg-tertiary)',
              color: copied ? '#10b981' : 'var(--text-secondary)',
              padding: '0.45rem 0.75rem',
              borderRadius: '6px',
              fontSize: '0.8rem',
              fontWeight: 500,
              border: '1px solid var(--border-color)',
            }}
          >
            <Copy size={14} />
            <span>{copied ? 'Copied!' : 'Copy'}</span>
          </button>

          <button
            onClick={() => onExport('markdown')}
            disabled={!session || segments.length === 0}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              backgroundColor: 'var(--bg-tertiary)',
              color: 'var(--text-secondary)',
              padding: '0.45rem 0.75rem',
              borderRadius: '6px',
              fontSize: '0.8rem',
              fontWeight: 500,
              border: '1px solid var(--border-color)',
            }}
          >
            <Download size={14} />
            <span>Markdown</span>
          </button>

          <button
            onClick={() => onExport('txt')}
            disabled={!session || segments.length === 0}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              backgroundColor: 'var(--bg-tertiary)',
              color: 'var(--text-secondary)',
              padding: '0.45rem 0.75rem',
              borderRadius: '6px',
              fontSize: '0.8rem',
              fontWeight: 500,
              border: '1px solid var(--border-color)',
            }}
          >
            <FileText size={14} />
            <span>Text</span>
          </button>
        </div>
      </div>

      {/* Main Dictation Document Canvas */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '2.5rem 3.5rem',
        maxWidth: '960px',
        width: '100%',
        margin: '0 auto',
      }}>
        {/* Document Title Header */}
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{
            fontSize: '1.75rem',
            fontWeight: 700,
            color: 'var(--text-primary)',
            letterSpacing: '-0.02em',
          }}>
            {session?.title || 'Live Dictation Workspace'}
          </h2>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            {session ? `Recorded ${new Date(session.createdAt).toLocaleDateString()} • 16 kHz Mono PCM` : 'Ready to transcribe microphone audio in real time'}
          </div>
        </div>

        {/* Transcript Body: Dual-Layer (Committed Final + Live Interim) */}
        <div style={{
          fontSize: '1.2rem',
          lineHeight: '1.9',
          color: 'var(--text-primary)',
          wordBreak: 'break-word',
        }}>
          {segments.length === 0 && !interimText && (
            <div style={{
              color: 'var(--text-muted)',
              fontStyle: 'italic',
              padding: '3rem 0',
              textAlign: 'center',
            }}>
              {isRecording
                ? 'Speak into your microphone... audio is streaming in real-time.'
                : 'Click "Start Dictation" above and speak into your microphone.'}
            </div>
          )}

          {/* Render Committed Finalized Segments */}
          {segments.map((seg, idx) => (
            <span key={seg.id || idx} style={{ marginRight: '0.4rem' }}>
              <span
                title={`Confidence: ${(seg.confidence * 100).toFixed(0)}% • [${(seg.startTimeMs / 1000).toFixed(1)}s - ${(seg.endTimeMs / 1000).toFixed(1)}s]`}
                style={{
                  color: 'var(--text-primary)',
                  fontWeight: 400,
                  transition: 'color 0.2s ease',
                }}
              >
                {seg.text}
              </span>
            </span>
          ))}

          {/* Render Live Interim (Unstable) Hypothesis */}
          {Boolean(interimText) && (
            <span style={{
              color: '#38bdf8',
              fontStyle: 'italic',
              backgroundColor: 'rgba(56, 189, 248, 0.1)',
              padding: '0.1rem 0.35rem',
              borderRadius: '4px',
              marginLeft: '0.2rem',
              borderBottom: '2px dotted #38bdf8',
            }}>
              {interimText}
            </span>
          )}

          <div ref={transcriptEndRef} />
        </div>
      </div>

      {/* Bottom Status Bar */}
      <div style={{
        height: '36px',
        backgroundColor: 'var(--bg-secondary)',
        borderTop: '1px solid var(--border-color)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 1.5rem',
        fontSize: '0.75rem',
        color: 'var(--text-muted)',
      }}>
        <div>
          <span>{segments.length} segments committed</span>
          <span style={{ margin: '0 0.5rem' }}>•</span>
          <span>{totalWords} total words</span>
        </div>
        <div>
          <span>Streaming: 16-bit 16kHz PCM</span>
          <span style={{ margin: '0 0.5rem' }}>•</span>
          <span>Dual-Layer ASR Stabilization</span>
        </div>
      </div>
    </div>
  );
};
