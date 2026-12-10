import type { EffectKind } from '../effects.ts';

/** A hexagon shield shimmering, a brighter sweep crossing it every 2 s. */
export const force: EffectKind = {
  id: 'force',
  name: 'Force',
  icon: 'shield',
  target: 'token',
  colour: '#7fc8ff',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  float line = smoothstep(0.06, 0.0, hexEdge(uv * 18.0));
  float sweep = 0.5 + 0.5 * sin((uv.x + uv.y) * 6.0 - t * 3.1415927);
  float shimmer = fbm(uv * 6.0 + t * 0.2);
  float k = clamp(line * (0.35 + 0.65 * sweep) + 0.12 + 0.15 * shimmer, 0.0, 1.0) * s * (0.4 + 0.6 * uStrength);
  vec3 c = mix(uColour, vec3(1.0), line * sweep * 0.5);
  return over(vec4(c * k, k), under);
}
`,
};
