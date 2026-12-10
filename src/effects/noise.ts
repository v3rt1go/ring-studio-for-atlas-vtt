// Shared noise for the effects' shaders. `snoise` is webgl-noise's 2D simplex noise (src/noise2D.glsl,
// github.com/stegu/webgl-noise), MIT, named in THIRD_PARTY_NOTICES.md; the rest is ours.
export const NOISE = /* glsl */ `
//
// Description : Array and textureless GLSL 2D simplex noise function.
//      Author : Ian McEwan, Ashima Arts.
//  Maintainer : stegu
//     Lastmod : 20110822 (ijm)
//     License : Copyright (C) 2011 Ashima Arts. All rights reserved.
//               Distributed under the MIT License. See LICENSE file.
//               https://github.com/ashima/webgl-noise
//               https://github.com/stegu/webgl-noise
//
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 10.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

// Fractal noise, 0 to 1: four octaves of simplex noise, each twice as fine and half as strong.
float fbm(vec2 p) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amplitude * snoise(p);
    p = p * 2.03 + vec2(17.1, 9.7);
    amplitude *= 0.5;
  }
  return 0.5 + 0.5 * sum / 0.9375;
}

// A number 0 to 1 for each n, and a point in the unit square for each p: fixed, but with no pattern to see.
float hash1(float n) { return fract(sin(n) * 43758.5453); }
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }

// Cells round a scattered point each: x the distance to the nearest point, y to the next nearest. y - x is 0 on a
// border between two cells (cracks), x small at a point (motes, bubbles).
vec2 cells(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 nearest = vec2(8.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      float d = length(g + hash2(i + g) - f);
      if (d < nearest.x) nearest = vec2(d, nearest.x);
      else if (d < nearest.y) nearest.y = d;
    }
  }
  return nearest;
}

// A hexagon tiling one unit across: 0 on an edge of a cell, 0.5 at its middle.
float hexEdge(vec2 p) {
  const vec2 tile = vec2(1.0, 1.7320508);
  vec2 a = mod(p, tile) - tile * 0.5;
  vec2 b = mod(p - tile * 0.5, tile) - tile * 0.5;
  vec2 g = abs(dot(a, a) < dot(b, b) ? a : b);
  return 0.5 - max(dot(g, vec2(0.5, 0.8660254)), g.x);
}
`;
