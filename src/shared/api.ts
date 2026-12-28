import type { Cue, Project } from './types'
export interface ProjectInfo { dir: string; name: string; modified: number }
export interface OpenProject { dir: string; project: Project; recovered?: boolean }
export interface ImportedFile { file: string; name: string; duration?: number }
export interface ExportClip { file: string; start: number; gain: number; in: number; dur: number } // semua dalam detik
export interface ExportOpts { out: string; w: number; h: number; fps: number; frames: number; clips: ExportClip[]; quality: 'cepat' | 'bagus'; nv12?: boolean; srt?: string } // srt: isi file subtitle, ditulis di sebelah videonya
export interface Api {
  listProjects(): Promise<ProjectInfo[]>
  createProject(p: Project): Promise<OpenProject>
  openProject(dir?: string): Promise<OpenProject | null>
  saveProject(json: string): Promise<void>
  importFiles(kind: 'image' | 'audio', paths?: string[]): Promise<ImportedFile[]>
  writeAsset(name: string, data: Uint8Array | string): Promise<string>
  peaks(file: string): Promise<{ rate: number; data: Uint8Array }>
  lipsync(file: string, text?: string, from?: number, to?: number): Promise<{ cues: Cue[]; source: 'teks' | 'rhubarb'; words?: { start: number; end: number }[] }>
  chooseExport(name: string): Promise<string | null>
  exportStart(o: ExportOpts): Promise<{ encoder: string }>
  exportFrame(data: Uint8Array): Promise<void>
  exportFinish(): Promise<{ size: number }>
  exportCancel(): Promise<void>
  showFile(path: string): Promise<void>
  loadMotions(): Promise<string>
  saveMotions(json: string): Promise<void>
  pathOf(f: File): string
}
declare global { interface Window { api: Api } }
