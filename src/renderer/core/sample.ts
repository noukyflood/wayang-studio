// Tokoh bawaan. Digambar sebagai SVG per bagian supaya tetap tajam saat close-up dan warnanya bisa diganti.
import type { Bone, FaceRig, Joint, Pt, ViewName, ViewRig } from '../../shared/types'

export interface Palette { skin: string; hair: string; shirt: string; tee: string; pants: string; shoes: string }
export type Hair = 'pendek' | 'panjang'
export const PALETTES: { name: string; hair: Hair; p: Palette }[] = [
  { name: 'Bima', hair: 'pendek', p: { skin: '#d79a6b', hair: '#2a2130', shirt: '#b4483a', tee: '#f1e9da', pants: '#33415c', shoes: '#2d2a32' } },
  { name: 'Sari', hair: 'panjang', p: { skin: '#e3b087', hair: '#3a2320', shirt: '#2f8f83', tee: '#fbf3e4', pants: '#4a3b57', shoes: '#c9c2b8' } },
  { name: 'Joko', hair: 'pendek', p: { skin: '#b97a4e', hair: '#17171c', shirt: '#d49a2a', tee: '#3b3a42', pants: '#4b5a44', shoes: '#5b3f2c' } },
]

const INK = '#1b1519'
const SW = 5
export interface RawPart { name: string; bone: Bone; z: number; box: [number, number, number, number]; svg: string; shade?: number }
export interface RawView { joints: Record<Joint, Pt>; parts: RawPart[]; face: FaceRig }

const dark = (hex: string, k = 0.84) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')
const n = (v: number) => +v.toFixed(1)
const P = (d: string, fill: string, sw = SW, extra = '') => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`
const L = (d: string, sw = 3) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`
const F = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`

/** Kapsul meruncing. open = ujung awal tanpa garis, supaya sendi menyambung mulus saat menekuk. */
function limb(a: Pt, r1: number, b: Pt, r2: number, fill: string, open = true) {
  const t = Math.atan2(b.y - a.y, b.x - a.x), nx = -Math.sin(t), ny = Math.cos(t)
  const p1 = `${n(a.x + nx * r1)},${n(a.y + ny * r1)}`, p2 = `${n(b.x + nx * r2)},${n(b.y + ny * r2)}`, p3 = `${n(b.x - nx * r2)},${n(b.y - ny * r2)}`, p4 = `${n(a.x - nx * r1)},${n(a.y - ny * r1)}`
  const body = `M${p1} L${p2} A${r2},${r2} 0 0 0 ${p3} L${p4} A${r1},${r1} 0 0 0 ${p1} Z`
  return open ? F(body, fill) + L(`M${p1} L${p2} A${r2},${r2} 0 0 0 ${p3} L${p4}`, SW) : P(body, fill)
}
const boxOf = (pts: Pt[], pad: number): [number, number, number, number] => {
  const x = Math.min(...pts.map((p) => p.x)) - pad, y = Math.min(...pts.map((p) => p.y)) - pad
  return [n(x), n(y), n(Math.max(...pts.map((p) => p.x)) + pad - x), n(Math.max(...pts.map((p) => p.y)) + pad - y)]
}
const mid = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

function arm(s: 'L' | 'R', J: Record<Joint, Pt>, c: Palette, z: number, thumb: number, shade?: number): RawPart[] {
  const sh = J[`shoulder${s}`], el = J[`elbow${s}`], wr = J[`wrist${s}`], ht = J[`handTip${s}`]
  const sl = mid(sh, el, 0.62)
  const { x, y } = wr, k = thumb
  const X = (v: number) => n(x + v * k), Y = (v: number) => n(y + v)
  const hand = F(`M${X(-13)},${Y(-8)} L${X(13)},${Y(-8)} L${X(16)},${Y(20)} L${X(-16)},${Y(20)} Z`, c.skin)
    + P(`M${X(11)},${Y(4)} C${X(24)},${Y(12)} ${X(28)},${Y(28)} ${X(23)},${Y(38)} C${X(19)},${Y(44)} ${X(13)},${Y(38)} ${X(13)},${Y(28)}`, c.skin, 4)
    + F(`M${X(-13)},${Y(-6)} C${X(-19)},${Y(14)} ${X(-18)},${Y(36)} ${X(-14)},${Y(50)} C${X(-10)},${Y(63)} ${X(8)},${Y(63)} ${X(12)},${Y(49)} C${X(16)},${Y(34)} ${X(15)},${Y(12)} ${X(12)},${Y(-6)} Z`, c.skin)
    + L(`M${X(-14)},${Y(0)} C${X(-19)},${Y(14)} ${X(-18)},${Y(36)} ${X(-14)},${Y(50)} C${X(-10)},${Y(63)} ${X(8)},${Y(63)} ${X(12)},${Y(49)} C${X(14)},${Y(42)} ${X(15)},${Y(34)} ${X(15)},${Y(28)}`, 4)
    + L(`M${X(-6)},${Y(38)} L${X(-5)},${Y(55)} M${X(3)},${Y(38)} L${X(3)},${Y(56)}`, 2.6)
  return [
    { name: 'Lengan atas', bone: `arm${s}`, z, shade, box: boxOf([sh, el], 36), svg: limb(sh, 19, el, 17, c.skin, false) + limb(sh, 27, sl, 25, c.shirt, false) + L(`M${n(sl.x - 20)},${n(sl.y + 8)} Q${n(sl.x)},${n(sl.y + 16)} ${n(sl.x + 20)},${n(sl.y + 8)}`, 2.5) },
    { name: 'Lengan bawah', bone: `fore${s}`, z: z + 1, shade, box: boxOf([el, wr], 26), svg: limb(el, 17, wr, 13, c.skin) },
    { name: 'Tangan', bone: `hand${s}`, z: z + 2, shade, box: boxOf([wr, ht], 34), svg: hand },
  ]
}

function leg(s: 'L' | 'R', J: Record<Joint, Pt>, c: Palette, z: number, shoe: 'front' | 'quarter' | 'side' | 'back', dir: number, shade?: number): RawPart[] {
  const h = J[`hip${s}`], k = J[`knee${s}`], a = J[`ankle${s}`]
  const X = (v: number) => n(a.x + v * dir), Y = (v: number) => n(v)
  let foot = ''
  if (shoe === 'front' || shoe === 'back') {
    foot = P(`M${X(-17)},${Y(-52)} L${X(17)},${Y(-52)} C${X(20)},${Y(-34)} ${X(28)},${Y(-22)} ${X(28)},${Y(-8)} L${X(-24)},${Y(-8)} C${X(-26)},${Y(-22)} ${X(-20)},${Y(-34)} ${X(-17)},${Y(-52)} Z`, c.shoes)
      + P(`M${X(-26)},${Y(-10)} L${X(30)},${Y(-10)} L${X(29)},${Y(-2)} L${X(-25)},${Y(-2)} Z`, '#f3efe6', 3.5)
      + (shoe === 'front' ? L(`M${X(-9)},${Y(-34)} L${X(11)},${Y(-34)} M${X(-9)},${Y(-26)} L${X(13)},${Y(-26)}`, 2.6).replace(INK, '#f3efe6') : L(`M${X(2)},${Y(-46)} L${X(2)},${Y(-14)}`, 2.6))
  } else {
    const len = shoe === 'side' ? 62 : 46
    foot = P(`M${X(-19)},${Y(-54)} L${X(17)},${Y(-54)} C${X(20)},${Y(-38)} ${X(len - 14)},${Y(-36)} ${X(len)},${Y(-18)} L${X(len)},${Y(-8)} L${X(-23)},${Y(-8)} C${X(-26)},${Y(-24)} ${X(-22)},${Y(-40)} ${X(-19)},${Y(-54)} Z`, c.shoes)
      + P(`M${X(-25)},${Y(-10)} L${X(len + 3)},${Y(-10)} L${X(len + 1)},${Y(-2)} L${X(-24)},${Y(-2)} Z`, '#f3efe6', 3.5)
      + L(`M${X(14)},${Y(-42)} L${X(24)},${Y(-32)} M${X(22)},${Y(-40)} L${X(32)},${Y(-29)}`, 2.6).replace(INK, '#f3efe6')
  }
  return [
    { name: 'Kaki', bone: `foot${s}`, z, shade, box: [n(Math.min(X(-34), X(72))), -66, 106, 70], svg: foot },
    { name: 'Paha', bone: `leg${s}`, z: z + 1, shade, box: boxOf([h, k], 42), svg: limb(h, 35, k, 26, c.pants, false) },
    { name: 'Betis', bone: `shin${s}`, z: z + 2, shade, box: boxOf([k, a], 34), svg: limb(k, 26, { x: a.x, y: a.y - 14 }, 23, c.pants) + L(`M${n(k.x - 12)},${n(k.y + 4)} Q${n(k.x)},${n(k.y + 10)} ${n(k.x + 9)},${n(k.y + 3)}`, 2.5) },
  ]
}

const pt = (x: number, y: number): Pt => ({ x, y })
type Half = [number, number][]
/** Sendi: hip, shoulder, elbow, wrist, tip, pangkal paha, lutut, mata kaki, jari (x saja yang beda per sudut). */
function joints(R: number[], Lx: number[], neckX: number, topX: number): Record<Joint, Pt> {
  const Y = [-690, -562, -446, -388, -430, -232, -44, -8]
  const h = (v: number[]): Half => v.map((x, i) => [x, Y[i]])
  const r = h(R), l = h(Lx), g = (a: Half, i: number) => pt(a[i][0], a[i][1])
  return {
    hip: pt(0, -438), neck: pt(neckX, -728), headTop: pt(topX, -915),
    shoulderR: g(r, 0), elbowR: g(r, 1), wristR: g(r, 2), handTipR: g(r, 3), hipR: g(r, 4), kneeR: g(r, 5), ankleR: g(r, 6), toeR: g(r, 7),
    shoulderL: g(l, 0), elbowL: g(l, 1), wristL: g(l, 2), handTipL: g(l, 3), hipL: g(l, 4), kneeL: g(l, 5), ankleL: g(l, 6), toeL: g(l, 7),
  }
}
const HB: [number, number, number, number] = [-125, -965, 250, 265]
const TB: [number, number, number, number] = [-110, -790, 220, 400]

export function buildSample(view: ViewName, c: Palette, hair: Hair): RawView {
  const sk = c.skin, sd = dark(sk, 0.86), hr = c.hair, st = dark(c.shirt), long = hair === 'panjang'
  const pelvis = (w: number, x = 0): RawPart => ({ name: 'Pinggul', bone: 'hip', z: 14, box: [-90, -480, 180, 130], svg: F(`M${x - w},-472 L${x + w},-472 L${x + w + 2},-400 Q${x},-372 ${x - w - 2},-400 Z`, c.pants) })
  const neck = (x: number): RawPart => ({ name: 'Leher', bone: 'torso', z: 22, box: [-60, -790, 120, 110], svg: P(`M${x - 20},-776 L${x - 22},-722 Q${x},-696 ${x + 22},-722 L${x + 20},-776 Z`, sk) + F(`M${x - 18},-752 Q${x + 4},-722 ${x + 19},-746 L${x + 19},-768 L${x - 18},-768 Z`, sd) })
  const face: FaceRig = { show: true, z: 42, eyes: pt(0, -822), gap: 54, eyeSize: 39, far: 1, squash: 1, mouth: pt(0, -766), mouthSize: 50, cover: false, coverSize: 1, skin: sk, brow: hr }

  if (view === 'front') {
    const J = joints([-72, -86, -94, -96, -32, -35, -37, -46], [72, 86, 94, 96, 32, 35, 37, 46], 0, 0)
    const collar = P('M-24,-728 L-46,-714 L-24,-668 L-8,-698 Z', c.shirt, 4) + P('M24,-728 L46,-714 L24,-668 L8,-698 Z', c.shirt, 4)
    return {
      joints: J, face,
      parts: [
        ...leg('R', J, c, 8, 'front', -1), ...leg('L', J, c, 8.5, 'front', 1), { ...pelvis(58), z: 7 },
        { name: 'Badan', bone: 'torso', z: 20, box: TB, svg:
          F('M-24,-730 L24,-730 L52,-700 L54,-412 L-54,-412 L-52,-700 Z', c.tee) + L('M-22,-716 Q0,-692 22,-716', 3.5)
          + P('M-24,-730 C-50,-722 -78,-716 -88,-700 C-84,-640 -68,-560 -67,-408 L-22,-404 C-26,-500 -16,-600 -14,-690 Z', c.shirt)
          + P('M24,-730 C50,-722 78,-716 88,-700 C84,-640 68,-560 67,-408 L22,-404 C26,-500 16,-600 14,-690 Z', c.shirt)
          + F('M-66,-412 L-64,-500 C-56,-470 -54,-440 -50,-411 Z', st) + F('M66,-412 L64,-500 C56,-470 54,-440 50,-411 Z', st)
          + L('M36,-622 L62,-622 L60,-590 L38,-590 Z', 2.8) + collar },
        neck(0),
        ...(long ? [{ name: 'Rambut belakang', bone: 'head' as Bone, z: 6, box: [-125, -965, 250, 340] as RawPart['box'], svg: P('M-62,-880 C-96,-830 -84,-740 -92,-668 C-60,-640 -30,-650 0,-648 C30,-650 60,-640 92,-668 C84,-740 96,-830 62,-880 Z', dark(hr, 0.8)) }] : []),
        { name: 'Kepala', bone: 'head', z: 40, box: HB, svg:
          P('M-58,-832 C-76,-838 -76,-796 -56,-796 Z', sk) + P('M58,-832 C76,-838 76,-796 56,-796 Z', sk) + L('M-65,-822 Q-60,-816 -62,-808 M65,-822 Q60,-816 62,-808', 2.4)
          + P('M-59,-856 C-61,-806 -52,-770 -30,-748 C-14,-733 14,-733 30,-748 C52,-770 61,-806 59,-856 C57,-912 -57,-912 -59,-856 Z', sk)
          + F(long ? 'M-58,-838 C-46,-850 -16,-868 -4,-890 C8,-870 30,-852 56,-844 L56,-880 L-4,-906 L-56,-880 Z' : 'M-56,-862 C-40,-838 40,-838 56,-862 L56,-880 L-56,-880 Z', sd) + L('M4,-806 C10,-798 11,-789 2,-787 C-2,-786 -6,-788 -7,-790', 3) },
        { name: 'Rambut', bone: 'head', z: 44, box: HB, svg: long
          ? P('M-66,-800 C-78,-850 -72,-934 0,-938 C72,-934 78,-850 66,-800 C60,-812 58,-838 50,-858 C26,-866 6,-884 -4,-902 C-14,-880 -38,-862 -52,-856 C-58,-838 -60,-814 -66,-800 Z', hr) + L('M-4,-902 C-2,-914 4,-924 14,-930', 2.6)
          : P('M-62,-822 C-72,-856 -74,-888 -58,-910 L-70,-918 C-54,-924 -46,-930 -40,-944 L-26,-930 C-14,-940 0,-946 16,-950 L16,-936 C32,-938 46,-934 58,-922 L46,-918 C68,-904 74,-866 62,-822 C58,-834 57,-846 54,-862 C44,-858 38,-864 34,-874 C24,-858 8,-856 -2,-874 C-12,-856 -30,-854 -36,-870 C-42,-860 -50,-858 -54,-862 C-57,-846 -58,-834 -62,-822 Z', hr) },
        ...arm('R', J, c, 50, 1), ...arm('L', J, c, 53, -1),
      ],
    }
  }
  if (view === 'quarter') {
    const J = joints([-58, -70, -74, -70, -24, -26, -28, 4], [56, 62, 66, 70, 26, 30, 32, 64], 4, 0)
    return {
      joints: J, face: { ...face, eyes: pt(20, -822), gap: 47, far: 0.74, squash: 0.94, mouth: pt(22, -766), mouthSize: 48 },
      parts: [
        ...arm('L', J, c, 1, 1, 0.9),
        ...leg('L', J, c, 8, 'quarter', 1, 0.92), ...leg('R', J, c, 11, 'quarter', 1), { ...pelvis(50, 1), z: 7 },
        { name: 'Badan', bone: 'torso', z: 20, box: TB, svg:
          F('M-14,-730 L30,-728 L58,-700 L52,-412 L-30,-412 L-40,-700 Z', c.tee) + L('M-8,-716 Q16,-694 34,-714', 3.5)
          + P('M-18,-732 C-42,-724 -66,-716 -76,-698 C-74,-640 -62,-560 -60,-408 L0,-404 C-2,-500 8,-600 8,-690 Z', c.shirt)
          + P('M30,-730 C46,-724 62,-716 70,-700 C70,-640 60,-560 58,-408 L38,-404 C42,-500 38,-600 32,-690 Z', c.shirt)
          + F('M-59,-412 L-57,-500 C-46,-470 -44,-440 -40,-410 Z', st)
          + P('M-16,-732 L-36,-716 L-8,-668 L6,-698 Z', c.shirt, 4) + P('M32,-730 L48,-714 L38,-672 L26,-698 Z', c.shirt, 4) },
        neck(4),
        ...(long ? [{ name: 'Rambut belakang', bone: 'head' as Bone, z: 6, box: [-135, -965, 250, 340] as RawPart['box'], svg: P('M-52,-886 C-104,-846 -92,-744 -102,-672 C-74,-642 -40,-652 -14,-656 C14,-700 40,-760 44,-860 Z', dark(hr, 0.8)) }] : []),
        { name: 'Kepala', bone: 'head', z: 40, box: HB, svg:
          P('M-50,-862 C-56,-812 -36,-776 -14,-756 C2,-738 26,-732 40,-744 C54,-756 58,-782 60,-806 C66,-822 60,-836 60,-858 C58,-912 -46,-914 -50,-862 Z', sk)
          + F('M-46,-866 C-20,-842 40,-838 59,-860 L56,-882 L-44,-882 Z', sd)
          + P('M-34,-834 C-54,-842 -56,-798 -34,-796 C-28,-804 -28,-826 -34,-834 Z', sk) + L('M-42,-824 Q-36,-816 -40,-808', 2.4)
          + L('M36,-810 C46,-800 50,-789 40,-786 C36,-785 32,-786 30,-789', 3) },
        { name: 'Rambut', bone: 'head', z: 44, box: HB, svg: long
          ? P('M-36,-770 C-52,-800 -84,-846 -62,-898 C-40,-944 40,-950 62,-900 C70,-880 68,-856 64,-836 C58,-852 50,-868 34,-888 C18,-868 -6,-856 -22,-850 C-24,-820 -30,-790 -36,-770 Z', hr)
          : P('M-38,-834 C-32,-842 -28,-834 -28,-820 C-22,-836 -20,-850 -16,-862 C-6,-856 4,-862 8,-874 C16,-858 32,-856 38,-872 C46,-860 56,-860 61,-866 C68,-890 60,-912 44,-924 L56,-930 C42,-940 28,-942 16,-940 L20,-954 C0,-952 -16,-946 -30,-934 L-42,-946 C-50,-932 -58,-924 -72,-920 L-62,-912 C-78,-888 -76,-846 -52,-806 C-48,-812 -46,-826 -38,-834 Z', hr) },
        ...arm('R', J, c, 50, 1),
      ],
    }
  }
  if (view === 'side') {
    const J = joints([-6, -10, -4, 2, -4, 2, -6, 50], [6, 4, 10, 16, 6, 12, 4, 60], -2, -4)
    return {
      joints: J, face: { ...face, eyes: pt(33, -822), gap: 0, far: 0, squash: 0.62, mouth: pt(39, -766), mouthSize: 48 },
      parts: [
        ...arm('L', J, c, 1, 1, 0.8), ...leg('L', J, c, 4, 'side', 1, 0.8), { ...pelvis(38, 0), z: 7 }, ...leg('R', J, c, 8, 'side', 1),
        { name: 'Badan', bone: 'torso', z: 20, box: TB, svg:
          F('M10,-728 L30,-712 L48,-640 L44,-412 L10,-412 Z', c.tee) + L('M30,-712 C46,-690 50,-650 47,-600 L44,-412', SW)
          + P('M-22,-732 C-46,-716 -54,-670 -50,-610 C-46,-540 -46,-470 -46,-408 L30,-404 C32,-500 34,-600 22,-690 L14,-728 Z', c.shirt)
          + F('M-44,-412 L-44,-500 C-34,-470 -30,-440 -26,-409 Z', st)
          + P('M-24,-736 L-30,-716 L10,-686 L28,-704 L16,-728 Z', c.shirt, 4) },
        neck(-2),
        ...(long ? [{ name: 'Rambut belakang', bone: 'head' as Bone, z: 24, box: [-145, -965, 250, 340] as RawPart['box'], svg: P('M-10,-900 C-92,-900 -100,-780 -104,-676 C-78,-648 -48,-656 -28,-668 C-20,-720 -12,-770 2,-820 Z', dark(hr, 0.8)) }] : []),
        { name: 'Kepala', bone: 'head', z: 40, box: HB, svg:
          P('M-62,-848 C-60,-800 -40,-768 -16,-758 C4,-744 24,-732 44,-738 C54,-742 52,-752 52,-758 C58,-764 56,-772 53,-776 C60,-780 58,-788 56,-790 C66,-790 74,-796 70,-804 C64,-816 56,-828 57,-846 C62,-914 -66,-920 -62,-848 Z', sk)
          + F('M-30,-866 C0,-842 40,-842 56,-862 L54,-880 L-30,-882 Z', sd)
          + P('M-12,-832 C-34,-842 -36,-798 -14,-794 C-6,-802 -4,-824 -12,-832 Z', sk) + L('M-22,-822 Q-14,-816 -20,-806', 2.4) },
        { name: 'Rambut', bone: 'head', z: 44, box: HB, svg: long
          ? P('M-16,-782 C-60,-790 -86,-836 -72,-888 C-52,-948 46,-948 62,-888 C64,-874 62,-862 59,-850 C50,-868 38,-880 24,-888 C14,-866 2,-852 -8,-842 C-6,-820 -12,-800 -16,-782 Z', hr)
          : P('M-14,-834 C-10,-834 -6,-826 -4,-812 C4,-826 6,-846 10,-862 C20,-856 28,-862 32,-872 C38,-860 50,-858 59,-864 C66,-890 58,-910 44,-922 L58,-930 C42,-940 26,-942 12,-940 L18,-954 C-4,-952 -20,-944 -32,-934 L-44,-944 C-52,-930 -62,-922 -76,-916 L-68,-908 C-84,-880 -78,-838 -58,-798 L-46,-792 C-38,-806 -34,-834 -14,-834 Z', hr) },
        ...arm('R', J, c, 50, 1),
      ],
    }
  }
  const J = joints([72, 86, 94, 96, 32, 35, 37, 42], [-72, -86, -94, -96, -32, -35, -37, -42], 0, 0)
  return {
    joints: J, face: { ...face, show: false },
    parts: [
      ...arm('R', J, c, 1, -1), ...arm('L', J, c, 4, 1),
      ...leg('R', J, c, 8, 'back', 1), ...leg('L', J, c, 8.5, 'back', -1), { ...pelvis(58), z: 7 },
      { name: 'Badan', bone: 'torso', z: 20, box: TB, svg:
        P('M-24,-732 C-50,-722 -78,-716 -88,-700 C-84,-640 -68,-560 -67,-408 Q0,-398 67,-408 C68,-560 84,-640 88,-700 C78,-716 50,-722 24,-732 Z', c.shirt)
        + F('M-65,-412 L-64,-500 C-52,-470 -48,-440 -44,-407 Z', st) + F('M65,-412 L64,-500 C52,-470 48,-440 44,-407 Z', st)
        + L('M-66,-668 Q0,-648 66,-668', 2.8) },
      neck(0),
      { name: 'Kerah', bone: 'torso', z: 23, box: [-60, -760, 120, 60], svg: P('M-28,-742 Q0,-728 28,-742 L34,-716 Q0,-700 -34,-716 Z', c.shirt, 4) },
      { name: 'Kepala', bone: 'head', z: 40, box: HB, svg:
        P('M-58,-832 C-76,-838 -76,-796 -56,-796 Z', sk) + P('M58,-832 C76,-838 76,-796 56,-796 Z', sk)
        + P('M-59,-856 C-61,-806 -50,-762 -26,-752 C-12,-746 12,-746 26,-752 C50,-762 61,-806 59,-856 Z', sk) },
      { name: 'Rambut', bone: 'head', z: 44, box: long ? [-125, -965, 250, 340] : HB, svg: long
        ? P('M-64,-860 C-60,-950 60,-950 64,-860 C92,-810 82,-740 92,-668 C60,-640 30,-650 0,-648 C-30,-650 -60,-640 -92,-668 C-82,-740 -92,-810 -64,-860 Z', hr) + L('M-30,-840 C-40,-780 -36,-720 -44,-676 M24,-846 C34,-780 30,-720 38,-676', 2.6)
        : P('M-62,-806 C-74,-856 -74,-888 -58,-910 L-70,-918 C-54,-924 -46,-930 -40,-944 L-26,-930 C-14,-940 0,-946 16,-950 L16,-936 C32,-938 46,-934 58,-922 L46,-918 C68,-904 74,-856 62,-806 C54,-800 50,-790 44,-776 L34,-784 L24,-768 L12,-780 L0,-766 L-12,-780 L-24,-768 L-34,-784 L-44,-776 C-50,-790 -54,-800 -62,-806 Z', hr) },
    ],
  }
}

export const partSvg = (p: RawPart) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${p.box[2]}" height="${p.box[3]}" viewBox="${p.box.join(' ')}">${p.svg}</svg>`

/** Bentuk siap pakai; saveAsset menyimpan SVG ke folder project dan mengembalikan id asetnya. */
export async function sampleViewRig(view: ViewName, c: Palette, hair: Hair, saveAsset: (name: string, svg: string, w: number, h: number) => Promise<string>): Promise<ViewRig> {
  const raw = buildSample(view, c, hair)
  const parts = await Promise.all(raw.parts.map(async (p, i) => ({
    id: `${view}-${i}`, bone: p.bone, assetId: await saveAsset(`${view}-${p.name}-${i}`, partSvg(p), p.box[2], p.box[3]),
    x: p.box[0], y: p.box[1], w: p.box[2], h: p.box[3], z: p.z, shade: p.shade,
  })))
  return { joints: raw.joints, bind: {}, parts, face: raw.face }
}
