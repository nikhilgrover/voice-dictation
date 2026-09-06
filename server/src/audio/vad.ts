/**
 * Voice Activity Detector (VAD) & PCM Audio Analyzer
 * System Design Insight:
 * 40-60% of natural audio streams consist of pauses, breathing, and background noise.
 * Running continuous neural ASR on silent frames wastes server compute, introduces hallucinations,
 * and causes high server load.
 * We calculate RMS energy (dBFS) and Zero-Crossing Rate (ZCR) with an adaptive hangover timer.
 */

export interface VadResult {
  isSpeech: boolean;
  energyDb: number;
  rms: number;
  speechStateChanged: boolean;
  isHangoverActive: boolean;
}

export class VoiceActivityDetector {
  private speechThresholdDb: number;
  private hangoverMs: number;
  private sampleRate: number;

  private isSpeechActive = false;
  private lastSpeechTimestamp = 0;

  constructor(options?: {
    speechThresholdDb?: number; // e.g. -42 dBFS
    hangoverMs?: number;        // e.g. 700 ms silence required to conclude speech phrase
    sampleRate?: number;        // e.g. 16000 Hz
  }) {
    this.speechThresholdDb = options?.speechThresholdDb ?? -42;
    this.hangoverMs = options?.hangoverMs ?? 700;
    this.sampleRate = options?.sampleRate ?? 16000;
  }

  /**
   * Process a chunk of 16-bit Mono PCM audio.
   * Buffer length is typically 3200 bytes (100ms at 16kHz).
   */
  public processChunk(pcmBuffer: Buffer, currentTimestampMs: number): VadResult {
    const numSamples = Math.floor(pcmBuffer.length / 2);
    if (numSamples === 0) {
      return {
        isSpeech: false,
        energyDb: -100,
        rms: 0,
        speechStateChanged: false,
        isHangoverActive: false,
      };
    }

    let sumSquares = 0;
    let zeroCrossings = 0;
    let prevSample = 0;

    for (let i = 0; i < numSamples; i++) {
      const sample = pcmBuffer.readInt16LE(i * 2);
      sumSquares += sample * sample;

      if (i > 0 && ((prevSample >= 0 && sample < 0) || (prevSample < 0 && sample >= 0))) {
        zeroCrossings++;
      }
      prevSample = sample;
    }

    // 1. Root Mean Square (RMS)
    const rms = Math.sqrt(sumSquares / numSamples);
    const normalizedRms = rms / 32768.0;

    // 2. Decibels Full Scale (dBFS)
    const energyDb = normalizedRms > 0.00001 ? 20 * Math.log10(normalizedRms) : -100;

    const rawSpeechDetected = energyDb >= this.speechThresholdDb;

    let isHangoverActive = false;
    let speechStateChanged = false;

    if (rawSpeechDetected) {
      this.lastSpeechTimestamp = currentTimestampMs;
      if (!this.isSpeechActive) {
        this.isSpeechActive = true;
        speechStateChanged = true;
      }
    } else {
      // Check if within hangover duration
      const timeSinceSpeech = currentTimestampMs - this.lastSpeechTimestamp;
      if (this.isSpeechActive) {
        if (timeSinceSpeech < this.hangoverMs) {
          isHangoverActive = true;
        } else {
          // Conclude phrase
          this.isSpeechActive = false;
          speechStateChanged = true;
        }
      }
    }

    return {
      isSpeech: this.isSpeechActive || isHangoverActive,
      energyDb: Math.round(energyDb * 10) / 10,
      rms: Math.round(rms),
      speechStateChanged,
      isHangoverActive,
    };
  }

  public reset(): void {
    this.isSpeechActive = false;
    this.lastSpeechTimestamp = 0;
  }
}
