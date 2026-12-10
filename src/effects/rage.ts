import type { EffectKind } from '../effects.ts';

/** A red glow pulsing once a second, its edge torn by noise. */
export const rage: EffectKind = {
  id: 'rage',
  name: 'Rage',
  icon: 'angry',
  target: 'aura',
  colour: '#e01010',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  float pulse = 0.5 + 0.5 * sin(t * 6.2831853);
  float n = fbm(uv * 6.0 + vec2(0.0, t * 0.8));
  float glow = clamp(s * (0.7 + 0.6 * n) * (0.6 + 0.4 * pulse), 0.0, 1.0);
  float k = glow * (0.5 + 0.5 * uStrength);
  vec3 c = mix(uColour, mix(uColour, vec3(1.0), 0.5), glow * glow);
  return over(vec4(c * k, k), under);
}
`,
};
