import type { EffectKind } from '../effects.ts';

/** A slow, flat, low-contrast haze drifting across. */
export const fog: EffectKind = {
  id: 'fog',
  name: 'Fog',
  icon: 'cloud-fog',
  target: 'inside',
  colour: '#c8d0d8',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  vec2 p = uv * 2.5 + vec2(t * 0.08, t * 0.03);
  float d = fbm(p + fbm(p + vec2(t * 0.05, 0.0)));
  float k = (0.25 + 0.55 * smoothstep(0.3, 0.8, d)) * s * uStrength;
  return over(vec4(uColour * k, k), under);
}
`,
};
