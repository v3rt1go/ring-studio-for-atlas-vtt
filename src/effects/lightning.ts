import type { EffectKind } from '../effects.ts';

/** Branching bright veins that flicker and jump ten times a second. */
export const lightning: EffectKind = {
  id: 'lightning',
  name: 'Lightning',
  icon: 'zap',
  target: 'ring',
  colour: '#9fd4ff',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  float beat = floor(t * 10.0);
  vec2 p = uv * 6.0 + vec2(hash1(beat), hash1(beat + 7.0)) * 10.0;
  float n = snoise(p + 0.5 * vec2(snoise(p * 2.0), snoise(p * 2.0 + 3.0)));
  float vein = 1.0 - smoothstep(0.0, 0.04 + 0.05 * uStrength, abs(n));
  float glow = 1.0 - smoothstep(0.0, 0.3, abs(n));
  float lit = 0.55 + 0.45 * step(0.3, hash1(beat + 3.0));
  float k = clamp(vein + 0.35 * glow, 0.0, 1.0) * lit * s * (0.5 + 0.5 * uStrength);
  vec3 c = mix(uColour, vec3(1.0), vein * 0.7);
  return over(vec4(c * k, k), under);
}
`,
};
