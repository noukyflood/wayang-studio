import { beforeEach, describe, expect, it } from 'vitest'
import { BONES, VIEWS, type ActorLayer, type Character, type ImageLayer, type Project, type Pt, type Scene, type ViewName, type ViewRig } from '../src/shared/types'
import { attach, detach, imageMat, spinAngle } from '../src/renderer/core/attach'
import { evalEmotion, evalPose, evalTransform, evalView, resolveView } from '../src/renderer/core/eval'
import { apply, matScale, type Mat } from '../src/renderer/core/math'
import { applyMotion, bake, MOTIONS, type Dir } from '../src/renderer/core/motion'
import { RIDE, SIT } from '../src/renderer/core/props'
import { actorMatrix, boneMatrices, pivotPos, tipPos } from '../src/renderer/core/rig'
import { buildSample, PALETTES } from '../src/renderer/core/sample'
import { cutScene, get, newProject, openProject, removeLayer, scene, set, setFps, snapshotScene, swapImage, undo } from '../src/renderer/core/state'

globalThis.window ??= {} as any
;(globalThis.window as any).api = { saveProject: async () => {}, writeAsset: async (n: string) => 'assets/' + n }
const rigOf = (v: ViewName, k: number): ViewRig => { const raw = buildSample(v, PALETTES[0].p, 'pendek'), J = structuredClone(raw.joints) as ViewRig['joints']; for (const q of Object.values(J)) { q.x *= k === 1 ? 1 : 1.2; q.y *= k } return { joints: J, bind: {}, parts: [], face: raw.face } as unknown as ViewRig }
const char = (id: string, k = 1): Character => ({ id, name: id, views: Object.fromEntries(VIEWS.map((v) => [v, rigOf(v, k)])) }) as Character
const actor = (id: string, view: ViewName, x = -300): ActorLayer => ({ id: 'l' + id, type: 'actor', name: id, characterId: id, autoBlink: true, autoIdle: true, tracks: { transform: [{ f: 0, x, y: 475, scale: 0.8, rot: 0, opacity: 1 }], pose: [{ f: 0, r: {}, hx: 0, hy: 0 }], view: [{ f: 0, view, flip: false }], emotion: [{ f: 0, emo: 'netral', amount: 1, gx: 0, gy: 0 }], mouth: [] } })
const film = (view: ViewName = 'side', k = 1, two = false): Project => { const p = newProject('film', 24, 1920, 1080); p.scenes[0].length = 240; p.characters.push(char('a', k)); p.scenes[0].layers.push(actor('a', view)); if (two) { p.characters.push(char('b', 0.9)); p.scenes[0].layers.push(actor('b', 'front', 200)) } return p }
const open = (p: Project) => { openProject({ project: p, dir: 'x' } as any); return p }
const M = (id: string) => MOTIONS.find((m) => m.id === id)!, now = () => get().project!, imgs = (s: Scene = scene()) => s.layers.filter((l): l is ImageLayer => l.type === 'image'), man = (s: Scene, id = 'a') => s.layers.find((l) => l.type === 'actor' && l.characterId === id) as ActorLayer
const chars = (p: Project) => (id: string) => p.characters.find((c) => c.id === id)
const spot = (p: Project, l: ActorLayer, f: number, what: (r: ViewRig, bm: any, v: ViewName) => Pt): Pt => { const v = evalView(l.tracks.view, f), r = resolveView(chars(p)(l.characterId)!, v.view)!; return apply(actorMatrix(evalTransform(l.tracks.transform, f), v), what(r.rig, boneMatrices(r.rig, r.name, evalPose(l.tracks.pose, f)), r.name)) }
const joints = (p: Project, l: ActorLayer, f: number) => BONES.map((b) => spot(p, l, f, (r, bm) => pivotPos(r, bm, b)))
const at = (m: Mat, x: number, y: number) => apply(m, { x, y })
const go = async (id: string, dir: Dir = 'tempat', sec = 3, o: { gear?: boolean; snap?: boolean } = {}, who = 'a') => { await applyMotion(man(scene(), who).id, M(id), dir, sec, o); return get().frame }
beforeEach(() => set({ range: null }))

describe('duduk dan tidur', () => {
  it('di semua sudut badan bertumpu di lantai atau tempat duduknya, juga untuk tokoh berproporsi lain', () => {
    for (const k of [1, 0.8]) for (const v of VIEWS) for (const m of MOTIONS.filter((q) => (q.group === 'Duduk' || q.group === 'Tidur') && q.posture && q.id !== 'ketiduran')) {
      const p = film(v, k), l = man(p.scenes[0]), end = bake(p.characters[0], l, m, 0, m.dur, 'tempat', p), low = Math.max(...BONES.flatMap((b) => [spot(p, l, end, (r, bm) => pivotPos(r, bm, b)).y, spot(p, l, end, (r, bm) => tipPos(r, bm, b)).y])), who = `${m.id} ${v} x${k}`
      expect(low, who).toBeLessThan(475 + (m.id === 'selonjor' || m.id === 'bangun' ? 70 : 40)); expect(low, who).toBeGreaterThan(475 - 75) // tidak tenggelam, tidak melayang
      const hip = (475 - spot(p, l, end, (r, bm) => pivotPos(r, bm, 'hip')).y) / 0.8, u = k * 1; if (m.id === 'duduk') expect(hip, who).toBeCloseTo((SIT.kursi + 35) * u, -1); if (m.id === 'cangkruk') expect(hip, who).toBeCloseTo((SIT.bangku + 35) * u, -1)
    }
  })
  it('dari berdiri sampai tidur, berguling, bangun, lalu berdiri lagi: badan tidak pernah melompat', async () => {
    const p = film('side'); p.scenes[0].length = 600; open(p); let fall = [0, 0]; for (const id of ['telentang', 'miring', 'bangun', 'berdiri', 'pingsan', 'telentang', 'berdiri', 'tengkurap', 'telentang', 'bangun', 'cangkruk', 'berdiri']) { const a = get().frame, b = await go(id, 'tempat', 1); if (id === 'pingsan') fall = [a, b] }
    const l = man(scene()), last = l.tracks.pose.at(-1)!.f; let worst = 0, where = 0
    for (let f = 1; f <= last; f++) { if (f > fall[0] && f <= fall[1]) continue; if (evalView(l.tracks.view, f).view !== evalView(l.tracks.view, f - 1).view || evalView(l.tracks.view, f).flip !== evalView(l.tracks.view, f - 1).flip) continue; const a = joints(now(), l, f - 1), b = joints(now(), l, f), d = Math.max(...a.map((q, i) => Math.hypot(q.x - b[i].x, q.y - b[i].y))); if (d > worst) { worst = d; where = f } }
    expect(worst, `frame ${where}`).toBeLessThan(120); expect(evalPose(l.tracks.pose, last).r.hip ?? 0).toBeCloseTo(0); expect(evalTransform(l.tracks.transform, last).rot).toBeCloseTo(0)
  })
  it('mata terpejam selama tidur, terbuka lagi waktu bangun, emosinya tetap', async () => {
    const p = film('side'); (p.scenes[0].layers[0] as ActorLayer).tracks.emotion[0].emo = 'sedih'; open(p); const a = await go('telentang'), b = await go('bangun'), e = man(scene()).tracks.emotion
    expect(evalEmotion(e, 0).eyes).toBeUndefined(); expect(evalEmotion(e, a).eyes).toBe('tutup'); expect(evalEmotion(e, b).eyes).toBeUndefined(); expect(evalEmotion(e, a).emo).toBe('sedih')
  })
  it('langsung di posisinya: frame pertama sudah duduk, yang sebelumnya tidak berubah', async () => {
    open(film('front')); await go('bersila', 'tempat', 1, { snap: true }); expect(evalPose(man(scene()).tracks.pose, 0).hy).toBeGreaterThan(300)
    open(film('front')); set({ frame: 48 }); await go('bersila', 'tempat', 1, { snap: true }); expect(evalPose(man(scene()).tracks.pose, 47).hy).toBeCloseTo(0); expect(evalPose(man(scene()).tracks.pose, 48).hy).toBeGreaterThan(300)
  })
})
describe('benda ikut dipasang', () => {
  it('kursi pas di bawah pinggul, tidak dipasang dua kali, dan batal dalam sekali undo', async () => {
    open(film('quarter')); await go('duduk'); expect(imgs()).toHaveLength(1); const m = imageMat(chars(now()), scene(), imgs()[0], 60, 24), hip = spot(now(), man(scene()), 60, (r, bm) => pivotPos(r, bm, 'hip')); expect(Math.abs(at(m, 0, 0).x - hip.x)).toBeLessThan(40)
    await go('berdiri'); await go('duduk'); expect(imgs()).toHaveLength(1); undo(); undo(); undo(); expect(scene().layers).toHaveLength(1); expect(now().assets).toHaveLength(0)
    open(film('quarter')); await go('duduk', 'tempat', 1, { gear: false }); expect(imgs()).toHaveLength(0)
  })
  for (const dir of ['kanan', 'kiri', 'tempat'] as const) for (const k of [1, 0.8]) it(`naik motor ${dir} x${k}: tangan di setang dan pinggul di jok sepanjang jalan`, async () => {
    const p = film('front', k); open(p); const end = await go('motor', dir, 5), s = scene(), l = man(s), bike = imgs()[0], u = k * 0.8; expect(bike.follow).toMatchObject({ who: 'a', from: 0, to: end })
    const x = (f: number) => evalTransform(l.tracks.transform, f).x; if (dir === 'tempat') expect(x(end)).toBe(-300); else expect((x(end) + 300) * (dir === 'kiri' ? -1 : 1)).toBeGreaterThan(1500 * u)
    for (let f = 16; f <= end; f += 7) {
      const m = imageMat(chars(now()), s, bike, f, 24), box = { x: 90, y: 320 }, on = (q: Pt) => at(m, q.x - box.x, q.y + box.y), grip = spot(now(), l, f, (r, bm) => pivotPos(r, bm, 'handR')), hip = spot(now(), l, f, (r, bm) => pivotPos(r, bm, 'hip')), g = on(RIDE.grip), j = on({ x: 0, y: -RIDE.seat - 34 })
      expect(Math.hypot(grip.x - g.x, grip.y - g.y), `setang ${f}`).toBeLessThan(12); expect(Math.hypot(hip.x - j.x, hip.y - j.y), `jok ${f}`).toBeLessThan(10)
    }
  })
  it('roda berputar sesuai jarak tempuh, tetap sama walau adegan dipotong di mana pun', async () => {
    for (const dir of ['kanan', 'kiri', 'tempat'] as const) {
      open(film('side')); const end = await go('motor', dir, 6), p = now(), s = scene(), L = imgs()[0], spin = (q: Scene, l: ImageLayer, f: number) => { const m = imageMat(chars(p), q, l, f, 24); return { m, a: spinAngle(m, RIDE.wheel, l, f, 24) } }
      const turn = (spin(s, L, 100).a - spin(s, L, 60).a), gone = Math.abs(spin(s, L, 100).m[4] - spin(s, L, 60).m[4]); if (dir !== 'tempat') expect((turn * Math.PI * RIDE.wheel * matScale(spin(s, L, 60).m)) / 180).toBeCloseTo(gone, 3); expect(turn).toBeGreaterThan(100)
      for (const cut of [5, 30, 90, end + 20]) { const [a, b] = cutScene(p, s, cut, 'B'), A = imgs(a)[0], B = imgs(b)[0]; for (let f = 0; f < 240; f += 9) { const o = spin(s, L, f), n = f < cut ? spin(a, A, f) : spin(b, B, f - cut); o.m.forEach((v, i) => expect(n.m[i], `${dir} potong ${cut} frame ${f}`).toBeCloseTo(v, 1)); if (f <= end) expect(((n.a - o.a) % 360 + 540) % 360 - 180, `${dir} roda ${f}`).toBeCloseTo(0, 0) } }
    }
  })
  it('disambung: motornya satu, dan berhenti pelan hanya di ujung perjalanan', async () => {
    open(film('side')); const a = await go('motor', 'kanan', 3), b = await go('motor', 'kanan', 3); expect(imgs()).toHaveLength(1); expect(imgs()[0].follow!.to).toBe(b); expect(b).toBeGreaterThan(a)
    await go('berdiri'); await go('jalan', 'kanan', 1); const m = (f: number) => imageMat(chars(now()), scene(), imgs()[0], f, 24)[4]; expect(m(b + 40)).toBeCloseTo(m(b), 3) // turun dan jalan: motornya parkir
  })
  it('yang dibonceng tetap di jok belakang, dan butuh penyetir', async () => {
    open(film('front', 1, true)); await go('dibonceng', 'tempat', 3, {}, 'b'); expect(man(scene(), 'b').tracks.pose).toHaveLength(1)
    const end = await go('motor', 'kiri', 5); set({ frame: 0 }); await go('dibonceng', 'tempat', 5, {}, 'b'); const s = scene(), a = man(s), b = man(s, 'b'); expect(evalView(b.tracks.view, 30)).toMatchObject({ view: 'side', flip: true }); expect(s.layers.indexOf(b)).toBeLessThan(s.layers.indexOf(a)); expect(s.layers.indexOf(imgs()[0])).toBeLessThan(s.layers.indexOf(b))
    for (let f = 16; f <= end; f += 5) expect(evalTransform(b.tracks.transform, f).x - evalTransform(a.tracks.transform, f).x).toBeCloseTo(-RIDE.back.x * matScale(imageMat(chars(now()), s, imgs()[0], f, 24)), 0)
  })
  it('gelas hanya ada selama ngopi dan selalu di telapak', async () => {
    open(film('side')); set({ frame: 24 }); const end = await go('ngopi', 'tempat', 5), cup = imgs()[0], op = (f: number) => evalTransform(cup.tracks.transform, f).opacity; expect([op(23), op(24), op(end), op(end + 1)]).toEqual([0, 1, 1, 0])
    for (let f = 30; f < end; f += 6) { const m = imageMat(chars(now()), scene(), cup, f, 24), h = spot(now(), man(scene()), f, (r, bm) => pivotPos(r, bm, 'handR')); expect(Math.hypot(m[4] - h.x, m[5] - h.y)).toBeLessThan(75) }
  })
  it('gambar bawaan yang diganti dipakai lagi di gerakan berikutnya', async () => {
    open(film('side')); await go('motor', 'kanan', 2); const w = () => { const l = imgs().at(-1)!, a = now().assets.find((x) => x.id === l.assetId)!; return a.w * l.tracks.transform[0].scale }, lebar = w(); swapImage(imgs()[0].id, { id: 'bebek', name: 'Bebek', kind: 'image', file: 'x.png', w: 1000, h: 700 }); expect(w()).toBeCloseTo(lebar, 0)
    await go('motor', 'kanan', 2); expect(imgs()).toHaveLength(1); await go('berdiri'); await go('jalan', 'kanan', 1); await go('motor', 'kanan', 1); expect(imgs()).toHaveLength(2); expect(imgs().every((l) => l.assetId === 'bebek')).toBe(true)
  })
})
describe('gambar menempel ke tokoh', () => {
  const same = (a: Mat, b: Mat) => a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 1))
  it('ditempel, dipindah ke tangan, dan dilepas tanpa bergeser, juga saat tokohnya menghadap kiri', () => {
    for (const flip of [false, true]) { const p = film('side'), s = p.scenes[0]; man(s).tracks.view[0].flip = flip; const l: ImageLayer = { id: 'i', type: 'image', name: 'x', assetId: 'x', tracks: { transform: [{ f: 0, x: 120, y: 40, scale: 0.6, rot: 25, opacity: 1 }] } }; s.layers.push(l)
      const m0 = imageMat(chars(p), s, l, 10, 24), a = attach(chars(p), s, l, { who: 'a', from: 0 }, 10, 24), b = attach(chars(p), s, a, { who: 'a', from: 0, hand: 'R' }, 10, 24), c = detach(chars(p), s, b, 10, 24); same(m0, imageMat(chars(p), s, a, 10, 24)); same(m0, imageMat(chars(p), s, b, 10, 24)); same(m0, imageMat(chars(p), s, c, 10, 24)); expect(c.follow).toBeUndefined(); expect(!!c.flip).toBe(false) }
  })
  it('tokoh dihapus: motornya tetap di tempat; adegan lanjutan membawa motornya; ganti fps tidak menggeser', async () => {
    open(film('side')); const end = await go('motor', 'kanan', 4), f = end, m0 = imageMat(chars(now()), scene(), imgs()[0], f, 24), next = snapshotScene(scene(), f, 'L', 48, now()); same(m0, imageMat(chars(now()), next, imgs(next)[0], 0, 24)); same(m0, imageMat(chars(now()), next, imgs(next)[0], 40, 24))
    set({ frame: f }); removeLayer('la'); same(m0, imageMat(chars(now()), scene(), imgs()[0], 0, 24)); undo(); const t = 2, before = imageMat(chars(now()), scene(), imgs()[0], t * 24, 24); setFps(30); before.forEach((v, i) => expect(Math.abs(imageMat(chars(now()), scene(), imgs()[0], t * 30, 30)[i] - v)).toBeLessThan(8))
  })
})
