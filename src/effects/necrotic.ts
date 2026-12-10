import type { EffectKind } from '../effects.ts';

/** Dark tendrils and a creeping shadow, sickly green at their edges. */
export const necrotic: EffectKind = {
  id: 'necrotic',
  name: 'Necrotic',
  icon: 'ghost',
  target: 'aura',
  colour: '#8ab04a',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  vec2 d = uv - 0.5;
  vec2 p = uv * 4.0 - normalize(d + 1e-5) * t * 0.3;
  float n = fbm(p + fbm(p * 2.0));
  float tendril = smoothstep(0.45, 0.6, n);
  float k = s * (0.35 + 0.5 * tendril) * (0.5 + 0.5 * uStrength);
  vec3 c = mix(uColour * 0.12, uColour, smoothstep(0.6, 0.75, n));
  return over(vec4(c * k, k), under);
}
`,
};
