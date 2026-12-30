// Shared by both studios and their visualization panels.
export interface Song {
  id: string; // Using URL or a generated ID for uniqueness
  name: string;
  url: string;
  source: 'default' | 'user';
}

export interface Features {
  // Existing Features
  mfccMeans?: number[];
  mfccStdDevs?: number[];
  energy?: number;
  entropy?: number;
  key?: string;
  keyScale?: string;
  keyStrength?: number;
  dynamicComplexity?: number;
  loudness?: number; // Note: This 'loudness' is from DynamicComplexity
  rms?: number;
  tuningFrequency?: number;
  bpm?: number; // From RhythmExtractor2013 (degara)
  bpmSlow?: number; // From RhythmExtractor2013 (multifeature)
  rhythmConfidence?: number; // From RhythmExtractor2013

  // --- NEW Full Signal Features ---
  onsetRate?: number;
  danceability?: number;
  intensity?: number; // Categorical (-1, 0, 1)

  // --- NEW Frame-Based Aggregated Features ---
  spectralCentroidTimeMean?: number;
  spectralCentroidTimeStdDev?: number;
  spectralComplexityMean?: number;
  spectralComplexityStdDev?: number;
  spectralContrastMeans?: number[];
  spectralContrastStdDevs?: number[];
  inharmonicityMean?: number;
  inharmonicityStdDev?: number;
  dissonanceMean?: number;
  dissonanceStdDev?: number;
  melBandsMeans?: number[];
  melBandsStdDevs?: number[];
  pitchSalienceMean?: number;
  pitchSalienceStdDev?: number;

  // --- NEW Frame-Based Scalar Features ---
  spectralFluxMean?: number;
  spectralFluxStdDev?: number;

  // Optional Error fields (can be useful for debugging)
  mfccError?: string;
  energyError?: string;
  entropyError?: string;
  keyError?: string;
  dynamicComplexityError?: string;
  rmsError?: string;
  tuningFrequencyError?: string;
  rhythmError?: string;
  rhythmSlowError?: string;
  onsetRateError?: string;
  danceabilityError?: string;
  intensityError?: string;
  spectralCentroidTimeError?: string;
  spectralComplexityError?: string;
  spectralContrastError?: string;
  inharmonicityError?: string;
  dissonanceError?: string;
  melBandsError?: string;
  pitchSalienceError?: string;
  spectralFluxError?: string;
}

// Type for feature processing status
export type FeatureStatus = 'idle' | 'processing' | 'complete' | 'error';

// Type for K-Means assignments
export interface KmeansAssignments {
    [songId: string]: number; // Map songId to cluster index
}
