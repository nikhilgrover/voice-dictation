export interface FinalTranscriptResult {
  text: string;
  confidence: number;
  startMs: number;
  endMs: number;
}

export interface AsrProcessResult {
  interimText?: string;
  finalSegment?: FinalTranscriptResult;
}

export interface AsrEngine {
  processAudioChunk(
    chunk: Buffer,
    isSpeech: boolean,
    timestampMs: number
  ): Promise<AsrProcessResult>;
  flush(timestampMs: number): Promise<FinalTranscriptResult | null>;
  reset(): void;
}
