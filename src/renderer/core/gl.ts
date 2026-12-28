import type { Mat } from './math'

const VS = `#version 300 es
in vec2 p; uniform mat3 m; uniform vec4 r; out vec2 uv;
void main(){ uv=p; vec3 q=m*vec3(r.xy+p*r.zw,1.); gl_Position=vec4(q.xy,0.,1.); }`
const FS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D t; uniform float a; uniform float s; uniform vec4 fill; uniform float useFill; out vec4 o;
void main(){ vec4 c=mix(texture(t,uv),fill,useFill); o=vec4(c.rgb*s,c.a)*a; }`

export interface Tex { tex: WebGLTexture; w: number; h: number }

/** Renderer kecil khusus gambar bertekstur. Semua tokoh, properti, dan background lewat sini. */
export class GL {
  gl: WebGL2RenderingContext
  private u: Record<string, WebGLUniformLocation | null> = {}
  private aniso: EXT_texture_filter_anisotropic | null
  private proj: Mat = [1, 0, 0, 1, 0, 0]
  maxTex: number
  private main: WebGLProgram
  private nv: { pr: WebGLProgram; src: WebGLTexture; fb: WebGLFramebuffer } | null = null
  constructor(public canvas: HTMLCanvasElement | OffscreenCanvas, preserve = false) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: preserve, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null
    if (!gl) throw new Error('WebGL2 tidak tersedia. Perbarui driver kartu grafis lalu buka lagi aplikasinya.')
    this.gl = gl
    const sh = (type: number, src: string) => this.shader(type, src)
    const pr = gl.createProgram()!
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr); gl.useProgram(pr); this.main = pr
    for (const n of ['m', 'r', 't', 'a', 's', 'fill', 'useFill']) this.u[n] = gl.getUniformLocation(pr, n)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic')
    this.maxTex = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE))
  }
  private shader(type: number, src: string) { const gl = this.gl, s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s }
  program(vs: string, fs: string): WebGLProgram { const gl = this.gl, pr = gl.createProgram()!; gl.attachShader(pr, this.shader(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, this.shader(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr); return pr }
  /** Matriks satuan gambar ke layar untuk shader lain. */
  clip(m: Mat): number[] { const P = this.proj; return [P[0] * m[0], P[3] * m[1], 0, P[0] * m[2], P[3] * m[3], 0, P[0] * m[4] + P[4], P[3] * m[5] + P[5], 1] }
  reset() { const gl = this.gl; gl.useProgram(this.main); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA) }
  /** flipY dipakai export supaya baris pertama hasil bacaan = baris teratas gambar. */
  begin(w: number, h: number, bg: [number, number, number, number], flipY = false) {
    const gl = this.gl
    gl.viewport(0, 0, w, h); gl.disable(gl.SCISSOR_TEST); gl.clearColor(bg[0] * bg[3], bg[1] * bg[3], bg[2] * bg[3], bg[3]); gl.clear(gl.COLOR_BUFFER_BIT)
    this.proj = flipY ? [2 / w, 0, 0, 2 / h, -1, -1] : [2 / w, 0, 0, -2 / h, -1, 1]
  }
  /** Ubah gambar di kanvas ke NV12 (format masukan encoder video) di GPU: data yang dikirim jadi 2,7x lebih kecil. Butuh w kelipatan 4, h genap. */
  packNV12(w: number, h: number) {
    const gl = this.gl
    if (!this.nv) {
      const pr = gl.createProgram()!; gl.attachShader(pr, this.shader(gl.VERTEX_SHADER, `#version 300 es
in vec2 p; void main(){ gl_Position=vec4(p*2.-1.,0.,1.); }`)); gl.attachShader(pr, this.shader(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; precision highp int; uniform sampler2D t; uniform ivec2 sz; out vec4 o; const vec3 K=vec3(.2126,.7152,.0722);
float Y(int x,int y){ return (16.+219.*dot(texelFetch(t,ivec2(x,y),0).rgb,K))/255.; }
vec2 C(int x,int y){ vec3 c=(texelFetch(t,ivec2(x,y),0).rgb+texelFetch(t,ivec2(x+1,y),0).rgb+texelFetch(t,ivec2(x,y+1),0).rgb+texelFetch(t,ivec2(x+1,y+1),0).rgb)*.25; float l=dot(c,K); return (vec2(128.)+224.*vec2((c.b-l)/1.8556,(c.r-l)/1.5748))/255.; }
void main(){ ivec2 q=ivec2(gl_FragCoord.xy); int x=q.x*4; if(q.y<sz.y) o=vec4(Y(x,q.y),Y(x+1,q.y),Y(x+2,q.y),Y(x+3,q.y)); else { int y=(q.y-sz.y)*2; o=vec4(C(x,y),C(x+2,y)); } }`)); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr)
      const tex = (W: number, H: number) => { const x = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return x }
      const src = tex(w, h), dst = tex(w / 4, h * 1.5), fb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst, 0)
      this.nv = { pr, src, fb }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, this.nv.src); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.nv.fb); gl.viewport(0, 0, w / 4, h * 1.5); gl.disable(gl.BLEND); gl.useProgram(this.nv.pr); gl.uniform2i(gl.getUniformLocation(this.nv.pr, 'sz'), w, h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  endPack() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(this.main); gl.enable(gl.BLEND) }
  upload(src: TexImageSource, w: number, h: number, old?: Tex, mip = true): Tex {
    const gl = this.gl, tex = old?.tex ?? gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
    if (!old) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      if (this.aniso && mip) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4)
    }
    if (mip) gl.generateMipmap(gl.TEXTURE_2D)
    return { tex, w, h }
  }
  free(t: Tex) { this.gl.deleteTexture(t.tex) }
  quad(t: Tex | null, m: Mat, x: number, y: number, w: number, h: number, alpha = 1, shade = 1, fill?: [number, number, number, number]) {
    const gl = this.gl
    gl.uniformMatrix3fv(this.u.m, false, this.clip(m))
    gl.uniform4f(this.u.r, x, y, w, h); gl.uniform1f(this.u.a, alpha); gl.uniform1f(this.u.s, shade)
    gl.uniform1f(this.u.useFill, fill ? 1 : 0); if (fill) gl.uniform4f(this.u.fill, fill[0] * fill[3], fill[1] * fill[3], fill[2] * fill[3], fill[3])
    if (t) gl.bindTexture(gl.TEXTURE_2D, t.tex)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
}
export const hexColor = (h: string): [number, number, number, number] => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1] }
