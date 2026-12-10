import type { EffectKind } from '../effects.ts';

/** Pink rings rippling out from the middle, the shape wavering with them. */
export const psychic: EffectKind = {
  id: 'psychic',
  name: 'Psychic',
  icon: 'brain',
  target: 'inside',
  colour: '#ff5ec8',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  vec2 d = uv - 0.5;
  float r = length(d);
  float wave = sin(r * 60.0 - t * 3.1415927);
  vec2 bent = uv + normalize(d + 1e-5) * wave * 0.004 * (0.5 + uStrength);
  vec4 base = shape(bent) > 0.5 ? picture(bent) : under;
  float k = smoothstep(0.6, 1.0, wave) * s * 0.45 * uStrength;
  return over(vec4(uColour * k, k), base);
}
`,
};
