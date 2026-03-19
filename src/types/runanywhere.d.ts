/**
 * Ambient module declarations for RunAnywhere SDK packages.
 *
 * The SDK packages point their `types` field to source `.ts` files that have
 * internal compilation errors (missing imports, dynamic-import TS flag, etc.).
 * These ambient declarations provide proper type information for the APIs
 * actually used by this project, bypassing the broken source types.
 *
 * Also includes stubs for optional dependencies (react-native-svg).
 */

// =============================================================================
// @runanywhere/core
// =============================================================================

declare module '@runanywhere/core' {

  // --- Enums ---

  export enum SDKEnvironment {
    Development = 'development',
    Staging = 'staging',
    Production = 'production',
  }

  export enum ModelCategory {
    Language = 'language',
    SpeechRecognition = 'speech-recognition',
    SpeechSynthesis = 'speech-synthesis',
    Vision = 'vision',
    ImageGeneration = 'image-generation',
    Multimodal = 'multimodal',
    Audio = 'audio',
  }

  export enum LLMFramework {
    CoreML = 'CoreML',
    TensorFlowLite = 'TFLite',
    MLX = 'MLX',
    SwiftTransformers = 'SwiftTransformers',
    ONNX = 'ONNX',
    ExecuTorch = 'ExecuTorch',
    LlamaCpp = 'LlamaCpp',
    FoundationModels = 'FoundationModels',
    PicoLLM = 'PicoLLM',
    MLC = 'MLC',
    MediaPipe = 'MediaPipe',
    WhisperKit = 'WhisperKit',
    OpenAIWhisper = 'OpenAIWhisper',
    SystemTTS = 'SystemTTS',
    PiperTTS = 'PiperTTS',
  }

  export enum ConfigurationSource {
    Remote = 'remote',
    Local = 'local',
    Builtin = 'builtin',
  }

  export enum ModelFormat {
    GGUF = 'gguf',
    GGML = 'ggml',
    ONNX = 'onnx',
    MLModel = 'mlmodel',
    MLPackage = 'mlpackage',
    TFLite = 'tflite',
    SafeTensors = 'safetensors',
    Bin = 'bin',
    Zip = 'zip',
    Folder = 'folder',
    Proprietary = 'proprietary',
    Unknown = 'unknown',
  }

  // --- Types ---

  export interface ModelInfo {
    id: string;
    name: string;
    category: ModelCategory;
    format: ModelFormat;
    downloadURL?: string;
    localPath?: string;
    downloadSize?: number;
    memoryRequired?: number;
    compatibleFrameworks: LLMFramework[];
    preferredFramework: LLMFramework;
    supportsThinking: boolean;
    metadata: { tags: string[] };
    source: ConfigurationSource;
    createdAt: string;
    updatedAt: string;
    syncPending: boolean;
    usageCount: number;
    isDownloaded: boolean;
    isAvailable: boolean;
  }

  export interface SDKInitOptions {
    apiKey?: string;
    baseURL?: string;
    environment?: SDKEnvironment;
    supabaseURL?: string;
    supabaseKey?: string;
  }

  export interface DownloadProgress {
    bytesWritten: number;
    contentLength: number;
    progress: number;
  }

  export type ProgressCallback = (progress: DownloadProgress) => void;

  export interface STTOptions {
    initialPrompt?: string;
    [key: string]: any;
  }

  export interface TranscriptionResult {
    text: string;
    [key: string]: any;
  }

  export interface GenerationResult {
    text: string;
    [key: string]: any;
  }

  export interface ToolDefinition {
    name: string;
    description: string;
    parameters: Record<string, { type: string; description?: string }>;
  }

  export interface ToolCallResult {
    toolCalls: Array<{
      name: string;
      arguments: Record<string, any>;
    }>;
  }

  // --- RunAnywhere SDK Object ---

  export const RunAnywhere: {
    // SDK Lifecycle
    initialize(options: SDKInitOptions): Promise<void>;
    destroy(): Promise<void>;
    reset(): Promise<void>;
    isInitialized(): Promise<boolean>;
    readonly isSDKInitialized: boolean;
    readonly areServicesReady: boolean;
    readonly currentEnvironment: SDKEnvironment | null;
    readonly version: string;

    // Text Generation (LLM)
    loadModel(path: string, options?: any): Promise<void>;
    isModelLoaded(): Promise<boolean>;
    unloadModel(): Promise<void>;
    chat(prompt: string, options?: { systemPrompt?: string }): Promise<GenerationResult>;
    generate(prompt: string, options?: any): Promise<GenerationResult>;
    generateStream(prompt: string, options?: any): AsyncIterable<string>;
    cancelGeneration(): void;

    // Streaming Chat (for counter-strategies)
    chatStream(prompt: string, options?: { systemPrompt?: string }): AsyncIterable<string>;

    // Tool Calling
    registerTool(tool: any): void;
    unregisterTool(name: string): void;
    getRegisteredTools(): any[];
    clearTools(): void;
    parseToolCall(text: string): any;
    executeTool(name: string, args: any): Promise<any>;
    formatToolsForPrompt(tools: any[]): string;
    formatToolsForPromptAsync(tools: any[]): Promise<string>;
    generateWithTools(prompt: string, tools: any[], options?: any): Promise<any>;
    continueWithToolResult(result: any): Promise<any>;
    chatWithTools(prompt: string, tools: ToolDefinition[], options?: { systemPrompt?: string }): Promise<ToolCallResult>;

    // Speech-to-Text
    loadSTTModel(path: string, type?: string): Promise<void>;
    isSTTModelLoaded(): Promise<boolean>;
    unloadSTTModel(): Promise<void>;
    transcribe(audio: any, options?: STTOptions): Promise<TranscriptionResult>;
    transcribeSimple(audio: any): Promise<string>;
    transcribeBuffer(buffer: any, options?: STTOptions): Promise<TranscriptionResult>;
    transcribeStream(options?: any): any;
    transcribeFile(path: string, options?: STTOptions): Promise<TranscriptionResult>;

    // Text-to-Speech
    loadTTSModel(path: string, options?: any): Promise<void>;
    loadTTSVoice(voice: string): Promise<void>;
    unloadTTSVoice(voice: string): Promise<void>;
    isTTSModelLoaded(): Promise<boolean>;
    isTTSVoiceLoaded(voice: string): Promise<boolean>;
    unloadTTSModel(): Promise<void>;
    synthesize(text: string, options?: any): Promise<any>;
    synthesizeStream(text: string, options?: any): AsyncIterable<any>;
    speak(text: string, options?: any): Promise<void>;
    isSpeaking(): Promise<boolean>;
    stopSpeaking(): Promise<void>;
    availableTTSVoices(): Promise<string[]>;
    stopSynthesis(): Promise<void>;

    // VAD
    initializeVAD(options?: any): Promise<void>;
    isVADReady(): Promise<boolean>;
    loadVADModel(path?: string): Promise<void>;
    isVADModelLoaded(): Promise<boolean>;
    unloadVADModel(): Promise<void>;
    detectSpeech(audio: any): Promise<any>;
    processVAD(frame: any): Promise<any>;
    startVAD(): Promise<void>;
    stopVAD(): Promise<void>;
    resetVAD(): Promise<void>;
    setVADSpeechActivityCallback(cb: (event: any) => void): void;
    setVADAudioBufferCallback(cb: (buffer: any) => void): void;
    cleanupVAD(): Promise<void>;
    getVADState(): Promise<any>;

    // Model Registry
    getAvailableModels(): Promise<ModelInfo[]>;
    getModelInfo(modelId: string): Promise<ModelInfo | null>;
    getModelPath(modelId: string): Promise<string | null>;
    isModelDownloaded(modelId: string): Promise<boolean>;
    downloadModel(modelId: string, onProgress?: ProgressCallback): Promise<string>;
    cancelDownload(modelId: string): void;
    deleteModel(modelId: string): Promise<void>;
    registerModel(model: ModelInfo): Promise<void>;
    getDownloadedModels(): Promise<string[]>;

    // Storage
    getStorageInfo(): Promise<any>;
    clearCache(): Promise<void>;
    cleanTempFiles(): Promise<boolean>;

    // Auth
    getUserId(): Promise<string>;
    getOrganizationId(): Promise<string>;
    isAuthenticated(): Promise<boolean>;
    isDeviceRegistered(): Promise<boolean>;
    readonly deviceId: string;
    getDeviceId(): Promise<string>;

    // Events
    events: any;

    // Audio
    Audio: {
      requestPermission(): Promise<boolean>;
      startRecording(options?: any): Promise<any>;
      stopRecording(): Promise<any>;
      cancelRecording(): Promise<void>;
      playAudio(path: string, options?: any): Promise<void>;
      stopPlayback(): Promise<void>;
      pausePlayback(): Promise<void>;
      resumePlayback(): Promise<void>;
      createWavFromPCMFloat32(samples: Float32Array, sampleRate: number): Promise<string>;
      cleanup(): Promise<void>;
      formatDuration(ms: number): string;
      SAMPLE_RATE: number;
      TTS_SAMPLE_RATE: number;
    };

    // Utilities
    getLastError(): Promise<string>;
    getBackendInfo(): Promise<Record<string, unknown>>;
    getVersion(): Promise<string>;
    getCapabilities(): Promise<string[]>;
    setLogLevel(level: any): void;

    // Structured Output
    generateStructured(prompt: string, schema: any, options?: any): Promise<any>;
    generateStructuredStream(prompt: string, schema: any, options?: any): AsyncIterable<any>;
    extractEntities(text: string, entities: string[], options?: any): Promise<any>;
    classify(text: string, categories: string[], options?: any): Promise<any>;

    // Conversation
    conversation(): any;
  };

  // --- Services ---

  export const ModelRegistry: {
    initialize(): Promise<void>;
    registerModel(model: ModelInfo): Promise<void>;
    getModel(id: string): Promise<ModelInfo | null>;
    [key: string]: any;
  };

  export const FileSystem: {
    isAvailable(): boolean;
    getDocumentsDirectory(): string;
    modelExists(modelId: string, framework: string): Promise<boolean>;
    getModelPath(modelId: string, framework: string): Promise<string>;
    [key: string]: any;
  };

  export const DownloadService: {
    [key: string]: any;
  };

  export const SDKLogger: new (category: string) => {
    info(msg: string): void;
    debug(msg: string): void;
    warning(msg: string): void;
    error(msg: string): void;
  };

  // Re-export everything else as any
  export const SDKConstants: { version: string; [key: string]: any };
  export const ServiceContainer: { shared: any };
  export const ServiceRegistry: any;
  export const HTTPService: { shared: any };
  export const EventBus: any;
}

// =============================================================================
// @runanywhere/onnx
// =============================================================================

declare module '@runanywhere/onnx' {

  export enum ModelArtifactType {
    SingleFile = 'singleFile',
    TarGzArchive = 'tarGzArchive',
    TarBz2Archive = 'tarBz2Archive',
    ZipArchive = 'zipArchive',
  }

  export interface ONNXModelOptions {
    id?: string;
    name: string;
    url: string;
    modality: import('@runanywhere/core').ModelCategory;
    artifactType?: ModelArtifactType;
    memoryRequirement?: number;
  }

  export const ONNX: {
    moduleId: string;
    moduleName: string;
    register(): void;
    addModel(options: ONNXModelOptions): Promise<any>;
  };

  // --- VAD (Silero Voice Activity Detection) ---

  export interface VADConfig {
    silenceDurationMs: number;
    minSpeechDurationMs: number;
    sensitivity: number;
  }

  export interface VADSpeechEndEvent {
    path: string;
    durationMs: number;
  }

  export const VAD: {
    configure(config: VADConfig): Promise<void>;
    processFrame(samples: Float32Array | number[]): Promise<void>;
    onSpeechStart(callback: () => void): void;
    onSpeechEnd(callback: (audioBuffer: VADSpeechEndEvent) => void): void;
    removeAllListeners(): void;
  };

  export const ONNXProvider: {
    register(): void;
  };
}

// =============================================================================
// @runanywhere/llamacpp
// =============================================================================

declare module '@runanywhere/llamacpp' {
  export const LlamaCPP: {
    moduleId: string;
    moduleName: string;
    register(): void;
    addModel(options: any): Promise<any>;
  };

  export const LlamaCppProvider: {
    register(): void;
  };
}

// =============================================================================
// react-native-svg (optional dependency, may not have types installed)
// =============================================================================

declare module 'react-native-svg' {
  import { Component } from 'react';
  import { ViewProps } from 'react-native';

  export interface SvgProps extends ViewProps {
    width?: number | string;
    height?: number | string;
    viewBox?: string;
    fill?: string;
    stroke?: string;
  }

  export class Svg extends Component<SvgProps> {}
  export class Circle extends Component<any> {}
  export class Rect extends Component<any> {}
  export class Path extends Component<any> {}
  export class Line extends Component<any> {}
  export class G extends Component<any> {}
  export class Text extends Component<any> {}
  export class Defs extends Component<any> {}
  export class LinearGradient extends Component<any> {}
  export class Stop extends Component<any> {}
  export class ClipPath extends Component<any> {}

  export default Svg;
}
