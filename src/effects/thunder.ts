import type { EffectKind } from '../effects.ts';

/** Shock rings pulsing out from the middle, two a second. */
export const thunder: EffectKind = {
  id: 'thunder',
  name: 'Thunder',
  icon: 'radio',
  target: 'aura',
  colour: '#c9d6ff',
  glsl: /* glsl */ `
vec4 effect(vec2 uv, float t) {
  vec4 under = picture(uv);
  float s = shape(uv);
  if (s <= 0.0) return under;
  float r = length(uv - 0.5);
  float band = 0.0;
  for (int i = 0; i < 2; i++) {
    float phase = fract(t + float(i) * 0.5);
    // from inside the ring out past its edge, fading as it goes
    band += smoothstep(0.02, 0.0, abs(r - mix(0.25, 0.55, phase))) * (1.0 - 0.7 * phase);
  }
  float k = clamp(band * smoothstep(0.0, 0.15, s) * (0.6 + 0.4 * uStrength) + 0.1 * s * uStrength, 0.0, 1.0);
  vec3 c = mix(uColour, vec3(1.0), 0.5 * band);
  return over(vec4(c * k, k), under);
}
`,
};
