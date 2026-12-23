export type Filter = { name: string; extensions: string[] }
export type OpenedFile = { filePath: string; dataBase64: string; ext: string }
export type RecentFile = { path: string; name: string; openedAt: number }
/** Actions triggered from the native macOS application menu. */
export type MenuCommand = 'new' | 'open' | 'save' | 'save-as' | 'print' | 'about' | 'check-updates'
export interface UpdatePrefs {
  autoCheck: boolean
  lastCheckedAt: number
  ignoredVersion: string
}
export type UpdateCheckResult = { currentVersion: string; checkedAt: number } & (
  | { status: 'skipped'; latestVersion?: string }
  | { status: 'error'; message: string }
  // latestVersion is absent when the repository has no published release yet.
  | { status: 'up-to-date'; latestVersion?: string; releaseUrl: string }
  | {
      status: 'update-available'
      latestVersion: string
      releaseUrl: string
      downloadUrl: string
      downloadLabel: string
      notes: string
    }
)
export type AiProvider = 'deepseek' | 'qwen' | 'openai' | 'kimi' | 'ollama' | 'custom'
export type AiChatRole = 'system' | 'user'
export interface AiChatMessage {
  role: AiChatRole
  content: string
}
export interface AiConfigInput {
  provider: AiProvider
  baseUrl: string
  model: string
  /** Omit / leave undefined to keep an already stored key. */
  apiKey?: string
  /** Explicitly remove the stored key. */
  clearApiKey?: boolean
}
/** Secret-free view of the AI configuration that is safe to hand to the renderer. */
export interface AiPublicConfig {
  provider: AiProvider
  baseUrl: string
  model: string
  hasApiKey: boolean
  apiKeyMasked: string
}
export interface AiTestResult {
  ok: boolean
  message: string
  latencyMs?: number
}
export interface AiChatResult {
  content: string
  model: string
}
export interface DesktopAPI {
  getUpdatePrefs(): Promise<UpdatePrefs>
  setUpdatePrefs(patch: Partial<UpdatePrefs>): Promise<UpdatePrefs>
  checkForUpdates(options?: { manual?: boolean }): Promise<UpdateCheckResult>
  openFileDialog(): Promise<OpenedFile | null>
  readFileByPath(filePath: string): Promise<OpenedFile>
  readDroppedFile(file: File): Promise<OpenedFile>
  saveFile(filePath: string, dataBase64: string): Promise<string | null>
  saveFileAs(defaultName: string, dataBase64: string, filters: Filter[]): Promise<string | null>
  /**
   * Save a note/attachment binary. Shows a native save dialog that allows any safe
   * (non-executable) attachment extension the user confirms, then writes atomically.
   */
  saveBinaryFile(defaultName: string, dataBase64: string): Promise<string | null>
  setWindowTitle(title: string): void
  setFullScreen(flag: boolean): Promise<boolean>
  /** Print a validated PNG data URL through a hidden disposable window. */
  printImage(dataUrl: string, title: string): Promise<boolean>
  openLink(url: string): void
  readRecovery(): Promise<string | null>
  writeRecovery(json: string): Promise<void>
  clearRecovery(): Promise<void>
  /** Raw JSON of "我的模板" saved under the app's userData directory. */
  readCustomTemplates(): Promise<string | null>
  /** Atomically replace the custom-template document (16 MB guard, serialised). */
  writeCustomTemplates(json: string): Promise<void>
  getRecentFiles(): Promise<RecentFile[]>
  addRecentFile(path: string): Promise<RecentFile[]>
  removeRecentFile(path: string): Promise<RecentFile[]>
  clearRecentFiles(): Promise<void>
  openRecentFile(path: string): Promise<OpenedFile>
  /** Return (and clear) the file a cold command-line launch asked to open. */
  consumeLaunchFile(): Promise<OpenedFile | null>
  /** Whether the first-run Quick-Start Tutorial has been dismissed (userData/onboarding.json). */
  getOnboardingSeen(): Promise<boolean>
  /** Atomically persist the dismissed flag to userData/onboarding.json. */
  setOnboardingSeen(seen: boolean): Promise<void>
  /** Listen for files handed over by a second instance or macOS open-file. */
  confirmCloseWindow(): void
  onCloseRequest(listener: () => void): () => void
  onOpenFile(listener: (file: OpenedFile) => void): () => void
  /** Listen for File-menu commands sent by the native macOS application menu. */
  onMenuCommand(listener: (command: MenuCommand) => void): () => void
  /** AI assistant configuration — the API key never crosses this bridge in plaintext. */
  getAiConfig(): Promise<AiPublicConfig>
  saveAiConfig(input: AiConfigInput): Promise<AiPublicConfig>
  testAiConnection(override?: AiConfigInput): Promise<AiTestResult>
  runAiChat(messages: AiChatMessage[], override?: AiConfigInput): Promise<AiChatResult>
}
