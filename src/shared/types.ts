export type ID = string
export type Viseme = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'X'
export const VISEMES: Viseme[] = ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
export interface Cue { start: number; end: number; v: Viseme }

export type ViewName = 'front' | 'quarter' | 'side' | 'back'
export const VIEWS: ViewName[] = ['front', 'quarter', 'side', 'back']
export const VIEW_LABEL: Record<ViewName, string> = { front: 'Depan', quarter: '3/4', side: 'Samping', back: 'Belakang' }

export const BONES = ['hip', 'torso', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'] as const
export type Bone = (typeof BONES)[number]
export const PARENT: Record<Bone, Bone | null> = {
  hip: null, torso: 'hip', head: 'torso',
  armL: 'torso', foreL: 'armL', handL: 'foreL', armR: 'torso', foreR: 'armR', handR: 'foreR',
  legL: 'hip', shinL: 'legL', footL: 'shinL', legR: 'hip', shinR: 'legR', footR: 'shinR',
}
export const BONE_LABEL: Record<Bone, string> = {
  hip: 'Pinggul', torso: 'Badan', head: 'Kepala',
  armL: 'Lengan atas kiri', foreL: 'Lengan bawah kiri', handL: 'Tangan kiri',
  armR: 'Lengan atas kanan', foreR: 'Lengan bawah kanan', handR: 'Tangan kanan',
  legL: 'Paha kiri', shinL: 'Betis kiri', footL: 'Kaki kiri', legR: 'Paha kanan', shinR: 'Betis kanan', footR: 'Kaki kanan',
}
export const JOINTS = ['headTop', 'neck', 'hip', 'shoulderL', 'elbowL', 'wristL', 'handTipL', 'shoulderR', 'elbowR', 'wristR', 'handTipR', 'hipL', 'kneeL', 'ankleL', 'toeL', 'hipR', 'kneeR', 'ankleR', 'toeR'] as const
export type Joint = (typeof JOINTS)[number]
export const JOINT_LABEL: Record<Joint, string> = {
  headTop: 'Puncak kepala', neck: 'Leher', hip: 'Pinggul',
  shoulderL: 'Bahu kiri', elbowL: 'Siku kiri', wristL: 'Pergelangan kiri', handTipL: 'Ujung tangan kiri',
  shoulderR: 'Bahu kanan', elbowR: 'Siku kanan', wristR: 'Pergelangan kanan', handTipR: 'Ujung tangan kanan',
  hipL: 'Pangkal paha kiri', kneeL: 'Lutut kiri', ankleL: 'Mata kaki kiri', toeL: 'Ujung kaki kiri',
  hipR: 'Pangkal paha kanan', kneeR: 'Lutut kanan', ankleR: 'Mata kaki kanan', toeR: 'Ujung kaki kanan',
}
export const PIVOT: Record<Bone, Joint> = {
  hip: 'hip', torso: 'hip', head: 'neck', armL: 'shoulderL', foreL: 'elbowL', handL: 'wristL', armR: 'shoulderR', foreR: 'elbowR', handR: 'wristR',
  legL: 'hipL', shinL: 'kneeL', footL: 'ankleL', legR: 'hipR', shinR: 'kneeR', footR: 'ankleR',
}
export const TIP: Record<Bone, Joint> = {
  hip: 'hip', torso: 'neck', head: 'headTop', armL: 'elbowL', foreL: 'wristL', handL: 'handTipL', armR: 'elbowR', foreR: 'wristR', handR: 'handTipR',
  legL: 'kneeL', shinL: 'ankleL', footL: 'toeL', legR: 'kneeR', shinR: 'ankleR', footR: 'toeR',
}

export interface Pt { x: number; y: number }
export interface Asset { id: ID; name: string; kind: 'image' | 'audio' | 'part'; file: string; w: number; h: number; duration?: number; stock?: string; spin?: Spin[] } // stock: benda bawaan
/** Roda yang berputar mengikuti jarak tempuh, digambar di belakang gambarnya. x, y dari tengah gambar. */
export interface Spin { assetId: ID; x: number; y: number; r: number }

export interface Part { id: ID; bone: Bone; assetId: ID; x: number; y: number; w: number; h: number; z: number; shade?: number; hidden?: boolean }

export type EyeStyle = 'bulat' | 'anime' | 'lentik' | 'sipit' | 'titik'
export type BrowStyle = 'biasa' | 'tebal' | 'tipis' | 'tanpa'
export type MouthStyle = 'biasa' | 'bibir' | 'tipis'
export interface ArtBox { assetId: ID; x: number; y: number; w: number; h: number }
export interface Area { x: number; y: number; w: number; h: number }
export type MouthSlot = 'tutup' | 'A' | 'I' | 'U' | 'E' | 'O'
export const MOUTH_SLOTS: MouthSlot[] = ['tutup', 'A', 'I', 'U', 'E', 'O']
/** Satu gambar kepala dari lembar ekspresi, sudah sejajar dengan kepala wayang. name sama di semua sudut, jadi emosi tetap waktu sudut berganti. */
export interface FaceArt extends ArtBox { id: ID; name: string; use: 'penuh' | 'mata' | 'mulut'; eyes?: Area; mouth?: Area; blink?: ArtBox }
export interface FaceSet { on: boolean; base: ID; arts: FaceArt[]; say: Partial<Record<MouthSlot, ID>>; pad: number }

/** Wajah digambar aplikasi di atas kepala, jadi emosi dan lipsync jalan untuk semua tokoh. Kalau art menyala, kepalanya diganti gambar ekspresi. */
export interface FaceRig {
  eyeStyle?: EyeStyle; iris?: string; browStyle?: BrowStyle; mouthStyle?: MouthStyle; lip?: string
  clean?: ArtBox // potongan wajah yang mata, alis, dan mulut aslinya sudah dihapus
  art?: FaceSet
  show: boolean
  z: number
  eyes: Pt // titik tengah di antara dua mata
  gap: number // jarak antar mata
  eyeSize: number
  far: number // lebar mata sisi jauh, 0 = tidak terlihat
  squash: number // pemipihan karena menoleh
  mouth: Pt
  mouthSize: number
  cover: boolean // tutup mata dan mulut asli di gambar
  coverSize: number
  skin: string
  brow: string
}

export interface ViewRig {
  joints: Record<Joint, Pt>
  bind: Partial<Record<Bone, number>>
  parts: Part[]
  face: FaceRig
  src?: { assetId: ID; k: number; ox: number; oy: number } // gambar asal: satuan = (px - o) * k
}
export interface Character { id: ID; name: string; views: Partial<Record<ViewName, ViewRig>> }

export type Ease = 'smooth' | 'linear' | 'hold'
export interface KeyBase { f: number; ease?: Ease }
export interface TransformKey extends KeyBase { x: number; y: number; scale: number; rot: number; opacity: number }
/** s: panjang tulang yang terlihat (1 = utuh), untuk paha yang mengarah ke kamera. over: kaki yang digambar di depan badan. */
export interface PoseKey extends KeyBase { r: Partial<Record<Bone, number>>; hx: number; hy: number; s?: Partial<Record<Bone, number>>; over?: ('L' | 'R')[] }
export interface ViewKey extends KeyBase { view: ViewName; flip: boolean }
export type EmotionName = 'netral' | 'senang' | 'sedih' | 'marah' | 'takut' | 'kaget' | 'curiga' | 'jijik' | 'ngantuk' | 'tertawa' | 'menangis' | 'ngeri' | 'malu' | 'berpikir' | 'bingung' | 'sinis' | 'lega' | 'genit'
/** emo: nama emosi bawaan atau nama ekspresi buatan sendiri. eyes dan mouth: ambil mata atau mulut dari ekspresi lain. */
export interface EmotionKey extends KeyBase { emo: string; amount: number; gx: number; gy: number; eyes?: string; mouth?: string }
export interface MouthKey extends KeyBase { v: Viseme }
export interface CameraKey extends KeyBase { x: number; y: number; zoom: number; rot: number; shake: number }

export interface ActorLayer {
  id: ID; type: 'actor'; name: string; characterId: ID; hidden?: boolean; locked?: boolean
  autoBlink: boolean; autoIdle: boolean
  tracks: { transform: TransformKey[]; pose: PoseKey[]; view: ViewKey[]; emotion: EmotionKey[]; mouth: MouthKey[] }
}
/** Gambar yang menempel ke tokoh (who = characterId) dari frame from sampai to. Di luar itu diam di tempat terakhirnya. hand kosong = ikut badan. roll: putaran roda tambahan, derajat per detik. */
export interface Follow { who: ID; hand?: 'L' | 'R'; from: number; to?: number; roll?: number }
export interface ImageLayer {
  id: ID; type: 'image'; name: string; assetId: ID; hidden?: boolean; locked?: boolean; flip?: boolean; follow?: Follow; prop?: string // prop: dipasang oleh gerakan sebagai benda ini, tetap berlaku walau gambarnya diganti
  tracks: { transform: TransformKey[] }
}
export type Layer = ActorLayer | ImageLayer

/** in/out: bagian file yang dipakai, dalam detik. words: waktu mulai tiap kata (detik di file), untuk membagi naskah saat adegan dipotong. */
export interface AudioClip { id: ID; assetId: ID; name: string; start: number; gain: number; in?: number; out?: number; text?: string; words?: number[]; ends?: number[]; cues?: Cue[]; cueSource?: 'teks' | 'rhubarb' }
export const clipIn = (c: AudioClip) => c.in ?? 0
export const clipDur = (c: AudioClip, a?: Asset) => Math.max(0, Math.min(c.out ?? Infinity, a?.duration ?? 0) - clipIn(c))

export type FxKind = 'malam' | 'senter' | 'lampu' | 'kedip' | 'petir' | 'hujan' | 'kabut' | 'debu' | 'vinyet' | 'butiran'
/** Efek suasana. from/to dalam frame adegan; from boleh minus (lanjutan dari adegan sebelumnya), to kosong = sampai akhir adegan. */
export interface Fx {
  id: ID; kind: FxKind; from: number; to?: number; fade: number // fade: muncul dan hilang, dalam detik
  late?: boolean // potongan dari efek yang tadinya muncul di tengah adegan, jadi masih perlu muncul pelan
  amount: number; speed?: number; size?: number; color?: string
  who?: ID; hand?: 'L' | 'R' // senter: tokoh (characterId) yang memegangnya
  x?: number; y?: number; tx?: number; ty?: number // lampu dan senter tanpa pemegang: posisi dan arah sorot
}
/** w: frame mulai tiap kata, untuk mewarnai kata yang sedang diucapkan. */
export interface Sub { id: ID; a: number; b: number; text: string; w?: number[] }
export interface SubStyle { look: 'tepi' | 'kotak'; size: number; y: number; color: string; mark: string | null; font: string; cut: 'kalimat' | 'pendek' | 'kata'; upper: boolean }

export interface Scene {
  id: ID; name: string; length: number
  layers: Layer[] // urutan gambar: belakang ke depan
  audio: AudioClip[]
  camera: CameraKey[]
  fx?: Fx[]
  subs?: Sub[] // urut waktu
}

export interface Project {
  version: 1
  name: string; fps: number; width: number; height: number; background: string
  assets: Asset[]
  characters: Character[]
  scenes: Scene[]
  subStyle?: SubStyle
}

export type TrackName = 'transform' | 'pose' | 'view' | 'emotion' | 'mouth' | 'camera'
export const uid = () => Math.random().toString(36).slice(2, 10)
