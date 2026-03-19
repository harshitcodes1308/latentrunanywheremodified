/**
 * 🔒 PRIVACY NOTICE
 * All speech processing runs locally on device using RunAnywhere SDK.
 * Audio is processed in memory and transcribed locally.
 * No audio data is sent to external servers.
 */

import { NativeModules, Platform, PermissionsAndroid } from 'react-native';
import { RunAnywhere } from '@runanywhere/core';
import { VAD } from '@runanywhere/onnx';

const { NativeAudioModule } = NativeModules;

// ============================================================================
// VAD CONFIGURATION
// ============================================================================

const VAD_CONFIG = {
  silenceDurationMs: 800,     // wait 800ms of silence before cutting
  minSpeechDurationMs: 300,   // ignore chunks shorter than 300ms (noise)
  sensitivity: 0.6,
};

// ============================================================================
// STT MODEL STATUS HELPERS
// NOTE: Model loading is handled by ModelService.downloadAndLoadSTT() in App.tsx
// ============================================================================

/**
 * Check if STT model is ready (async check with RunAnywhere SDK)
 */
export const checkSTTModelReady = async (): Promise<boolean> => {
  try {
    // First check if a model is actually loaded in the ONNX backend
    const isLoaded = await RunAnywhere.isSTTModelLoaded();
    if (isLoaded) {
      console.log('[SpeechService] ✅ STT model is loaded (isSTTModelLoaded=true)');
      return true;
    }

    // Fallback: check if model has a local path (downloaded but maybe not loaded)
    const modelInfo = await RunAnywhere.getModelInfo('sherpa-onnx-whisper-base.en');
    const hasLocalPath = !!modelInfo?.localPath;
    console.log('[SpeechService] STT model check: isLoaded=false, hasLocalPath=', hasLocalPath);
    
    if (hasLocalPath) {
      // Model is downloaded but not loaded - try to load it
      console.log('[SpeechService] 🔄 Model downloaded but not loaded, attempting to load...');
      try {
        await RunAnywhere.loadSTTModel(modelInfo!.localPath!, 'whisper');
        console.log('[SpeechService] ✅ STT model loaded successfully');
        return true;
      } catch (loadError) {
        console.error('[SpeechService] ❌ Failed to load STT model:', loadError);
        return false;
      }
    }

    return false;
  } catch (error) {
    console.log('[SpeechService] STT model check failed:', error);
    return false;
  }
};

export interface TranscriptionCallback {
  (text: string, timestamp: number): void;
}

export interface AudioLevelCallback {
  (level: number): void;
}

/**
 * SpeechService - Handles audio recording and speech-to-text
 * 
 * Uses Silero VAD (Voice Activity Detection) to intelligently segment audio
 * instead of blind 5-second chunking. VAD ensures:
 * - Only speech segments are sent to Whisper (no silence waste)
 * - Sentences aren't cut mid-word
 * - Battery is conserved by avoiding inference on silence
 */
export class SpeechService {
  private isRecording: boolean = false;
  private recordingPath: string | null = null;
  private recordingStartTime: number = 0;
  private audioLevelInterval: NodeJS.Timeout | null = null;
  private transcriptionCallback: TranscriptionCallback | null = null;
  private audioLevelCallback: AudioLevelCallback | null = null;
  private vadInitialized: boolean = false;

  /**
   * Request microphone permission (Android only)
   */
  async requestPermission(): Promise<boolean> {
    if (Platform.OS !== 'android') {
      console.log('[SpeechService] ✅ Platform is iOS, permission auto-granted');
      return true;
    }

    try {
      console.log('[SpeechService] 🎤 Requesting RECORD_AUDIO permission...');

      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
          title: 'Microphone Permission',
          message: 'Latent needs access to your microphone to transcribe speech.',
          buttonNeutral: 'Ask Me Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        }
      );

      const isGranted = granted === PermissionsAndroid.RESULTS.GRANTED;
      console.log(`[SpeechService] ${isGranted ? '✅' : '❌'} Permission ${granted}`);

      return isGranted;
    } catch (error) {
      console.error('[SpeechService] ❌ Permission error:', error);
      return false;
    }
  }

  /**
   * Start recording audio with VAD-driven chunking
   */
  async startRecording(
    onTranscription: TranscriptionCallback,
    onAudioLevel?: AudioLevelCallback
  ): Promise<boolean> {
    try {
      console.log('[SpeechService] 🎙️ startRecording() called');

      // Check native module
      if (!NativeAudioModule) {
        console.error('[SpeechService] ❌ NativeAudioModule not available');
        return false;
      }
      console.log('[SpeechService] ✅ NativeAudioModule available');

      // Request permission
      const hasPermission = await this.requestPermission();
      if (!hasPermission) {
        console.error('[SpeechService] ❌ Microphone permission denied');
        return false;
      }
      console.log('[SpeechService] ✅ Microphone permission granted');

      // Initialize VAD
      await this.initializeVAD();

      // Start native recording
      console.log('[SpeechService] 📼 Starting native recording...');
      const result = await NativeAudioModule.startRecording();

      this.isRecording = true;
      this.recordingPath = result.path;
      this.recordingStartTime = Date.now();
      this.transcriptionCallback = onTranscription;
      this.audioLevelCallback = onAudioLevel || null;

      console.log('[SpeechService] ✅ Recording started');
      console.log('[SpeechService] 📁 Recording path:', result.path);
      console.log('[SpeechService] ⏰ Recording start time:', this.recordingStartTime);

      // Start audio level polling + VAD frame feeding
      this.startAudioLevelPolling();
      console.log('[SpeechService] 🎚️ Audio level polling + VAD frame feeding started');

      // Start VAD pipeline (replaces old 5-second interval)
      this.startVADPipeline();
      console.log('[SpeechService] 🧠 VAD pipeline started');

      return true;
    } catch (error) {
      console.error('[SpeechService] ❌ Error starting recording:', error);
      this.isRecording = false;
      return false;
    }
  }

  /**
   * Stop recording and transcribe
   */
  async stopRecording(): Promise<string | null> {
    try {
      if (!this.isRecording || !NativeAudioModule) {
        return null;
      }

      // Stop audio level polling
      this.stopAudioLevelPolling();

      // Stop VAD pipeline
      this.stopVADPipeline();

      // Stop native recording
      console.log('[SpeechService] Stopping recording...');
      const result = await NativeAudioModule.stopRecording();

      this.isRecording = false;
      const audioPath = result.path || this.recordingPath;

      if (!audioPath) {
        console.error('[SpeechService] No audio path available');
        return null;
      }

      // Transcribe the audio
      console.log('[SpeechService] Transcribing audio...');
      const transcription = await this.transcribeAudio(audioPath);

      // Clean up
      this.recordingPath = null;
      this.transcriptionCallback = null;
      this.audioLevelCallback = null;

      return transcription;
    } catch (error) {
      console.error('[SpeechService] Error stopping recording:', error);
      this.isRecording = false;
      return null;
    }
  }

  /**
   * Cancel recording without transcribing
   */
  async cancelRecording(): Promise<void> {
    try {
      if (!this.isRecording || !NativeAudioModule) {
        return;
      }

      // Stop audio level polling
      this.stopAudioLevelPolling();

      // Stop VAD pipeline
      this.stopVADPipeline();

      // Cancel native recording
      await NativeAudioModule.cancelRecording();

      this.isRecording = false;
      this.recordingPath = null;
      this.transcriptionCallback = null;
      this.audioLevelCallback = null;

      console.log('[SpeechService] Recording cancelled');
    } catch (error) {
      console.error('[SpeechService] Error cancelling recording:', error);
      this.isRecording = false;
    }
  }

  // ============================================================================
  // VAD PIPELINE
  // ============================================================================

  /**
   * Initialize Silero VAD with configuration
   */
  private async initializeVAD(): Promise<void> {
    if (this.vadInitialized) {
      console.log('[SpeechService] ✅ VAD already initialized');
      return;
    }

    try {
      console.log('[SpeechService] 🧠 Initializing Silero VAD...');
      await VAD.configure({
        silenceDurationMs: VAD_CONFIG.silenceDurationMs,
        minSpeechDurationMs: VAD_CONFIG.minSpeechDurationMs,
        sensitivity: VAD_CONFIG.sensitivity,
      });
      this.vadInitialized = true;
      console.log('[SpeechService] ✅ VAD initialized with config:', VAD_CONFIG);
    } catch (error) {
      console.error('[SpeechService] ❌ VAD initialization failed:', error);
      throw error;
    }
  }

  /**
   * Start the VAD pipeline — listens for speech start/end events
   * and triggers transcription on speech end
   */
  private startVADPipeline(): void {
    console.log('[SpeechService] 🧠 Starting VAD event listeners...');

    // Listen for speech end — this is where we get the speech segment
    VAD.onSpeechEnd(async (audioBuffer: { path: string; durationMs: number }) => {
      if (!this.isRecording) return;

      try {
        const { path: segmentPath, durationMs } = audioBuffer;
        console.log(`[SpeechService] 🗣️ VAD speech ended — segment: ${durationMs}ms`);

        if (!segmentPath) {
          console.log('[SpeechService] ⚠️ No audio segment path from VAD');
          return;
        }

        // Transcribe the VAD-segmented audio
        await this.transcribeAudio(segmentPath);
      } catch (error) {
        console.log('[SpeechService] ⚠️ VAD speech end processing error:', error);
      }
    });

    // Listen for speech start (logging only)
    VAD.onSpeechStart(() => {
      if (!this.isRecording) return;
      console.log('[SpeechService] 🗣️ VAD detected speech start');
    });
  }

  /**
   * Stop the VAD pipeline
   */
  private stopVADPipeline(): void {
    try {
      VAD.removeAllListeners();
      console.log('[SpeechService] 🧠 VAD pipeline stopped');
    } catch (error) {
      console.log('[SpeechService] ⚠️ Error stopping VAD pipeline:', error);
    }
  }

  // ============================================================================
  // TRANSCRIPTION
  // ============================================================================

  /**
   * Transcribe audio file using RunAnywhere STT
   */
  private async transcribeAudio(audioPath: string): Promise<string | null> {
    try {
      console.log('[SpeechService] 🎯 transcribeAudio() called');
      console.log('[SpeechService] 📁 Audio path:', audioPath);

      // Check if STT model is ready
      const modelReady = await checkSTTModelReady();
      if (!modelReady) {
        console.error('[SpeechService] ❌ STT model not ready');
        throw new Error('STT model not loaded. Please ensure the model is downloaded.');
      }

      console.log('[SpeechService] ✅ STT model ready');

      // Use the provided exact domain prompt bias string
      const DOMAIN_PROMPT = "This conversation includes words like salary, fresher, offer, budget, negotiation, interview, compensation, package, client, proposal, anchor, objection, startup, candidate.";
      console.log("[STT] Using domain prompt bias.");

      // Use RunAnywhere.transcribeFile() API for file-based transcription
      console.log('[SpeechService] 🤖 Running STT inference on file...');
      const result = await RunAnywhere.transcribeFile(audioPath, {
        initialPrompt: DOMAIN_PROMPT
      } as any);

      const transcription = result.text || '';
      console.log('[SpeechService] ✅ Transcription complete');
      console.log('[SpeechService] 📝 Text length:', transcription.length, 'chars');
      console.log('[SpeechService] 📝 Text:', transcription);

      if (transcription.trim().length > 0) {
        // Sanitize whisper STT tokens that appear during silence
        const sanitized = transcription
          .replace(/\[BLANK_AUDIO\]/g, '')
          .replace(/\[ Pause \]/gi, '')
          .replace(/\(Pause\)/gi, '')
          .trim();

        if (sanitized.length > 0) {
          console.log('[SpeechService] ✅ Transcription result:', sanitized);
          // Call callback with transcription
          if (this.transcriptionCallback) {
            console.log('[SpeechService] 📤 Calling transcription callback');
            this.transcriptionCallback(sanitized, Date.now());
          } else {
            console.log('[SpeechService] ⚠️ No transcription callback registered');
          }
        } else {
          console.log('[SpeechService] ⚠️ Transcription was only silence/pause tokens');
        }
      } else {
        console.log('[SpeechService] ⚠️ Empty transcription result');
      }

      return transcription;
    } catch (error) {
      console.error('[SpeechService] ❌ Transcription error:', error);
      return null;
    }
  }

  // ============================================================================
  // AUDIO LEVEL POLLING + VAD FRAME FEEDING
  // ============================================================================

  /**
   * Start polling audio levels and feeding frames to VAD
   */
  private startAudioLevelPolling(): void {
    let sampleCount = 0;

    this.audioLevelInterval = setInterval(async () => {
      try {
        if (!NativeAudioModule || !this.isRecording) {
          return;
        }

        const levelResult = await NativeAudioModule.getAudioLevel();
        const level = levelResult.level || 0;

        // Log first 3 samples for debugging
        if (sampleCount < 3) {
          console.log(`[SpeechService] 🎚️ Audio level sample ${sampleCount + 1}:`, level);
          sampleCount++;
        } else if (sampleCount === 3) {
          console.log('[SpeechService] 🎚️ Audio level polling working (further logs suppressed)');
          sampleCount++;
        }

        if (this.audioLevelCallback) {
          this.audioLevelCallback(level);
        }

        // Feed audio frame data to VAD for speech detection
        try {
          const frameData = await NativeAudioModule.getRecentAudioFrame();
          if (frameData && frameData.samples) {
            await VAD.processFrame(frameData.samples);
          }
        } catch (vadError) {
          // VAD frame processing errors are non-fatal — just skip this frame
        }
      } catch (error) {
        // Ignore polling errors
      }
    }, 100); // Poll every 100ms
  }

  /**
   * Stop polling audio levels
   */
  private stopAudioLevelPolling(): void {
    if (this.audioLevelInterval) {
      clearInterval(this.audioLevelInterval);
      this.audioLevelInterval = null;
    }
  }

  // ============================================================================
  // STATUS HELPERS
  // ============================================================================

  /**
   * Get recording status
   */
  getIsRecording(): boolean {
    return this.isRecording;
  }

  /**
   * Get recording duration in milliseconds
   */
  getRecordingDuration(): number {
    if (!this.isRecording) {
      return 0;
    }
    return Date.now() - this.recordingStartTime;
  }

  /**
   * Cleanup on service destruction
   */
  cleanup(): void {
    this.stopAudioLevelPolling();
    this.stopVADPipeline();
    if (this.isRecording) {
      this.cancelRecording();
    }
  }
}

// Export singleton instance
export const speechService = new SpeechService();
