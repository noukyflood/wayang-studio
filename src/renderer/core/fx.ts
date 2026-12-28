import type { ActorLayer, Fx, FxKind, Project, Pt, Scene } from '../../shared/types'
import { evalPose, evalTransform, evalView, resolveView } from './eval'
import { hexColor, type GL } from './gl'
import { angle, apply, chain, clamp, invert, matScale, rotate, translate, type Mat } from './math'
import { actorMatrix, boneMatrices, pivotPos, tipPos } from './rig'

type Param = { k: 'amount' | 'speed' | 'size'; label: string; min: number; max: number; pct?: boolean }
const amt = (label = 'Kuat'): Param => ({ k: 'amount', label, min: 0, max: 1, pct: true })
export const FX: Record<FxKind, { label: string; hint: string; params: Param[]; color?: string; def: Partial<Fx> }> = {
  malam: { label: 'Malam', hint: 'Menggelapkan seluruh gambar. Senter dan lampu membuatnya terang lagi.', params: [amt('Gelap')], color: 'Warna gelap', def: { amount: 0.8, color: '#1b2748' } },
  senter: { label: 'Senter', hint: 'Sorotnya mengikuti arah tangan yang memegang.', params: [amt('Terang'), { k: 'size', label: 'Lebar sorot', min: 8, max: 45 }, { k: 'speed', label: 'Jangkauan', min: 300, max: 2400 }], color: 'Warna cahaya', def: { amount: 1, size: 19, speed: 1300, color: '#ffe9b8' } },
  lampu: { label: 'Lampu', hint: 'Tarik titiknya di panggung ke posisi lampu, bulan, atau lilin.', params: [amt('Terang'), { k: 'size', label: 'Jangkauan', min: 60, max: 1800 }], color: 'Warna cahaya', def: { amount: 0.9, size: 520, color: '#ffc46b' } },
  kedip: { label: 'Lampu berkedip', hint: 'Penerangan ruangan mati-nyala seperti neon rusak. Cahaya senter tidak ikut berkedip.', params: [amt(), { k: 'speed', label: 'Sering', min: 0.2, max: 3 }], def: { amount: 0.75, speed: 1 } },
  petir: { label: 'Petir', hint: 'Menyambar tepat di awal efek ini, lalu berulang acak sesuai Sering.', params: [amt('Terang'), { k: 'speed', label: 'Sering', min: 0, max: 1, pct: true }], def: { amount: 0.8, speed: 0.4, fade: 0 } },
  hujan: { label: 'Hujan', hint: 'Suaranya tidak ikut. Masukkan rekaman hujan di panel Audio.', params: [amt('Deras'), { k: 'speed', label: 'Miring', min: -1, max: 1 }], def: { amount: 0.6, speed: 0.25 } },
  kabut: { label: 'Kabut', hint: 'Lebih tebal di bawah, bergerak pelan, dan ikut bergeser bersama kamera.', params: [amt('Tebal'), { k: 'speed', label: 'Kecepatan', min: 0, max: 3 }], color: 'Warna kabut', def: { amount: 0.55, speed: 1, color: '#c3ced6' } },
  debu: { label: 'Debu melayang', hint: 'Butir halus di udara. Paling kelihatan di dalam cahaya senter atau lampu.', params: [amt('Banyak'), { k: 'speed', label: 'Kecepatan', min: 0, max: 3 }], color: 'Warna', def: { amount: 0.5, speed: 1, color: '#fff2d4' } },
  vinyet: { label: 'Tepi gelap', hint: 'Menggelapkan pinggir gambar supaya mata tertuju ke tengah.', params: [amt()], def: { amount: 0.6 } },
  butiran: { label: 'Butiran film', hint: 'Bintik halus seperti rekaman lama.', params: [amt()], def: { amount: 0.4 } },
}
export const FX_KINDS = Object.keys(FX) as FxKind[]
type Item = Partial<Fx> & { kind: FxKind }
export const PRESETS: { label: string; items: Item[] }[] = [
  { label: 'Malam mencekam', items: [{ kind: 'malam', amount: 0.72 }, { kind: 'kabut', amount: 0.3 }, { kind: 'vinyet', amount: 0.75 }, { kind: 'butiran', amount: 0.3 }] },
  { label: 'Berjalan dengan senter', items: [{ kind: 'malam', amount: 0.9 }, { kind: 'senter' }, { kind: 'debu', amount: 0.4 }, { kind: 'vinyet', amount: 0.5 }] },
  { label: 'Hujan badai', items: [{ kind: 'malam', amount: 0.7 }, { kind: 'hujan', amount: 0.85, speed: 0.5 }, { kind: 'petir', amount: 0.85, speed: 0.5 }, { kind: 'kabut', amount: 0.25, speed: 2 }] },
  { label: 'Kabut kuburan', items: [{ kind: 'malam', amount: 0.62, color: '#1d3034' }, { kind: 'kabut', amount: 0.85, speed: 0.7 }, { kind: 'vinyet', amount: 0.6 }] },
  { label: 'Lorong rusak', items: [{ kind: 'malam', amount: 0.35, color: '#24302a' }, { kind: 'kedip', amount: 0.8 }, { kind: 'debu', amount: 0.35 }, { kind: 'vinyet', amount: 0.65 }] },
  { label: 'Rekaman lama', items: [{ kind: 'butiran', amount: 0.85 }, { kind: 'vinyet', amount: 0.8 }, { kind: 'kedip', amount: 0.22, speed: 1.6 }] },
]
export const fxEnd = (x: Fx, s: Scene) => x.to ?? s.length
/** Kekuatan efek di frame f, termasuk muncul dan hilang pelan. */
export function fxLevel(x: Fx, s: Scene, f: number, fps: number): number {
  const end = fxEnd(x, s); if (f < x.from || f >= end) return 0
  const n = x.fade * fps; if (n < 1) return 1
  return Math.min(1, x.from <= 0 && !x.late ? 1 : (f - x.from + 1) / n, x.to === undefined ? 1 : (end - f) / n) // efek yang ada sejak awal adegan tidak perlu muncul pelan
}

const rnd = (i: number, k = 0) => { let x = Math.imul((i + 1) * 374761393 ^ (k * 668265263), 1274126177); x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return (x >>> 0) / 4294967296 }
const bolt = (t: number) => (t < 0 || t > 1.1 ? 0 : Math.max(Math.exp(-t * 14), t > 0.11 ? 0.55 * Math.exp(-(t - 0.11) * 16) : 0, t > 0.24 ? Math.exp(-(t - 0.24) * 5.5) : 0))
/** Terang kilat t detik setelah efek mulai. Acak tapi selalu sama, jadi hasil export persis seperti di panggung. */
export function flashAt(t: number, often: number): number {
  let v = bolt(t); if (often <= 0) return v
  const slot = 9 - often * 7
  for (const i of [Math.floor(t / slot), Math.floor(t / slot) - 1]) if (i >= 1) v = Math.max(v, bolt(t - i * slot - rnd(i) * (slot - 1.2)) * (0.55 + rnd(i, 2) * 0.45))
  return v
}
/** 1 = menyala, 0 = mati. */
export function flickerAt(t: number, often: number): number {
  const slot = 1.7 / often, i = Math.floor(t / slot), at = rnd(i, 5) * slot * 0.45, d = t - i * slot - at, n = 0.12 + rnd(i, 6) * 0.45
  if (d < 0 || d > n) return 1 - 0.06 * rnd(Math.floor(t * 24), 7)
  return rnd(Math.floor(d / 0.045) + i * 97, 8) < 0.62 ? 0 : 0.8
}

export interface Light { x: number; y: number; dx: number; dy: number; half: number; range: number; color: [number, number, number]; spot: boolean }
/** Posisi dan arah tangan pemegang senter di dunia. null kalau tokohnya tidak ada di adegan. */
export function handOf(p: Project, s: Scene, x: Fx, f: number): { m: Mat; at: Pt; dir: Pt; k: number; layer: ActorLayer } | null {
  const l = s.layers.find((q): q is ActorLayer => q.type === 'actor' && !q.hidden && q.characterId === x.who), c = l && p.characters.find((q) => q.id === l.characterId); if (!l || !c) return null
  const v = evalView(l.tracks.view, f), r = resolveView(c, v.view); if (!r) return null
  const h = x.hand ?? 'R', tf = evalTransform(l.tracks.transform, f), bm = boneMatrices(r.rig, r.name, evalPose(l.tracks.pose, f)), m = actorMatrix(tf, v), a = apply(m, pivotPos(r.rig, bm, `hand${h}`)), b = apply(m, tipPos(r.rig, bm, `hand${h}`)), e = apply(m, pivotPos(r.rig, bm, `fore${h}`)), d = Math.hypot(b.x - e.x, b.y - e.y) || 1
  return { m, at: { x: a.x + (b.x - a.x) * 0.75, y: a.y + (b.y - a.y) * 0.75 }, dir: { x: (b.x - e.x) / d, y: (b.y - e.y) / d }, k: matScale(m), layer: l }
}
export const lampPos = (x: Fx, p: Project): Pt => ({ x: x.x ?? 0, y: x.y ?? -p.height * 0.28 })
export const torchAim = (x: Fx, p: Project): Pt => ({ x: x.tx ?? 0, y: x.ty ?? p.height * 0.2 })
const rgb = (c: string | undefined, k = 1): [number, number, number] => { const h = hexColor(c ?? '#ffffff'); return [h[0] * k, h[1] * k, h[2] * k] }

const VS = `#version 300 es
in vec2 p; uniform mat3 m; uniform vec2 size; out vec2 px; void main(){ px=p*size; vec3 q=m*vec3(px,1.); gl_Position=vec4(q.xy,0.,1.); }`
const HEAD = `#version 300 es
precision highp float; precision highp int; in vec2 px; uniform vec2 size; uniform mat3 world; uniform float t; uniform float a; uniform float v; uniform vec3 col; out vec4 o;
float h2(ivec2 p,int s){ uvec2 q=uvec2(p)*uvec2(1597334673u,3812015801u); uint n=(q.x^q.y^(uint(s)*2654435769u))*1597334673u; n^=n>>15; n*=2246822519u; n^=n>>13; return float(n>>8)/16777216.; }
float vn(vec2 p){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i,0),h2(i+ivec2(1,0),0),f.x),mix(h2(i+ivec2(0,1),0),h2(i+ivec2(1,1),0),f.x),f.y); }
float fbm(vec2 p){ float s=0.,k=.5; for(int i=0;i<4;i++){ s+=k*vn(p); p=p*2.03+17.; k*=.5; } return s/.9375; }
vec2 W(){ return (world*vec3(px,1.)).xy; }
`
const SRC: Record<string, string> = {
  kabut: `void main(){ vec2 w=W(); float s=t*v; float n=fbm(vec2(w.x/620.-s*.045,w.y/330.+s*.008)); float n2=fbm(vec2(w.x/380.+s*.07+40.,w.y/210.-s*.012));
float low=mix(.45,1.15,smoothstep(.1,1.,px.y/size.y)); float d=clamp((smoothstep(.22,.8,n)*.7+smoothstep(.3,.85,n2)*.5+a*.25)*low*a,0.,.94); o=vec4(col*d,d); }`,
  debu: `void main(){ float s=0.; for(int L=0;L<3;L++){ float c=L==0?95.:L==1?150.:230.; vec2 w=W()+vec2(t*v*(9.+float(L)*7.),-t*v*(5.+float(L)*3.))+float(L)*311.; ivec2 id=ivec2(floor(w/c)); vec2 q=w-vec2(id)*c;
if(h2(id,3+L)<a*.85+.05){ vec2 at=c*(.3+.4*vec2(h2(id,11+L),h2(id,21+L)))+c*.12*vec2(sin(t*v*.7+h2(id,5)*6.28),cos(t*v*.5+h2(id,6)*6.28)); float r=(1.5+h2(id,31+L)*2.2)*(1.+float(L)*.55); s+=(1.-smoothstep(r*.3,r*(1.5+float(L)*.5),length(q-at)))*(.35+.45*h2(id,41+L))*(.6+.4*sin(t*1.3+h2(id,7)*6.28)); } }
s=min(s,.9); o=vec4(col*s,s); }`,
  hujan: `void main(){ float s=0.; for(int L=0;L<4;L++){ float z=1.+float(L)*.55; vec2 q=px/z*1.9; q.x+=q.y*v*.42+float(L)*173.; float cw=26.; int c=int(floor(q.x/cw)); float len=150.; float sp=2300.+h2(ivec2(c,L),1)*700.; float y=q.y-t*sp+h2(ivec2(c,L),2)*900.; int r=int(floor(y/len));
float on=step(h2(ivec2(c,r),10+L),a*.62+.03); float x=(fract(q.x/cw)-.2-.6*h2(ivec2(c,r),20+L))*cw; float u=fract(y/len); float w=1.05; s+=on*(1.-smoothstep(w*.4,w*1.5,abs(x)))*smoothstep(0.,.75,u)*(1.-smoothstep(.93,1.,u))*(.5-float(L)*.07); }
s=min(s,.75); o=vec4(col*s,s); }`,
  butiran: `void main(){ ivec2 q=ivec2(floor(px/1.6)); float n=h2(q,int(t*1000.)); float d=(n-.5)*2.; float k=abs(d)*a*.26; o=vec4(vec3(d>0.?k:0.),k); }`,
  kilat: `void main(){ float k=a*mix(.62,.3,px.y/size.y); o=vec4(col*k,k*.35); }`,
  cahaya: `uniform vec3 amb; uniform float vig; uniform float room; uniform float fl; uniform int n; uniform vec4 P[6]; uniform vec4 Q[6]; uniform vec3 C[6];
void main(){ vec2 w=W(); vec3 lamp=amb, spot=vec3(0.); for(int i=0;i<n;i++){ vec2 d=w-P[i].xy; float r=length(d);
if(Q[i].z>.5){ float x=max(0.,1.-r/Q[i].y); lamp+=C[i]*(x*x*(3.-2.*x)*.85+exp(-r/Q[i].y*9.)*.5); }
else { float an=acos(clamp(dot(P[i].zw,d/max(r,1.)),-1.,1.)); float e=Q[i].x*(1.+22./max(r,22.)); float f=max(0.,1.-r/Q[i].y); spot+=C[i]*((1.-smoothstep(e*.62,e,an))*(.35+.8*f)*smoothstep(0.,.22,f)+exp(-r/60.)*.5); } }
vec3 L=lamp*room+spot; L=mix(L,vec3(1.05,1.1,1.25),fl); vec2 c=(px/size-.5)*2.; float e=dot(c*vec2(.82,.86),c*vec2(.82,.86)); L*=1.-vig*smoothstep(.28,1.35,e); o=vec4(clamp(L,0.,1.),1.); }`,
  sorot: `uniform vec4 P; uniform vec4 Q; void main(){ vec2 w=W(), d=w-P.xy; float r=length(d); float an=acos(clamp(dot(P.zw,d/max(r,1.)),-1.,1.)); float e=Q.x*(1.+22./max(r,22.)); float f=max(0.,1.-r/Q.y);
float air=mix(1.,.45+1.1*fbm(w/260.+vec2(-t*.05,t*.02)),v); float k=Q.z>.5?exp(-r/Q.y*7.)*.5:(1.-smoothstep(e*.3,e,an))*f*f*.34*air+exp(-r/16.)*.9+exp(-r/50.)*.35; o=vec4(col*k*a,0.); }`,
}

interface Prog { pr: WebGLProgram; u: Map<string, WebGLUniformLocation | null> }
/** Menggambar efek di atas satu bingkai kamera. Semua dihitung dari nomor frame, jadi panggung dan export sama persis. */
export class FxRenderer {
  private progs = new Map<string, Prog>()
  constructor(private g: GL) {}
  private prog(n: string): Prog { let p = this.progs.get(n); if (!p) this.progs.set(n, (p = { pr: this.g.program(VS, HEAD + SRC[n]), u: new Map() })); return p }
  private pass(n: string, p: Project, frame: Mat, world: Mat, blend: 'over' | 'kali' | 'tambah', set: Record<string, number | number[] | Float32Array>) {
    const q = this.prog(n), gl = this.g.gl, U = (k: string) => { if (!q.u.has(k)) q.u.set(k, gl.getUniformLocation(q.pr, k)); return q.u.get(k)! }
    gl.useProgram(q.pr); gl.uniformMatrix3fv(U('m'), false, this.g.clip(frame)); gl.uniformMatrix3fv(U('world'), false, [world[0], world[1], 0, world[2], world[3], 0, world[4], world[5], 1]); gl.uniform2f(U('size'), p.width, p.height)
    for (const [k, v] of Object.entries(set)) {
      const u = U(k); if (!u) continue
      if (k === 'n') gl.uniform1i(u, v as number); else if (typeof v === 'number') gl.uniform1f(u, v)
      else if (k === 'C') gl.uniform3fv(u, v); else if (v.length === 3) gl.uniform3fv(u, v); else gl.uniform4fv(u, v)
    }
    if (blend === 'kali') gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE); else if (blend === 'tambah') gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); else gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  /** frame: bingkai video ke kanvas. cam: dunia ke bingkai video. */
  draw(p: Project, s: Scene, f: number, frame: Mat, cam: Mat) {
    const on = (s.fx ?? []).map((x) => ({ x, k: fxLevel(x, s, f, p.fps), t: (f - x.from) / p.fps })).filter((q) => q.k > 0); if (!on.length) return
    const of = (k: FxKind) => on.filter((q) => q.x.kind === k), world = invert(cam)
    // senter digambar sebagai benda di tangan, sebelum ruangan digelapkan
    const lights: Light[] = []
    for (const { x, k } of on) {
      if (x.kind === 'lampu') { const at = lampPos(x, p); lights.push({ ...at, dx: 0, dy: 0, half: 0, range: x.size ?? 500, color: rgb(x.color, x.amount * k * 1.25), spot: false }) }
      if (x.kind === 'senter') {
        const h = handOf(p, s, x, f), a = lampPos(x, p), b = torchAim(x, p), n = Math.hypot(b.x - a.x, b.y - a.y) || 1, at = h?.at ?? a, dir = h?.dir ?? { x: (b.x - a.x) / n, y: (b.y - a.y) / n }
        if (x.who && !h) continue
        if (h) { const m = chain(frame, cam, translate(at.x, at.y), rotate(angle({ x: 0, y: 0 }, dir)), [h.k, 0, 0, h.k, 0, 0]), al = evalTransform(h.layer.tracks.transform, f).opacity, ink: [number, number, number, number] = [0.09, 0.08, 0.1, 1]
          this.g.quad(null, m, -34, -12, 62, 24, al, 1, ink); this.g.quad(null, m, -30, -8, 54, 16, al, 1, [0.27, 0.28, 0.32, 1]); this.g.quad(null, m, 24, -17, 24, 34, al, 1, ink); this.g.quad(null, m, 28, -13, 15, 26, al, 1, [0.4, 0.41, 0.46, 1]); this.g.quad(null, m, 43, -13, 4, 26, al, 1, [1, 0.96, 0.8, 1]) }
        const tip = h ? 46 * h.k : 0; lights.push({ x: at.x + dir.x * tip, y: at.y + dir.y * tip, dx: dir.x, dy: dir.y, half: ((x.size ?? 19) * Math.PI) / 180, range: x.speed ?? 1300, color: rgb(x.color, x.amount * k * 1.15), spot: true })
      }
    }
    for (const { x, k, t } of of('kabut')) this.pass('kabut', p, frame, world, 'over', { t, a: x.amount * k, v: x.speed ?? 1, col: rgb(x.color) })
    for (const { x, k, t } of of('debu')) this.pass('debu', p, frame, world, 'over', { t, a: x.amount * k, v: x.speed ?? 1, col: rgb(x.color) })
    let amb = [1, 1, 1], vig = 0, room = 1, fl = 0
    for (const { x, k } of of('malam')) { const c = rgb(x.color), d = x.amount * k; amb = amb.map((v, i) => v * (1 - d + d * c[i] * (1.15 - d * 0.75))) }
    for (const { x, k } of of('vinyet')) vig = 1 - (1 - vig) * (1 - x.amount * k)
    for (const { x, k, t } of of('kedip')) room *= 1 - x.amount * k * (1 - flickerAt(t, x.speed ?? 1))
    for (const { x, k, t } of of('petir')) fl = Math.max(fl, flashAt(t, x.speed ?? 0) * x.amount * k)
    const L = lights.slice(0, 6), dark = amb.some((v) => v < 0.995) || room < 0.995
    if (dark || vig > 0) {
      const P = new Float32Array(24), Q = new Float32Array(24), C = new Float32Array(18)
      L.forEach((l, i) => { P.set([l.x, l.y, l.dx, l.dy], i * 4); Q.set([l.half, l.range, l.spot ? 0 : 1, 0], i * 4); C.set(l.color, i * 3) })
      this.pass('cahaya', p, frame, world, 'kali', { amb, vig, room, fl: Math.min(1, fl), n: L.length, P, Q, C })
    }
    const fog = of('kabut').length ? 1 : 0
    for (const l of L) this.pass('sorot', p, frame, world, 'tambah', { t: f / p.fps, v: fog, a: l.spot ? 1 : room, col: l.color, P: [l.x, l.y, l.dx, l.dy], Q: [l.half, l.range, l.spot ? 0 : 1, 0] })
    const lit = clamp((amb[0] + amb[1] + amb[2]) / 3 + fl, 0.35, 1)
    for (const { x, k, t } of of('hujan')) this.pass('hujan', p, frame, world, 'over', { t: t + 3, a: x.amount * k, v: x.speed ?? 0, col: [0.74 * lit, 0.83 * lit, 0.95 * lit] })
    if (fl > 0.004) this.pass('kilat', p, frame, world, 'over', { a: fl, col: [0.8, 0.88, 1] })
    for (const { x, k } of of('butiran')) this.pass('butiran', p, frame, world, 'over', { t: f / p.fps, a: x.amount * k })
    this.g.reset()
  }
}
