import type { EffectKind } from '../effects.ts';

/** Golden light rays turning slowly round the token, and sparkles. */
export const radiant: EffectKind = {
  id: 'radiant',
  name: 'Radiant',
  icon: 'sun',
  target: 'aura',
  colour: '#ffd36b',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  vec2 d = uv - 0.5;
  float a = atan(d.y, d.x);
  float rays = pow(0.5 + 0.5 * sin(a * 12.0 + t * 0.5), 4.0) * 0.6 + pow(0.5 + 0.5 * sin(a * 7.0 - t * 0.3), 6.0) * 0.4;
  vec2 c2 = cells(uv * 16.0);
  vec2 id = floor(uv * 16.0);
  float sparkle = smoothstep(0.12, 0.0, c2.x) * step(0.7, hash1(dot(id, vec2(7.1, 3.7)))) * (0.5 + 0.5 * sin(t * 4.0 + hash1(id.x * 13.0 + id.y) * 6.2831853));
  float k = clamp(s * (rays * 0.6 + 0.2) * (0.4 + 0.6 * uStrength) + sparkle * min(1.0, s * 4.0), 0.0, 1.0);
  vec3 c = mix(uColour, vec3(1.0), 0.4 * rays + 0.6 * sparkle);
  return over(vec4(c * k, k), under);
}
`,
};
