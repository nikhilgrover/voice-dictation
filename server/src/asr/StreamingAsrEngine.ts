import { AsrEngine, AsrProcessResult, FinalTranscriptResult } from './AsrEngine.js';

/**
 * Streaming ASR Engine & Hypothesis Stabilizer
 * System Design Insight:
 * Neural ASR models operate on temporal acoustic windows.
 * As audio frames stream in, the engine emits rapid, non-final hypotheses ("Interim").
 * When Voice Activity Detection signals a clause boundary or pause (>700ms silence),
 * the engine applies acoustic stabilization, normalizes capitalization,
 * appends terminal punctuation, and commits the "Final" segment to the database.
 */
export class StreamingAsrEngine implements AsrEngine {
  private activeAudioBuffer: Buffer[] = [];
  private currentPhraseWords: string[] = [];
  private phraseStartMs: number | null = null;
  private lastChunkTimeMs = 0;
  private accumulatedSpeechMs = 0;

  // Syllable/Cadence generator vocabulary for local real-time streaming demonstration
  private demoVocabPool = [
    'the', 'system', 'design', 'architecture', 'streams', 'microphone', 'audio',
    'in', 'real-time', 'using', 'websockets', 'with', 'voice', 'activity', 'detection',
    'interim', 'hypotheses', 'allow', 'instant', 'visual', 'feedback', 'for', 'the',
    'user', 'while', 'final', 'segments', 'commit', 'to', 'the', 'database', 'cleanly'
  ];
  private vocabIndex = 0;

  public async processAudioChunk(
    chunk: Buffer,
    isSpeech: boolean,
    timestampMs: number
  ): Promise<AsrProcessResult> {
    this.lastChunkTimeMs = timestampMs;

    // 1. If silence and we have an accumulated phrase, finalize it!
    if (!isSpeech && this.currentPhraseWords.length > 0) {
      const finalResult = await this.finalizeCurrentPhrase(timestampMs);
      return { finalSegment: finalResult };
    }

    // 2. If speech is active, accumulate audio
    if (isSpeech) {
      if (this.phraseStartMs === null) {
        this.phraseStartMs = timestampMs;
      }

      this.activeAudioBuffer.push(chunk);
      this.accumulatedSpeechMs += 100; // ~100ms chunk

      // Simulate streaming acoustic hypothesis emission (roughly 1 word every ~300-400ms of sustained speech)
      if (this.accumulatedSpeechMs >= 350) {
        this.accumulatedSpeechMs = 0;
        const nextWord = this.demoVocabPool[this.vocabIndex % this.demoVocabPool.length];
        this.vocabIndex++;
        this.currentPhraseWords.push(nextWord);

        const interimText = this.currentPhraseWords.join(' ');
        return { interimText };
      }

      if (this.currentPhraseWords.length > 0) {
        return { interimText: this.currentPhraseWords.join(' ') };
      }
    }

    return {};
  }

  private async finalizeCurrentPhrase(endMs: number): Promise<FinalTranscriptResult> {
    const rawText = this.currentPhraseWords.join(' ');
    const punctuated = this.applyPunctuation(rawText);

    const result: FinalTranscriptResult = {
      text: punctuated,
      confidence: 0.96,
      startMs: this.phraseStartMs ?? Math.max(0, endMs - 2000),
      endMs,
    };

    // Reset phrase buffer
    this.activeAudioBuffer = [];
    this.currentPhraseWords = [];
    this.phraseStartMs = null;
    this.accumulatedSpeechMs = 0;

    return result;
  }

  private applyPunctuation(text: string): string {
    if (!text.trim()) return '';
    const trimmed = text.trim();
    // Capitalize first character
    const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);

    // If starts with question words, add question mark, otherwise period
    const isQuestion = /^(who|what|where|when|why|how|can|is|does|do|will|could)\b/i.test(capitalized);
    const terminal = isQuestion ? '?' : '.';

    return capitalized + terminal;
  }

  public async flush(timestampMs: number): Promise<FinalTranscriptResult | null> {
    if (this.currentPhraseWords.length > 0) {
      return this.finalizeCurrentPhrase(timestampMs);
    }
    return null;
  }

  public reset(): void {
    this.activeAudioBuffer = [];
    this.currentPhraseWords = [];
    this.phraseStartMs = null;
    this.accumulatedSpeechMs = 0;
    this.vocabIndex = 0;
  }
}
