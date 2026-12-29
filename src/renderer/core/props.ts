import { uid, type Asset, type ViewName } from '../../shared/types'

// Benda bawaan untuk gerakan yang butuh benda. Digambar dalam satuan tokoh: (0, 0) di lantai tepat di bawah pinggul, menghadap ke kanan.
export type PropKind = 'motor' | 'kursi' | 'bangku' | 'kasur' | 'kopi' | 'hp' | 'piring'
interface Art { label: string; box: [number, number, number, number]; svg: string; spin?: { x: number; y: number; r: number; svg: string } []; hand?: true }
const INK = '#1b1519'
const P = (d: string, fill: string, sw = 5) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`
const L = (d: string, sw = 5, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`
const F = (d: string, fill: string, o = 1) => `<path d="${d}" fill="${fill}" fill-opacity="${o}"/>`
const E = (x: number, y: number, rx: number, ry: number, fill: string, sw = 5) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`

/** Titik motor yang dipakai pose pengendara, dalam satuan tokoh berkaki 394. */
export const RIDE = { seat: 384, grip: { x: 176, y: -508 }, foot: { x: 158, y: -204 }, back: { x: -128, seat: 402, foot: { x: -62, y: -196 } }, wheel: 108 }
export const SIT = { kursi: 204, bangku: 190, kasur: 62 }

const wheel = E(0, 0, 103, 103, '#26262b') + E(0, 0, 72, 72, '#a4a9af', 4) + E(0, 0, 60, 60, '#33363c', 3) + [0, 72, 144, 216, 288].map((a) => `<g transform="rotate(${a})">${P('M-9,-8 L-6,-64 L10,-64 L7,-8 Z', '#c3c8cd', 3)}</g>`).join('') + E(0, 0, 17, 17, '#e3e6e8', 4)
const red = '#c8433a', deep = '#9c2f2b'
const motor: Art = {
  label: 'Motor matic', box: [-350, -650, 880, 660], spin: [{ x: -196, y: -108, r: 108, svg: wheel }, { x: 404, y: -108, r: 108, svg: wheel }],
  svg:
    // mesin, lengan ayun, standar
    P('M-214,-126 L-190,-150 L-30,-190 L66,-176 L70,-120 L-20,-104 L-196,-92 Z', '#5b5f66') + E(-26, -146, 33, 33, '#83888f', 4) + E(-26, -146, 13, 13, '#5b5f66', 3) + L('M-196,-108 L-232,-262', 13) + L('M-196,-108 L-232,-262', 6, '#d9b04a')
    // knalpot
    + P('M-320,-128 L-150,-104 C-138,-102 -138,-82 -152,-80 L-314,-88 C-328,-94 -330,-122 -320,-128 Z', '#8d9299') + L('M-150,-92 L-40,-108 L10,-128', 8)
    // garpu dan setang
    + L('M326,-262 L404,-108', 24) + L('M326,-262 L404,-108', 13, '#b9bec4') + L('M236,-520 L318,-290', 16)
    // dek kaki
    + P('M24,-176 L262,-176 L300,-196 L306,-158 L270,-146 L20,-140 Z', '#3b3e45')
    // spatbor depan
    + P('M288,-178 C300,-262 440,-292 520,-176 C476,-216 420,-232 376,-226 C340,-220 312,-204 288,-178 Z', red)
    // tameng depan
    + P('M222,-512 L272,-520 C318,-470 350,-396 362,-334 C368,-292 352,-250 326,-222 L300,-164 L262,-164 C280,-240 262,-372 222,-512 Z', red) + F('M228,-500 C268,-378 284,-248 270,-168 L286,-168 C300,-250 284,-380 246,-506 Z', deep) + L('M312,-442 C332,-398 340,-352 336,-300', 4) + P('M330,-392 C352,-372 366,-346 366,-322 L340,-326 C340,-350 338,-372 330,-392 Z', '#fff2bf', 4)
    // badan belakang
    + P('M-322,-384 C-300,-398 -260,-394 -200,-384 L40,-362 C74,-356 78,-322 70,-286 L54,-172 L-26,-166 C-44,-214 -96,-248 -170,-250 C-230,-250 -292,-300 -322,-384 Z', red) + F('M-296,-352 C-200,-342 -60,-330 62,-328 L58,-300 C-60,-300 -180,-304 -268,-322 Z', deep) + L('M-150,-292 L20,-276', 4, '#f3d9d4')
    // jok
    + P('M-312,-396 C-296,-424 -220,-424 -170,-412 C-130,-402 -96,-392 -40,-392 C10,-392 54,-390 66,-372 C70,-358 54,-350 30,-350 L-296,-374 C-314,-376 -318,-386 -312,-396 Z', '#2b2b31') + L('M-262,-406 C-220,-408 -170,-398 -118,-384', 3, '#5a5b63')
    // lampu belakang, pegangan, pelat
    + P('M-322,-384 L-342,-372 L-318,-334 L-300,-352 Z', '#ff6b57', 4) + L('M-318,-400 C-338,-420 -300,-436 -268,-428', 8) + P('M-312,-334 L-278,-318 L-290,-282 L-322,-298 Z', '#e9e7e2', 3.5)
    // kepala setang, lampu, spion, gagang
    + P('M206,-546 C230,-566 284,-560 300,-530 C306,-512 292,-498 272,-498 L216,-500 C200,-508 198,-536 206,-546 Z', red) + P('M284,-546 C306,-536 312,-516 296,-502 C284,-508 280,-530 284,-546 Z', '#fff2bf', 4) + L('M236,-552 L214,-606', 6) + P('M184,-634 C206,-640 232,-632 238,-618 C236,-602 204,-598 188,-606 C178,-614 178,-628 184,-634 Z', '#8fb2c2', 4)
    + L('M226,-526 L184,-520', 20) + L('M222,-526 L188,-521', 11, '#4a4c54') + L('M232,-512 L178,-498', 5),
}
const wood = '#a9713f', woodDark = '#83532b'
const kursiSisi: Art = { label: 'Kursi kayu, samping', box: [-130, -470, 250, 480], svg:
  P('M58,-190 L82,-190 L88,-2 L66,-2 Z', woodDark) + P('M-88,-190 L-62,-190 L-74,-2 L-98,-2 Z', woodDark) + L('M-78,-90 L72,-90', 13) + L('M-78,-90 L72,-90', 5, wood)
  + P('M-96,-204 L-116,-440 C-114,-454 -94,-454 -90,-442 L-70,-204 Z', wood) + P('M-102,-206 L92,-206 C102,-206 102,-178 92,-178 L-98,-178 C-108,-180 -110,-204 -102,-206 Z', wood) }
const kursiDepan: Art = { label: 'Kursi kayu, depan', box: [-140, -470, 280, 480], svg:
  P('M-112,-190 L-114,-444 C-112,-456 -90,-456 -88,-444 L-86,-190 Z', wood) + P('M112,-190 L114,-444 C112,-456 90,-456 88,-444 L86,-190 Z', wood) + P('M-90,-430 Q0,-452 90,-430 L90,-388 Q0,-408 -90,-388 Z', wood) + P('M-88,-340 Q0,-356 88,-340 L88,-304 Q0,-320 -88,-304 Z', wood)
  + P('M-112,-180 L-88,-180 L-94,-2 L-116,-2 Z', woodDark) + P('M112,-180 L88,-180 L94,-2 L116,-2 Z', woodDark) + P('M-120,-212 L120,-212 C130,-210 130,-176 120,-174 L-120,-174 C-130,-176 -130,-210 -120,-212 Z', wood) }
const bangku: Art = { label: 'Bangku panjang', box: [-262, -205, 524, 215], svg:
  P('M-206,-170 L-178,-170 L-196,-2 L-226,-2 Z', woodDark) + P('M206,-170 L178,-170 L196,-2 L226,-2 Z', woodDark) + L('M-196,-84 L196,-84', 16) + L('M-196,-84 L196,-84', 7, woodDark)
  + P('M-248,-192 L248,-192 C258,-190 258,-162 248,-160 L-248,-160 C-258,-162 -258,-190 -248,-192 Z', wood) + L('M-214,-178 L-60,-179 M-20,-175 L150,-176', 2.5, woodDark) }
const kasur: Art = { label: 'Kasur dan bantal', box: [-560, -140, 1080, 150], svg:
  P('M-534,-62 C-546,-60 -548,-6 -534,-4 L490,-4 C504,-6 502,-60 490,-62 Z', '#7f95b2') + [-440, -300, -160, -20, 120, 260, 400].map((x) => F(`M${x},-60 L${x + 34},-60 L${x + 34},-6 L${x},-6 Z`, '#e8e3d6', 0.8)).join('') + L('M-534,-34 L492,-34', 2.5)
  + P('M-532,-112 C-500,-126 -380,-126 -346,-110 C-330,-98 -332,-70 -346,-60 C-390,-50 -490,-50 -530,-60 C-546,-72 -546,-102 -532,-112 Z', '#f4efe3') + L('M-520,-100 C-506,-94 -500,-88 -494,-78 M-360,-98 C-370,-92 -376,-86 -380,-78', 3) }
const kopi: Art = { label: 'Segelas kopi', hand: true, box: [-50, -70, 110, 110], svg:
  L('M26,-26 C58,-30 58,16 24,12', 13) + L('M26,-26 C58,-30 58,16 24,12', 6, '#e6eef0') + F('M-32,-52 L32,-52 L25,28 L-25,28 Z', '#e6eef0', 0.92) + F('M-29,-32 L29,-32 L24.5,22 L-24.5,22 Z', '#3a2218') + F('M-29,-32 L29,-32 L28,-24 L-28,-24 Z', '#7a5236') + L('M-32,-52 L32,-52 L25,28 L-25,28 Z', 4.5) + L('M-19,-42 L-15,14', 4, '#ffffff') }
const hp: Art = { label: 'HP', hand: true, box: [-34, -72, 68, 118], svg: P('M-22,-62 L22,-62 C28,-62 30,-58 30,-54 L30,30 C30,36 26,38 22,38 L-22,38 C-28,38 -30,34 -30,30 L-30,-54 C-30,-60 -26,-62 -22,-62 Z', '#2c3440', 4.5) + E(-14, -45, 8, 8, '#5f7285', 3) + E(-14, -24, 6, 6, '#5f7285', 3) + L('M18,-50 L18,22', 3, '#566273') }
const hpSisi: Art = { label: 'HP, dari samping', hand: true, box: [-40, -72, 80, 118], svg: `<g transform="rotate(16)">${P('M-9,-60 L7,-60 L7,36 L-9,36 Z', '#2c3440', 4.5)}${L('M-9,-50 L-9,26', 4, '#a9dcec')}</g>` }
const piring: Art = { label: 'Sepiring nasi', hand: true, box: [-90, -80, 180, 110], svg: P('M-42,-14 C-44,-58 -14,-68 6,-64 C34,-60 46,-38 42,-14 Z', '#fbf8ef', 4) + P('M22,-18 C22,-40 46,-46 58,-34 C66,-24 60,-14 56,-12 Z', '#b0622d', 4) + P('M-60,-14 C-60,-28 -44,-34 -34,-26 C-28,-20 -30,-14 -30,-14 Z', '#5c9a4a', 4) + P('M-80,-18 L80,-18 C74,8 40,18 0,18 C-40,18 -74,8 -80,-18 Z', '#dfe7ea', 4.5) + L('M-54,-4 C-30,6 30,6 54,-4', 3) }

const ART = { motor, 'kursi-sisi': kursiSisi, 'kursi-depan': kursiDepan, bangku, kasur, kopi, hp, 'hp-sisi': hpSisi, piring }
type ArtName = keyof typeof ART
export const PROP_LABEL: Record<PropKind, string> = { motor: 'motornya', kursi: 'kursinya', bangku: 'bangkunya', kasur: 'kasurnya', kopi: 'gelas kopinya', hp: 'HP-nya', piring: 'piringnya' }

export interface Placed { art: ArtName; x: number; y: number; scale: number; flip?: boolean; hand?: 'L' | 'R'; front: boolean } // front: digambar di depan tokoh
/** Letak benda terhadap tokoh. u: besar tokoh ini dibanding tokoh bawaan. head: arah kepala waktu berbaring. */
export function place(kind: PropKind, view: ViewName, u: number, head: 1 | -1 = -1, hand: 'L' | 'R' = 'R'): Placed {
  const side = view === 'side' || view === 'quarter', art: ArtName = kind === 'kursi' ? (side ? 'kursi-sisi' : 'kursi-depan') : kind === 'hp' && view === 'side' ? 'hp-sisi' : kind, a: Art = ART[art], [x, y, w, h] = a.box, flip = kind === 'kasur' && head > 0
  const cx = (x + w / 2) * (flip ? -1 : 1) + (kind === 'bangku' && side ? -70 : 0), hold = a.hand && { hand, x: (view === 'back' ? -1 : 1) * cx * u }
  return { art, x: +(cx * u).toFixed(1), y: +((y + h / 2) * u).toFixed(1), scale: +u.toFixed(4), front: a.hand ? view !== 'back' : view === 'back' && kind !== 'kasur', ...(flip ? { flip } : {}), ...(hold || {}) }
}
const doc = (box: number[], svg: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${box[2]}" height="${box[3]}" viewBox="${box.join(' ')}">${svg}</svg>`
/** Simpan gambar benda ke folder project. Benda yang sudah pernah dipakai tidak disimpan dua kali. */
export async function stockAsset(name: ArtName, have: Asset[]): Promise<Asset[]> {
  const old = have.find((a) => a.stock === name); if (old) return [old, ...have.filter((a) => old.spin?.some((s) => s.assetId === a.id))]
  const a: Art = ART[name], [x, y, w, h] = a.box, parts: Asset[] = [], done = new Map<string, string>()
  const spin = []; for (const s of a.spin ?? []) {
    let id = done.get(s.svg)
    if (!id) { const d = s.r * 2; id = uid(); done.set(s.svg, id); parts.push({ id, name: `${a.label}, roda`, kind: 'part', w: d, h: d, file: await window.api.writeAsset(`${name}-roda.svg`, doc([-s.r, -s.r, d, d], s.svg)) }) }
    spin.push({ assetId: id, x: s.x - x - w / 2, y: s.y - y - h / 2, r: s.r })
  }
  return [{ id: uid(), name: a.label, kind: 'image', w, h, stock: name, file: await window.api.writeAsset(`${name}.svg`, doc(a.box, a.svg)), ...(spin.length ? { spin } : {}) }, ...parts]
}
export const ARTS = Object.keys(ART) as ArtName[]
/** Untuk pratinjau: gambar utuh beserta rodanya. */
export const wholeSvg = (n: ArtName) => { const a: Art = ART[n]; return doc(a.box, (a.spin ?? []).map((s) => `<g transform="translate(${s.x} ${s.y})">${s.svg}</g>`).join('') + a.svg) }
