import type { EffectKind } from '../effects.ts';

/** Flame tongues rising through the shape: the colour at their edges, paler toward white at their hot core. */
export const fire: EffectKind = {
  id: 'fire',
  name: 'Fire',
  icon: 'flame',
  target: 'ring',
  colour: '#ff5a14',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  // noise stretched upright and drifting up, bent by a slower noise into tongues
  vec2 p = uv * vec2(9.0, 3.5) + vec2(0.0, t * 1.2);
  float bend = fbm(p * 0.5 + vec2(4.0, t * 0.4));
  float heat = fbm(p + vec2(1.4 * bend, 1.1 * bend));
  float k = smoothstep(0.52 - 0.2 * uStrength, 0.7 - 0.1 * uStrength, heat) * s;
  // the colour at the tongues' edges, darker below it, paler toward white at the core
  vec3 c = mix(uColour * 0.7, uColour, smoothstep(0.45, 0.6, heat));
  c = mix(c, mix(uColour, vec3(1.0, 0.96, 0.82), 0.8), smoothstep(0.62, 0.8, heat));
  return over(vec4(c * k, k) * (0.55 + 0.45 * uStrength), under);
}
`,
};
