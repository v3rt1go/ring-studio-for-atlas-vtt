// Effects (docs/design.md, "Effects"): animated shaders we write ourselves, filling a target of the bake, drawn on the GPU
// and baked into the token. The catalogue and the loop are pure, so they are tested; the runner needs WebGL2.
import type { LayerPixels } from './bake.ts';
import { acid } from './effects/acid.ts';
import { arcane } from './effects/arcane.ts';
import { fire } from './effects/fire.ts';
import { fog } from './effects/fog.ts';
import { force } from './effects/force.ts';
import { ice } from './effects/ice.ts';
import { lightning } from './effects/lightning.ts';
import { necrotic } from './effects/necrotic.ts';
import { poison } from './effects/poison.ts';
import { psychic } from './effects/psychic.ts';
import { radiant } from './effects/radiant.ts';
import { rage } from './effects/rage.ts';
import { smoke } from './effects/smoke.ts';
import { thunder } from './effects/thunder.ts';
import { water } from './effects/water.ts';
import { NOISE } from './effects/noise.ts';

/** Where an effect applies, "Applies to" in the Studio: each is a shape the effect fills. */
export const TARGETS = ['ring', 'inside', 'token', 'aura'] as const;
export type Target = (typeof TARGETS)[number];

/** An effect as shipped: its look, and what a new one starts at. */
export interface EffectKind {
  id: string;
  name: string;
  /** A Lucide icon's name. */
  icon: string;
  target: Target;
  /** `#rrggbb`: the main colour, its other shades derived from it. */
  colour: string;
  /**
   * GLSL defining `vec4 effect(vec2 uv, float t, vec4 under, float s)`: the target's new picture at uv (0 to 1, top left
   * first) and t seconds, premultiplied, over `under` (the target so far there) where the shape is `s` (above 0: it is
   * called only inside the shape). It may call `picture(uv)` (the target so far), `shape(uv)` (0 to 1: where it may fill), `over(top,
   * under)`, `snoise`, `fbm`, and read `uColour`, `uStrength` (0 to 1) and `uSize` (px).
   */
  glsl: string;
}

/** An effect on a token, as its recipe keeps it. */
export interface Effect {
  id: string;
  target: Target;
  colour: string;
  strength: number;
}

/** In the order the Studio's picker lists them: the elements, then the magic damage types. */
export const EFFECTS: readonly EffectKind[] = [fire, smoke, fog, lightning, water, ice, acid, poison, rage, radiant, necrotic, arcane, psychic, thunder, force];
export const DEFAULT_STRENGTH = 0.6;
/** The effects' own loop in ms; a longer animated layer sets a longer one. */
export const EFFECT_LOOP = 4000;

/**
 * The seamless loop: at `t` ms of a loop of `loop` ms an effect is drawn at `now` and at `earlier` (one loop before, in
 * seconds) and blended, `weight` on the earlier, so the loop's end is its start again.
 */
export function seamless(t: number, loop: number): { now: number; earlier: number; weight: number } {
  return { now: t / 1000, earlier: (t - loop) / 1000, weight: t / loop };
}

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Before every fragment shader: textures are premultiplied, row 0 of an image at uv.y 0. */
const HEADER = `#version 300 es
precision highp float;
uniform vec2 uSize;
out vec4 outColour;
vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }
`;

const EFFECT_MAIN = `
uniform sampler2D uPicture;
uniform sampler2D uShape;
uniform vec3 uColour;
uniform float uStrength;
uniform float uNow;
uniform float uEarlier;
uniform float uWeight;
vec4 picture(vec2 uv) { return texture(uPicture, uv); }
float shape(vec2 uv) { return texture(uShape, uv).a; }
${NOISE}
vec4 effect(vec2 uv, float t, vec4 under, float s);
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec4 under = picture(uv);
  float s = shape(uv);
  // outside the shape the target stays as it is
  outColour = s <= 0.0 ? under : mix(effect(uv, uNow, under, s), effect(uv, uEarlier, under, s), uWeight);
}
`;

/** Lays up to three pictures over each other, the first at the bottom; `uStraight` un-premultiplies for reading back. */
const COMPOSE = `${HEADER}
uniform sampler2D uA;
uniform sampler2D uB;
uniform sampler2D uC;
uniform bool uStraight;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec4 c = over(texture(uC, uv), over(texture(uB, uv), texture(uA, uv)));
  outColour = uStraight ? (c.a > 0.0 ? vec4(c.rgb / c.a, c.a) : vec4(0.0)) : c;
}`;

/** Render targets: inside, ring, token, aura (two each, drawn back and forth), the laid-over token, the frame. */
const Slot = { Inside: 0, Ring: 2, Token: 4, Aura: 6, Composed: 8, Frame: 9 } as const;

/**
 * Draws effects over a bake's layers on the GPU: one WebGL2 context on an `OffscreenCanvas`, made once per Studio and
 * lost with `dispose`. Each target's effects fill it in order, then the token is laid over its aura; one read-back.
 */
export class EffectRunner {
  private readonly gl: WebGL2RenderingContext;
  private readonly size: number;
  private readonly programs = new Map<string, WebGLProgram>();
  private readonly targets: { texture: WebGLTexture; buffer: WebGLFramebuffer }[] = [];
  private readonly sources: Record<'inside' | 'ring' | 'popOut' | 'aura' | 'empty', WebGLTexture>;

  constructor(size: number) {
    this.size = size;
    const gl = new OffscreenCanvas(size, size).getContext('webgl2', { premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error('No WebGL2');
    this.gl = gl;
    const texture = (): WebGLTexture => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
      // see-through until set: a texture never given pixels reads as opaque black
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      return t;
    };
    this.sources = { inside: texture(), ring: texture(), popOut: texture(), aura: texture(), empty: texture() };
    gl.viewport(0, 0, size, size);
  }

  /** The bake's layers and the Aura's shape (`auraPixels`; null for none) the effects fill, kept until set again. */
  setLayers(layers: LayerPixels, aura: Float32Array | null): void {
    const { gl, size } = this;
    const upload = (texture: WebGLTexture, data: Float32Array): void => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, size, size, 0, gl.RGBA, gl.FLOAT, data);
    };
    // premultiplied, 0 to 1
    const premultiplied = (layer: Float64Array): Float32Array => {
      const out = new Float32Array(layer.length);
      for (let i = 0; i < layer.length; i += 4) {
        const a = layer[i + 3];
        out[i] = (layer[i] / 255) * a;
        out[i + 1] = (layer[i + 1] / 255) * a;
        out[i + 2] = (layer[i + 2] / 255) * a;
        out[i + 3] = a;
      }
      return out;
    };
    upload(this.sources.inside, premultiplied(layers.inside));
    upload(this.sources.ring, premultiplied(layers.ring));
    upload(this.sources.popOut, premultiplied(layers.popOut));
    const shape = new Float32Array(size * size * 4);
    aura?.forEach((value, i) => { shape[i * 4 + 3] = value; });
    upload(this.sources.aura, shape);
  }

  /** The token with its effects at `t` ms of a loop of `loop` ms, as straight-alpha RGBA. */
  render(effects: readonly Effect[], t: number, loop: number): ImageData {
    const { gl, size, sources } = this;
    const on = (target: Target) => effects.filter((effect) => effect.target === target);
    const inside = this.fill(sources.inside, sources.inside, on('inside'), Slot.Inside, t, loop);
    const ring = this.fill(sources.ring, sources.ring, on('ring'), Slot.Ring, t, loop);
    const composed = this.compose(Slot.Composed, [inside, ring, sources.popOut], false);
    const token = this.fill(composed, composed, on('token'), Slot.Token, t, loop);
    const aura = this.fill(sources.empty, sources.aura, on('aura'), Slot.Aura, t, loop);
    this.compose(Slot.Frame, [aura, token, sources.empty], true);
    const pixels = new ImageData(size, size);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels.data);
    return pixels;
  }

  /** Fills a target with its effects in order, each over the last's result; the picture as it was when it has none. */
  private fill(start: WebGLTexture, shape: WebGLTexture, effects: readonly Effect[], slot: number, t: number, loop: number): WebGLTexture {
    const { gl } = this;
    const { now, earlier, weight } = seamless(t, loop);
    let picture = start;
    for (const [i, effect] of effects.entries()) {
      const kind = EFFECTS.find((k) => k.id === effect.id);
      if (!kind) continue;
      const target = this.target(slot + (i % 2));
      const program = this.program(kind.id, `${HEADER}${EFFECT_MAIN}${kind.glsl}`);
      gl.useProgram(program);
      this.bind(program, ['uPicture', 'uShape'], [picture, shape]);
      const n = Number.parseInt(effect.colour.slice(1), 16);
      gl.uniform3f(gl.getUniformLocation(program, 'uColour'), (n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
      for (const [name, value] of [['uStrength', effect.strength], ['uNow', now], ['uEarlier', earlier], ['uWeight', weight]] as const) gl.uniform1f(gl.getUniformLocation(program, name), value);
      this.draw(program, target.buffer);
      picture = target.texture;
    }
    return picture;
  }

  private compose(slot: number, [a, b, c]: WebGLTexture[], straight: boolean): WebGLTexture {
    const { gl } = this;
    const target = this.target(slot);
    const program = this.program('compose', COMPOSE);
    gl.useProgram(program);
    this.bind(program, ['uA', 'uB', 'uC'], [a, b, c]);
    gl.uniform1i(gl.getUniformLocation(program, 'uStraight'), straight ? 1 : 0);
    this.draw(program, target.buffer);
    return target.texture;
  }

  private bind(program: WebGLProgram, names: string[], textures: WebGLTexture[]): void {
    const { gl } = this;
    for (const [unit, texture] of textures.entries()) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(gl.getUniformLocation(program, names[unit]), unit);
    }
  }

  private draw(program: WebGLProgram, buffer: WebGLFramebuffer): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.uniform2f(gl.getUniformLocation(program, 'uSize'), this.size, this.size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** A render target, made the first time it's asked for. */
  private target(slot: number): { texture: WebGLTexture; buffer: WebGLFramebuffer } {
    const { gl, size } = this;
    if (!this.targets[slot]) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const buffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      this.targets[slot] = { texture, buffer };
    }
    return this.targets[slot];
  }

  private program(key: string, fragment: string): WebGLProgram {
    const { gl } = this;
    const made = this.programs.get(key);
    if (made) return made;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('No shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`Effect ${key}: ${gl.getShaderInfoLog(shader)}`);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Effect ${key}: ${gl.getProgramInfoLog(program)}`);
    this.programs.set(key, program);
    return program;
  }

  /** Frees the GPU: the context is lost. */
  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
