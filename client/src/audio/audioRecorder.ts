/**
 * Web Audio API PCM Capture & Frequency Analyzer
 * System Design Insight:
 * Browsers capture hardware audio at 44.1kHz or 48kHz.
 * Initializing AudioContext({ sampleRate: 16000 }) triggers high-efficiency native downsampling.
 * We convert 32-bit Float samples [-1.0, 1.0] to 16-bit Signed Integers [-32768, 32767]
 * and stream binary chunks directly across the WebSocket.
 */

export class AudioRecorder {
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private onChunkCallback: ((chunk: ArrayBuffer) => void) | null = null;

  public async start(onChunk: (chunk: ArrayBuffer) => void): Promise<void> {
    this.onChunkCallback = onChunk;

    // Request mono audio with browser-level echo cancellation and noise suppression
    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    this.audioContext = new AudioContextClass({ sampleRate: 16000 });

    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }

    this.source = this.audioContext.createMediaStreamSource(this.mediaStream);

    // Analyser node for live waveform visualization
    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 128;
    this.analyser.smoothingTimeConstant = 0.6;

    // Buffer size 2048 samples at 16kHz = ~128ms per chunk
    this.processor = this.audioContext.createScriptProcessor(2048, 1, 1);

    this.processor.onaudioprocess = (e) => {
      if (!this.onChunkCallback) return;

      const inputData = e.inputBuffer.getChannelData(0);
      const int16Array = new Int16Array(inputData.length);

      // Convert 32-bit float to 16-bit signed PCM
      for (let i = 0; i < inputData.length; i++) {
        const s = Math.max(-1, Math.min(1, inputData[i]));
        int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }

      this.onChunkCallback(int16Array.buffer);
    };

    this.source.connect(this.analyser);
    this.analyser.connect(this.processor);
    this.processor.connect(this.audioContext.destination);
  }

  public getFrequencyData(): Uint8Array {
    if (!this.analyser) return new Uint8Array(0);
    const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(dataArray);
    return dataArray;
  }

  public stop(): void {
    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
      this.audioContext = null;
    }
    this.onChunkCallback = null;
  }
}
