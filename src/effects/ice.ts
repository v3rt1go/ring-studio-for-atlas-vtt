import type { EffectKind } from '../effects.ts';

/** Frost creeping in from the shape's edges, with cracks and glints. */
export const ice: EffectKind = {
  id: 'ice',
  name: 'Ice',
  icon: 'snowflake',
  target: 'ring',
  colour: '#9ad8ff',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  // near an edge: how much of a small circle round uv is outside the shape
  float outside = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    outside += 1.0 - shape(uv + vec2(cos(a), sin(a)) * 8.0 / uSize);
  }
  float creep = 0.5 + 0.5 * sin(t * 1.5707963);
  float frost = smoothstep(0.45, 0.75, fbm(uv * 9.0) + outside / 8.0 * (0.5 + 0.4 * creep) + 0.25 * uStrength - 0.1);
  vec2 c2 = cells(uv * 7.0);
  float crack = 1.0 - smoothstep(0.0, 0.05, c2.y - c2.x);
  float glint = pow(max(0.0, snoise(uv * 40.0 + t * vec2(1.3, 0.7))), 12.0) * 3.0;
  float k = clamp(frost * 0.7 + crack * 0.5 + glint, 0.0, 1.0) * s * (0.5 + 0.5 * uStrength);
  vec3 c = mix(uColour, vec3(1.0), 0.35 + 0.5 * clamp(crack + glint, 0.0, 1.0));
  return over(vec4(c * k, k), under);
}
`,
};
