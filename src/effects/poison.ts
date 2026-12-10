import type { EffectKind } from '../effects.ts';

/** A heavy green-to-purple miasma with veins pulsing every 2 s. */
export const poison: EffectKind = {
  id: 'poison',
  name: 'Poison',
  icon: 'skull',
  target: 'token',
  colour: '#6dbb3a',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  vec2 p = uv * 3.0 + vec2(t * 0.1, -t * 0.15);
  float m = fbm(p + fbm(p * 1.5 + t * 0.1));
  float pulse = 0.5 + 0.5 * sin(t * 3.1415927);
  float vein = 1.0 - smoothstep(0.0, 0.05, abs(snoise(uv * 7.0 + vec2(0.0, t * 0.2))));
  vec3 purple = vec3(uColour.g * 0.7, uColour.b, uColour.g * 0.9);
  vec3 c = mix(uColour, purple, smoothstep(0.4, 0.7, m));
  float k = clamp(smoothstep(0.35, 0.8, m) * 0.55 + vein * (0.3 + 0.4 * pulse), 0.0, 1.0) * s * uStrength;
  return over(vec4(c * k, k), under);
}
`,
};
