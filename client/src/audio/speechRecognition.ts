/**
 * Native Browser Speech Recognition Engine
 * System Design Insight:
 * Browsers (Chrome, Safari, Edge) feature hardware-accelerated on-device/edge speech recognition
 * (via Apple Neural Engine on macOS/iOS or Google Speech API in Chrome).
 * This delivers ultra-low latency (<100ms) real-time transcription without requiring
 * heavy GPU drivers or remote cloud API costs.
 */

export interface SpeechRecognitionCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (error: string) => void;
  onEnd: () => void;
}

export class NativeSpeechRecognizer {
  private recognition: any = null;
  private isListening = false;
  private shouldKeepListening = false;
  private callbacks: SpeechRecognitionCallbacks | null = null;

  constructor() {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.lang = 'en-US';
      this.recognition.maxAlternatives = 1;

      this.recognition.onstart = () => {
        this.isListening = true;
        console.log('[Native Speech] Listening started.');
      };

      this.recognition.onresult = (event: any) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            this.callbacks?.onFinal(transcript.trim());
          } else {
            interim += transcript;
          }
        }

        if (interim) {
          this.callbacks?.onInterim(interim.trim());
        }
      };

      this.recognition.onerror = (event: any) => {
        if (event.error === 'no-speech') return;
        console.warn('[Native Speech Error]', event.error);
        this.callbacks?.onError(event.error);
      };

      this.recognition.onend = () => {
        this.isListening = false;
        if (this.shouldKeepListening) {
          try {
            this.recognition.start();
          } catch {
            // Ignore if already active or pending
          }
        } else {
          this.callbacks?.onEnd();
        }
      };
    } else {
      console.warn('[SpeechRecognition] Native Web Speech API not supported in this browser.');
    }
  }

  public isSupported(): boolean {
    return this.recognition !== null;
  }

  public start(callbacks: SpeechRecognitionCallbacks): void {
    if (!this.recognition) {
      callbacks.onError('Web Speech API is not supported in this browser. Please use Chrome, Safari, or Edge.');
      return;
    }

    this.callbacks = callbacks;
    this.shouldKeepListening = true;

    if (this.isListening) return;

    try {
      this.recognition.start();
    } catch (e: any) {
      console.warn('[Native Speech] Start notice:', e?.message || e);
    }
  }

  public stop(): void {
    this.shouldKeepListening = false;
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    this.isListening = false;
  }
}

export const nativeSpeechRecognizer = new NativeSpeechRecognizer();
