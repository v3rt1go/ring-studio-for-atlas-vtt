import type { EffectKind } from '../effects.ts';

/** A rippling surface over the shape: a slight refraction, a tint and moving glints. */
export const water: EffectKind = {
  id: 'water',
  name: 'Water',
  icon: 'droplets',
  target: 'inside',
  colour: '#2a7fd4',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  vec2 p = uv * 5.0;
  vec2 n = vec2(snoise(p + vec2(t * 0.4, t * 0.3)), snoise(p * 1.7 - vec2(t * 0.35, -t * 0.2)));
  vec2 bent = uv + n * 0.008 * (0.5 + uStrength);
  vec4 base = shape(bent) > 0.5 ? picture(bent) : under;
  float tint = s * (0.2 + 0.3 * uStrength);
  float glint = pow(1.0 - abs(snoise(p * 1.5 + n + t * 0.3)), 8.0) * s * uStrength;
  vec3 glintColour = mix(uColour, vec3(1.0), 0.8);
  return over(vec4(glintColour * glint, glint), over(vec4(uColour * tint, tint), base));
}
`,
};
