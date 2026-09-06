import React, { useState, useEffect, useRef } from 'react';
import type { DictationSession, TranscriptSegment, VadStatus } from './types';
import { api } from './services/api';
import { dictationSocket } from './services/dictationSocket';
import { AudioRecorder } from './audio/audioRecorder';
import { nativeSpeechRecognizer } from './audio/speechRecognition';
import { Header } from './components/Header';
import { SessionSidebar } from './components/SessionSidebar';
import { DictationCanvas } from './components/DictationCanvas';

export const App: React.FC = () => {
  const [sessions, setSessions] = useState<DictationSession[]>([]);
  const [activeSession, setActiveSession] = useState<DictationSession | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [interimText, setInterimText] = useState<string>('');
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [vadStatus, setVadStatus] = useState<VadStatus | null>(null);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [engineMode, setEngineMode] = useState<'native' | 'simulation'>(
    nativeSpeechRecognizer.isSupported() ? 'native' : 'simulation'
  );
  const [engineNotice, setEngineNotice] = useState<string | null>(null);

  const audioRecorderRef = useRef<AudioRecorder>(new AudioRecorder());
  const timerRef = useRef<number | null>(null);
  const sessionStartTimeRef = useRef<number>(0);
  const currentSessionIdRef = useRef<string | null>(null);

  // 1. Initial Load: Fetch past sessions
  const refreshSessions = async () => {
    try {
      const list = await api.listSessions();
      setSessions(list);
      if (list.length > 0 && !activeSession && !isRecording) {
        const full = await api.getSession(list[0].id);
        setActiveSession(full);
        setSegments(full.segments || []);
      }
    } catch (e) {
      console.error('Failed to load sessions:', e);
    }
  };

  useEffect(() => {
    refreshSessions();
  }, []);

  // 2. Setup WebSocket Listeners
  useEffect(() => {
    const unbindStarted = dictationSocket.onSessionStarted((payload) => {
      currentSessionIdRef.current = payload.sessionId;
      sessionStartTimeRef.current = Date.now();

      setActiveSession({
        id: payload.sessionId,
        title: payload.title,
        sampleRate: payload.sampleRate,
        status: 'RECORDING',
        durationMs: 0,
        createdAt: payload.startTime,
        updatedAt: payload.startTime,
      });
      setSegments([]);
      setInterimText('');
    });

    const unbindVad = dictationSocket.onVadStatus((status) => {
      setVadStatus(status);
    });

    const unbindInterim = dictationSocket.onInterim((payload) => {
      // In simulation mode, backend emits interim hypotheses
      setInterimText(payload.text);
    });

    const unbindFinal = dictationSocket.onFinal((payload) => {
      setSegments((prev) => [...prev, payload.segment]);
      setInterimText(''); // Clear interim hypothesis once stabilized
      if (payload.sessionTitle) {
        setActiveSession((prev) => (prev ? { ...prev, title: payload.sessionTitle! } : null));
        setSessions((prev) =>
          prev.map((s) => (s.id === payload.sessionId ? { ...s, title: payload.sessionTitle! } : s))
        );
      }
    });

    const unbindState = dictationSocket.onSessionState((payload) => {
      if (payload.status === 'COMPLETED') {
        nativeSpeechRecognizer.stop();
        currentSessionIdRef.current = null;
        setIsRecording(false);
        setIsPaused(false);
        setInterimText('');
        refreshSessions();
      }
    });

    return () => {
      unbindStarted();
      unbindVad();
      unbindInterim();
      unbindFinal();
      unbindState();
      nativeSpeechRecognizer.stop();
      dictationSocket.disconnect();
    };
  }, []);

  // Duration Timer
  useEffect(() => {
    if (isRecording && !isPaused) {
      timerRef.current = window.setInterval(() => {
        setDurationSeconds((s) => s + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording, isPaused]);

  // Start Dictation
  const handleStartRecording = async () => {
    setEngineNotice(null);
    setDurationSeconds(0);
    setIsRecording(true);
    setIsPaused(false);
    setInterimText('');
    setSegments([]);

    // Start native speech recognition synchronously within user gesture
    if (engineMode === 'native' && nativeSpeechRecognizer.isSupported()) {
      nativeSpeechRecognizer.start({
        onInterim: (text) => {
          setInterimText(text);
        },
        onFinal: (text) => {
          if (!text.trim()) return;
          const activeId = currentSessionIdRef.current;
          if (activeId) {
            const now = Date.now();
            const endMs = now - (sessionStartTimeRef.current || now);
            const startMs = Math.max(0, endMs - 2500);
            dictationSocket.commitSegment(activeId, text, startMs, endMs);
            setInterimText('');
          }
        },
        onError: (err) => {
          console.warn('[Native Speech Recognition Error]', err);
          setEngineNotice(
            `Web Speech API notice: "${err}". Automatically falling back to Acoustic Cadence Engine so dictation continues.`
          );
          setEngineMode('simulation');
          dictationSocket.switchMode('simulation');
        },
        onEnd: () => {},
      });
    }

    try {
      await dictationSocket.connect();
      dictationSocket.startSession(undefined, 16000, engineMode);

      // Start capturing 16kHz PCM audio for backend VAD & waveform
      await audioRecorderRef.current.start((pcmChunk) => {
        dictationSocket.sendAudioChunk(pcmChunk);
      });
    } catch (err: any) {
      console.error('Failed to start microphone recording:', err);
      alert('Microphone permission denied or audio device unavailable.');
      setIsRecording(false);
      nativeSpeechRecognizer.stop();
    }
  };

  const handlePauseRecording = () => {
    if (!activeSession) return;
    setIsPaused(true);
    nativeSpeechRecognizer.stop();
    dictationSocket.pauseSession(activeSession.id);
  };

  const handleResumeRecording = () => {
    if (!activeSession) return;
    setIsPaused(false);
    dictationSocket.resumeSession(activeSession.id);

    if (engineMode === 'native' && nativeSpeechRecognizer.isSupported()) {
      nativeSpeechRecognizer.start({
        onInterim: (text) => setInterimText(text),
        onFinal: (text) => {
          if (!text.trim()) return;
          const activeId = currentSessionIdRef.current;
          if (activeId) {
            const now = Date.now();
            const endMs = now - (sessionStartTimeRef.current || now);
            const startMs = Math.max(0, endMs - 2500);
            dictationSocket.commitSegment(activeId, text, startMs, endMs);
            setInterimText('');
          }
        },
        onError: (err) => {
          setEngineNotice(`Web Speech API notice: "${err}". Switched to Acoustic Cadence Engine.`);
          setEngineMode('simulation');
          dictationSocket.switchMode('simulation');
        },
        onEnd: () => {},
      });
    }
  };

  const handleStopRecording = () => {
    if (!activeSession) return;
    nativeSpeechRecognizer.stop();
    audioRecorderRef.current.stop();
    dictationSocket.stopSession(activeSession.id);
    currentSessionIdRef.current = null;
    setIsRecording(false);
    setIsPaused(false);
  };

  const handleToggleEngineMode = (newMode: 'native' | 'simulation') => {
    setEngineMode(newMode);
    setEngineNotice(null);
    if (isRecording) {
      if (newMode === 'simulation') {
        nativeSpeechRecognizer.stop();
        dictationSocket.switchMode('simulation');
      } else {
        if (nativeSpeechRecognizer.isSupported()) {
          nativeSpeechRecognizer.start({
            onInterim: (text) => setInterimText(text),
            onFinal: (text) => {
              if (!text.trim()) return;
              const activeId = currentSessionIdRef.current;
              if (activeId) {
                const now = Date.now();
                const endMs = now - (sessionStartTimeRef.current || now);
                const startMs = Math.max(0, endMs - 2500);
                dictationSocket.commitSegment(activeId, text, startMs, endMs);
                setInterimText('');
              }
            },
            onError: (err) => {
              setEngineNotice(`Web Speech API notice: "${err}". Switched to Acoustic Cadence Engine.`);
              setEngineMode('simulation');
              dictationSocket.switchMode('simulation');
            },
            onEnd: () => {},
          });
          dictationSocket.switchMode('native');
        } else {
          setEngineNotice('Web Speech API is not supported in this browser.');
        }
      }
    }
  };

  const handleSelectSession = async (id: string) => {
    try {
      const full = await api.getSession(id);
      setActiveSession(full);
      setSegments(full.segments || []);
      setInterimText('');
    } catch (e) {
      console.error('Failed to load session:', e);
    }
  };

  const handleDeleteSession = async (id: string) => {
    await api.deleteSession(id);
    if (activeSession?.id === id) {
      setActiveSession(null);
      setSegments([]);
    }
    refreshSessions();
  };

  const handleNewSession = () => {
    setActiveSession(null);
    setSegments([]);
    setInterimText('');
    setDurationSeconds(0);
  };

  const handleExport = (format: 'markdown' | 'txt') => {
    if (!activeSession) return;
    const url = api.getExportUrl(activeSession.id, format);
    window.open(url, '_blank');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <Header
        isRecording={isRecording}
        isPaused={isPaused}
        vadStatus={vadStatus}
        durationSeconds={durationSeconds}
        onNewSession={handleNewSession}
      />

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <SessionSidebar
          sessions={sessions}
          activeSessionId={activeSession?.id || null}
          onSelectSession={handleSelectSession}
          onDeleteSession={handleDeleteSession}
          isRecording={isRecording}
        />

        <DictationCanvas
          session={activeSession}
          segments={segments}
          interimText={interimText}
          isRecording={isRecording}
          isPaused={isPaused}
          engineMode={engineMode}
          engineNotice={engineNotice}
          onToggleEngineMode={handleToggleEngineMode}
          onClearNotice={() => setEngineNotice(null)}
          onStartRecording={handleStartRecording}
          onPauseRecording={handlePauseRecording}
          onResumeRecording={handleResumeRecording}
          onStopRecording={handleStopRecording}
          onExport={handleExport}
          getFrequencyData={() => audioRecorderRef.current.getFrequencyData()}
        />
      </div>
    </div>
  );
};

export default App;
