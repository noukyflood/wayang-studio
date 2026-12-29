import { describe, expect, it } from 'vitest'
import { VIEWS, type ActorLayer, type Character, type Project, type Scene, type ViewName, type ViewRig } from '../src/shared/types'
import { evalPose, evalTransform, evalView, resolveView } from '../src/renderer/core/eval'
import { flashAt, flickerAt, fxLevel, FX_KINDS } from '../src/renderer/core/fx'
import { apply } from '../src/renderer/core/math'
import { bake, capture, MOTIONS, raiseArm, toMotion, type Dir } from '../src/renderer/core/motion'
import { actorMatrix, boneMatrices, pivotPos } from '../src/renderer/core/rig'
import { buildSample, PALETTES } from '../src/renderer/core/sample'
import { addFx, addSub, cutScene, edit, get, newProject, openProject, patchFx, scene, setFps, snapshotScene, spreadFx, undo } from '../src/renderer/core/state'
import { activeWord, buildSubs, groupTokens, subAt, timedTokens, toSrt, wrapWords } from '../src/renderer/core/subs'

globalThis.window ??= { api: { saveProject: async () => {} } } as any
/** k: proporsi lain, supaya terbukti gerakan tidak bergantung pada tokoh bawaan. */
const rigOf = (v: ViewName, k = 1): ViewRig => { const raw = buildSample(v, PALETTES[0].p, 'pendek'), J = structuredClone(raw.joints) as ViewRig['joints']; for (const q of Object.values(J)) { q.x *= k === 1 ? 1 : 1.2; q.y *= k } return { joints: J, bind: {}, parts: [], face: raw.face } as unknown as ViewRig }
const char = (k = 1): Character => ({ id: 'c', name: 'Bima', views: Object.fromEntries(VIEWS.map((v) => [v, rigOf(v, k)])) }) as Character
const film = (view: ViewName = 'side', k = 1): Project => {
  const p = newProject('film', 24, 1920, 1080), s = p.scenes[0]; s.length = 240; p.characters.push(char(k))
  s.layers.push({ id: 'l', type: 'actor', name: 'Bima', characterId: 'c', autoBlink: true, autoIdle: true, tracks: { transform: [{ f: 0, x: -300, y: 475, scale: 0.8, rot: 0, opacity: 1 }], pose: [{ f: 0, r: {}, hx: 0, hy: 0 }], view: [{ f: 0, view, flip: false }], emotion: [{ f: 0, emo: 'netral', amount: 1, gx: 0, gy: 0 }], mouth: [] } })
  return p
}
const act = (s: Scene) => s.layers.find((l) => l.id === 'l') as ActorLayer
const ankle = (p: Project, f: number, n: 'L' | 'R') => { const l = act(p.scenes[0]), v = evalView(l.tracks.view, f), r = resolveView(p.characters[0], v.view)!; return apply(actorMatrix(evalTransform(l.tracks.transform, f), v), pivotPos(r.rig, boneMatrices(r.rig, r.name, evalPose(l.tracks.pose, f)), `foot${n}`)) }
const put = (p: Project, id: string, a: number, dur: number, dir: Dir = 'kanan') => bake(p.characters[0], act(p.scenes[0]), MOTIONS.find((m) => m.id === id)!, a, dur, dir, p)

describe('gerakan', () => {
  for (const id of ['jalan', 'mengendap', 'lari']) for (const view of ['side', 'quarter'] as const) for (const k of [1, 0.8]) it(`${id} ${view} x${k}: telapak yang menapak tidak meluncur`, () => {
    const p = film(view, k), end = put(p, id, 0, 4), ground = 475 + p.characters[0].views[view]!.joints.ankleR.y * 0.8; let slip = 0, n = 0, low = -1e9; const off: number[] = []
    for (let f = 4; f < end - 4; f++) for (const s of ['L', 'R'] as const) { const a = ankle(p, f, s), b = ankle(p, f + 1, s); low = Math.max(low, a.y - ground); if (a.y > ground - 2 && b.y > ground - 2) { n++; off.push(Math.abs(b.x - a.x)) } }
    const step = Math.abs(ankle(p, end, 'L').x - ankle(p, 0, 'L').x) / end
    off.sort((a, b) => a - b); slip = off[Math.floor(off.length * 0.85)] // sisanya frame saat telapak baru mendarat atau baru terangkat
    expect(n).toBeGreaterThan(20); expect(low).toBeLessThan(6); expect(slip).toBeLessThan(step * 0.15); expect(step).toBeGreaterThan(1)
  })
  it('jalan ke kiri membalik hadap, mendekat membesar, di tempat tidak pindah', () => {
    let p = film(); put(p, 'jalan', 10, 3, 'kiri'); let l = act(p.scenes[0]); expect(evalView(l.tracks.view, 20).flip).toBe(true); expect(evalTransform(l.tracks.transform, 80).x).toBeLessThan(-400)
    p = film(); put(p, 'jalan', 0, 3, 'mendekat'); l = act(p.scenes[0]); expect(evalView(l.tracks.view, 5).view).toBe('front'); expect(evalTransform(l.tracks.transform, 72).scale).toBeGreaterThan(1)
    p = film(); put(p, 'jalan', 0, 3, 'tempat'); expect(evalTransform(act(p.scenes[0]).tracks.transform, 72).x).toBe(-300)
  })
  it('semua gerakan berlaku di empat sudut, urut, dan tidak menyentuh keyframe di luar bagiannya', () => {
    for (const m of MOTIONS) for (const v of VIEWS) {
      const p = film(v), l = act(p.scenes[0]); l.tracks.pose.push({ f: 200, r: { head: 9 }, hx: 0, hy: 0 }); const base = evalPose(l.tracks.pose, 30).r, end = bake(p.characters[0], l, m, 30, m.dur, 'tempat', p), fs = l.tracks.pose.map((k) => k.f)
      expect(fs, m.id).toEqual([...new Set(fs)].sort((a, b) => a - b)); expect(l.tracks.pose[0]).toEqual({ f: 0, r: {}, hx: 0, hy: 0 }); expect(l.tracks.pose.at(-1)!.r.head).toBe(9); expect(end).toBeGreaterThan(30); expect(end).toBeLessThan(151)
      for (const k of l.tracks.pose) { expect(Number.isInteger(k.f)).toBe(true); for (const a of Object.values(k.r)) expect(Number.isFinite(a), m.id).toBe(true) }
      if ((m.loop && !m.posture) || ['melambai', 'bahu', 'angguk', 'geleng', 'terlonjak'].includes(m.id)) { const z = evalPose(l.tracks.pose, end); if (m.id !== 'melayang') for (const b of Object.keys({ ...z.r, ...base }) as 'head'[]) if (!m.walk || b !== 'head') expect(z.r[b] ?? 0, `${m.id} ${v}`).toBeCloseTo(base[b] ?? 0, 2) }
    }
  })
  it('gestur tangan sambil duduk tidak membuat tokoh berdiri, dan tangan yang memegang senter tetap terangkat saat berjalan', () => {
    const p = film(), e = put(p, 'duduk', 0, 1), hy = evalPose(act(p.scenes[0]).tracks.pose, e).hy, g = put(p, 'bicara', e, 3); expect(hy).toBeGreaterThan(100); for (let f = e; f <= g; f++) expect(evalPose(act(p.scenes[0]).tracks.pose, f).hy).toBeCloseTo(hy, 3)
    const q = film(), u = put(q, 'senter', 0, 1), arm = evalPose(act(q.scenes[0]).tracks.pose, u).r.armR!, w = put(q, 'jalan', u, 3); for (let f = u; f <= w; f++) expect(evalPose(act(q.scenes[0]).tracks.pose, f).r.armR).toBeCloseTo(arm, 3)
  })
  it('lengan senter hanya terangkat selama efeknya, lengan lain dan langkah tetap', () => {
    const p = film(); put(p, 'jalan', 0, 5); const l = act(p.scenes[0]), old = structuredClone(l.tracks.pose); raiseArm(p.characters[0], l, 'R', 30, 80, 239)
    for (let f = 0; f < 240; f++) { const a = evalPose(old, f).r, b = evalPose(l.tracks.pose, f).r; for (const n of ['legL', 'shinR', 'armL'] as const) expect(b[n] ?? 0, `frame ${f}`).toBeCloseTo(a[n] ?? 0, 3); if (f >= 38 && f <= 72) expect(b.armR).toBeCloseTo(-52, 3); else if (f <= 30 || f >= 80) expect(b.armR ?? 0, `frame ${f}`).toBeCloseTo(a.armR ?? 0, 3) }
  })
  it('lengan senter tidak mengubah gerak badan yang halus', () => {
    const p = film(), l = act(p.scenes[0]); l.tracks.pose = [{ f: 0, r: { torso: 0 }, hx: 0, hy: 0 }, { f: 100, r: { torso: 40 }, hx: 0, hy: 0 }]; const old = structuredClone(l.tracks.pose); raiseArm(p.characters[0], l, 'L', 20, 60, 239)
    for (let f = 0; f < 240; f++) expect(Math.abs((evalPose(old, f).r.torso ?? 0) - (evalPose(l.tracks.pose, f).r.torso ?? 0)), `frame ${f}`).toBeLessThan(0.05)
  })
  it('gerakan yang direkam sama persis saat dipasang lagi, juga saat dibalik', () => {
    const p = film(); put(p, 'jalan', 0, 3); const l = act(p.scenes[0]), m = toMotion(capture(l, 0, 72, 24, 'x')), q = film(), k = act(q.scenes[0]); k.tracks.view[0].flip = true; bake(q.characters[0], k, m, 20, m.dur, 'tempat', q)
    for (let f = 0; f <= 72; f++) { const a = evalPose(l.tracks.pose, f), b = evalPose(k.tracks.pose, f + 20); expect(b.hy).toBeCloseTo(a.hy, 3); expect(b.r.legL ?? 0).toBeCloseTo(a.r.legL ?? 0, 3); expect(evalTransform(k.tracks.transform, f + 20).x + 300).toBeCloseTo(-(evalTransform(l.tracks.transform, f).x + 300), 0) }
  })
})

describe('suasana', () => {
  const withFx = () => { const p = film(); p.scenes[0].fx = FX_KINDS.map((kind, i) => ({ id: kind, kind, from: i * 9, ...(i % 2 ? { to: 200 - i } : {}), fade: 0.5, amount: 0.7, speed: 0.5 })); return p }
  it('tidak melompat saat adegan dipotong di mana pun', () => {
    const p = withFx(), s = p.scenes[0], sig = (x: Scene, f: number) => x.fx!.flatMap((q) => { const l = fxLevel(q, x, f, 24); return l ? [`${q.kind} ${l.toFixed(5)} ${f - q.from}`] : [] }).sort()
    for (let at = 1; at < 240; at++) { const [a, b] = cutScene(p, s, at, 'B'); for (const f of [0, at - 2, at - 1, at, at + 1, 100, 239]) if (f >= 0 && f < 240) expect(f < at ? sig(a, f) : sig(b, f - at), `potong ${at} frame ${f}`).toEqual(sig(s, f)) }
  })
  it('petir menyambar di awal lalu acak tapi selalu sama; lampu lebih sering menyala', () => {
    expect(flashAt(0, 0)).toBe(1); expect(flashAt(3, 0)).toBe(0); const a = Array.from({ length: 1440 }, (_, i) => flashAt(i / 24, 0.4)); expect(a).toEqual(Array.from({ length: 1440 }, (_, i) => flashAt(i / 24, 0.4))); expect(a.filter((v, i) => v > 0.5 && a[i - 1] <= 0.5).length).toBeGreaterThan(5)
    const k = Array.from({ length: 1440 }, (_, i) => flickerAt(i / 24, 1)); expect(k.filter((v) => v > 0.8).length / 1440).toBeGreaterThan(0.6); expect(k.some((v) => v === 0)).toBe(true)
  })
  it('senter memasang malam sekaligus, bisa disebar ke semua adegan, dan dibatalkan', () => {
    const p = film(); p.scenes.push({ ...structuredClone(p.scenes[0]), id: 's2' }); openProject({ project: p, dir: 'x' } as any); addFx('senter'); const x = scene().fx!; expect(x.map((q) => q.kind)).toEqual(['malam', 'senter']); expect(x[1].who).toBe('c')
    patchFx(x[1].id, { amount: 0.4 }); spreadFx(scene().fx![1].id); expect(get().project!.scenes[1].fx!.map((q) => q.amount)).toEqual([0.4]); undo(); undo(); undo(); expect(scene().fx?.length ?? 0).toBe(0)
  })
  it('adegan lanjutan membawa suasana terakhir tanpa subtitle', () => { const p = withFx(); p.scenes[0].subs = [{ id: 'q', a: 0, b: 9, text: 'x' }]; const n = snapshotScene(p.scenes[0], 239, 'L', 48); expect(n.subs).toBeUndefined(); expect(n.fx!.length).toBe(5); expect(n.fx!.every((x) => x.to === undefined)).toBe(true) })
})

describe('subtitle', () => {
  const text = 'Bima: "Salah satunya, bernama Alas Windu." (berbisik) Dan malam ini... kita akan pergi!\nSari: Aku takut 25 orang itu, Bim.', names = ['Bima', 'Sari']
  const words = 'salah satunya bernama alas windu dan malam ini kita akan pergi aku takut dua puluh lima orang itu bim'.split(' '), starts = words.map((_, i) => 1 + i * 0.4), ends = starts.map((t) => t + 0.35)
  it('ejaan asli dipertahankan, nama dan arahan tidak ikut, angka tetap angka', () => {
    const t = timedTokens(text, names, starts, ends)!; expect(t.map((q) => q.text).join(' ')).toBe('"Salah satunya, bernama Alas Windu." Dan malam ini... kita akan pergi! Aku takut 25 orang itu, Bim.')
    const n = t.find((q) => q.text === '25')!; expect(n.a).toBeCloseTo(starts[13]); expect(n.b).toBeCloseTo(ends[15]); expect(timedTokens(text, names, starts.slice(1))).toBeNull()
  })
  it('dibagi per kalimat dan pembicara, tidak tumpang tindih, dan tampil saat katanya diucapkan', () => {
    const p = film(), s = p.scenes[0]; s.length = 300; p.assets.push({ id: 'a', name: 'x', kind: 'audio', file: 'a', w: 0, h: 0, duration: 12 }); const c = { id: 'k', assetId: 'a', name: 'x', start: 24, gain: 1, text: `Sari: x`, words: starts, ends }
    s.layers.push({ ...structuredClone(s.layers[0]), id: 'l2', name: 'Sari' } as ActorLayer); c.text = text
    for (const cut of ['kalimat', 'pendek', 'kata'] as const) {
      p.subStyle = { look: 'tepi', size: 5, y: 0.9, color: '#fff', mark: null, font: 'Segoe UI', upper: false, cut }; const r = buildSubs(p, s, c, starts, ends)!
      for (let i = 1; i < r.length; i++) expect(r[i].a).toBeGreaterThanOrEqual(r[i - 1].b); if (cut === 'kalimat') expect(r.map((x) => x.text)).toEqual(['"Salah satunya, bernama Alas Windu."', 'Dan malam ini... kita akan pergi!', 'Aku takut 25 orang itu, Bim.'].flatMap((x) => (x.startsWith('Dan') ? ['Dan malam ini...', 'kita akan pergi!'] : [x])))
      if (cut === 'pendek') for (const x of r) expect(x.text.length).toBeLessThanOrEqual(24)
      s.subs = r; for (const x of r) { const ws = x.text.split(' '); expect(x.w!.length).toBe(ws.length); x.w!.forEach((f, i) => { const hit = subAt(s, Math.max(x.a, f)); expect(hit?.id).toBe(x.id); expect(activeWord(x, Math.max(x.a, f))).toBe(i) }) }
    }
  })
  it('kalimat panjang dibagi rata tanpa sisa satu kata', () => { const t = Array.from({ length: 40 }, (_, i) => ({ text: 'kata' + (i % 7), a: i * 0.3, b: i * 0.3 + 0.3, stop: i === 39, line: 0 })), g = groupTokens(t, 'kalimat', false); expect(g.flat()).toEqual(t); for (const q of g) { const n = q.map((x) => x.text).join(' ').length; expect(n).toBeLessThanOrEqual(72); expect(n).toBeGreaterThan(30) } })
  it('dipotong di mana pun, isi layar dan file SRT tetap sama', () => {
    const p = film(), s = p.scenes[0]; s.subs = [{ id: '1', a: 10, b: 60, text: 'satu dua', w: [10, 40] }, { id: '2', a: 60, b: 130, text: 'tiga' }, { id: '3', a: 180, b: 230, text: 'empat lima enam', w: [180, 200, 215] }]
    const whole = toSrt(p, [{ scene: s, a: 0, b: 240 }]), see = (x: Scene, f: number) => { const q = subAt(x, f); return q ? [q.text, activeWord(q, f)] : null }; expect(whole).toContain('1\r\n00:00:00,417 --> 00:00:02,500\r\nsatu dua')
    for (let at = 1; at < 240; at++) { const [a, b] = cutScene(p, s, at, 'B'); expect(toSrt(p, [{ scene: a, a: 0, b: at }, { scene: b, a: 0, b: 240 - at }])).toBe(whole); for (let f = 0; f < 240; f++) expect(f < at ? see(a, f) : see(b, f - at), `potong ${at} frame ${f}`).toEqual(see(s, f)) }
  })
  it('ganti fps tidak menggeser waktu suasana dan subtitle', () => { const p = film(); p.scenes[0].subs = [{ id: '1', a: 24, b: 48, text: 'a b', w: [24, 36] }]; p.scenes[0].fx = [{ id: 'x', kind: 'hujan', from: -24, to: 96, fade: 0, amount: 1 }]; openProject({ project: p, dir: 'x' } as any); setFps(30); const s = scene(); expect(s.subs![0]).toMatchObject({ a: 30, b: 60, w: [30, 45] }); expect(s.fx![0]).toMatchObject({ from: -30, to: 120 }) })
  it('ketik sendiri tidak menimpa tetangganya', () => { const p = film(); p.scenes[0].subs = [{ id: '1', a: 20, b: 40, text: 'a' }]; openProject({ project: p, dir: 'x' } as any); addSub(); expect(scene().subs!.map((x) => [x.a, x.b])).toEqual([[0, 20], [20, 40]]); edit(() => {}) })
  it('baris dibagi seimbang', () => { expect(wrapWords([10, 10, 10, 10, 10], 2, 40).map((r) => r.length).sort()).toEqual([2, 3]); expect(wrapWords([100], 2, 40)).toEqual([[0]]) })
})
