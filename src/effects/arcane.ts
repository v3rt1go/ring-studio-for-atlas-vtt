import type { EffectKind } from '../effects.ts';

/** Violet motes orbiting the token once a loop, over a faint shimmer of glyphs. */
export const arcane: EffectKind = {
  id: 'arcane',
  name: 'Arcane',
  icon: 'sparkles',
  target: 'aura',
  colour: '#a070ff',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  vec2 d = uv - 0.5;
  float r = length(d);
  float a = atan(d.y, d.x);
  float turn = t * 1.5707963;
  vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * d * 14.0;
  vec2 id = floor(q);
  float mote = smoothstep(0.22, 0.0, cells(q).x) * step(0.45, hash1(dot(id, vec2(5.3, 9.1)))) * (0.6 + 0.4 * sin(t * 3.0 + hash1(id.y * 17.0 + id.x) * 6.2831853));
  float glyph = smoothstep(0.85, 1.0, abs(sin(a * 20.0) * sin(r * 80.0 - t))) * 0.35;
  float k = clamp(s * (glyph + 0.15) * uStrength + mote * min(1.0, s * 4.0), 0.0, 1.0);
  vec3 c = mix(uColour, vec3(1.0), 0.5 * mote);
  return over(vec4(c * k, k), under);
}
`,
};
