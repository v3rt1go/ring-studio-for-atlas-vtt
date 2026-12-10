# Third-party notices

Ring Studio is AGPL-3.0 (`LICENSE`). It includes these works by others:

- `src/atlas-ring.webp`: the token ring of [Atlas VTT](https://github.com/atlas-vtt/atlas-vtt) (`src/app/assets/token-ring.webp`, commit `a0eb5c2`), an original work by the Atlas VTT author under the GNU Affero General Public License v3.0. Copied unchanged.
- `src/animated.ts`: animated image detection adapted from Atlas VTT (`src/app/imageProcessing/animatedImages.ts`, commit `a0eb5c2`), AGPL-3.0, by the Atlas VTT author.

- `src/effects/noise.ts`: `snoise`, the 2D simplex noise of [webgl-noise](https://github.com/stegu/webgl-noise) (`src/noise2D.glsl`), by Ian McEwan and Stefan Gustavson, Ashima Arts, under the MIT License below. Copied unchanged but for layout.

The effects' shaders are our own. Their looks aim at those of [Token Magic FX](https://github.com/Feu-Secret/Tokenmagic) for Foundry VTT, by Feu-Secret; none of its code is used.

## MIT License (webgl-noise)

Copyright (C) 2011 by Ashima Arts (Simplex noise)
Copyright (C) 2011-2016 by Stefan Gustavson (Classic noise and others)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
