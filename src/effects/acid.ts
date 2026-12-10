import type { EffectKind } from '../effects.ts';

/** Slime melting the shape downward, with bubbles rising through it. */
export const acid: EffectKind = {
  id: 'acid',
  name: 'Acid',
  icon: 'flask-conical',
  target: 'inside',
  colour: '#8fe000',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  vec2 melt = vec2(snoise(uv * 4.0 + t * 0.3), abs(snoise(uv * 3.0 - vec2(0.0, t * 0.5)))) * 0.01 * (0.5 + uStrength);
  vec4 base = shape(uv - melt) > 0.5 ? picture(uv - melt) : under;
  float slime = smoothstep(0.4, 0.8, fbm(uv * 5.0 + vec2(0.0, t * 0.2)));
  vec2 bp = uv * 9.0 + vec2(0.0, t * 1.5);
  vec2 cell = floor(bp);
  vec2 o = hash2(cell);
  float r = 0.15 + 0.2 * o.x;
  float d = length(fract(bp) - (0.25 + 0.5 * o));
  float bubble = (smoothstep(r, r - 0.05, d) - 0.6 * smoothstep(r - 0.05, r - 0.12, d)) * step(0.45, o.y);
  float k = clamp(0.25 * uStrength + 0.35 * slime * uStrength + 0.8 * bubble, 0.0, 1.0) * s;
  vec3 c = mix(uColour * 0.8, mix(uColour, vec3(1.0), 0.5), bubble);
  return over(vec4(c * k, k), base);
}
`,
};
