import type { EffectKind } from '../effects.ts';

/** Grey turbulent wisps drifting up. */
export const smoke: EffectKind = {
  id: 'smoke',
  name: 'Smoke',
  icon: 'cloud',
  target: 'aura',
  colour: '#8c929c',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  vec2 p = uv * 4.0 + vec2(0.0, t * 0.35);
  vec2 w = vec2(fbm(p + vec2(0.0, t * 0.2)), fbm(p + vec2(5.2, 1.3)));
  float d = fbm(p + 2.0 * w);
  float k = smoothstep(0.35, 0.75, d) * s * (0.4 + 0.6 * uStrength);
  vec3 c = uColour * (0.7 + 0.5 * d);
  return over(vec4(c * k, k), under);
}
`,
};
