# No background removal in Ring Studio

Decided 2026-12-05 by the owner. Ring Studio doesn't remove backgrounds. Users cut their art out in another tool (an image editor, or any background-removal app or site) and choose the result as the subject. The Studio's Subject row says so, and pop-out warns when the art has no transparent background.

## Considered options

- **Colour key plus AI removal on request** (the first build: a flood fill from the edges, then `@imgly/background-removal` with its model downloaded from img.ly on first use): removed before 1.0. The download fetched onnxruntime's WebAssembly and JavaScript from img.ly's servers, which is remote code an Obsidian community plugin must not load, and bundling it would add several MB to `main.js`. Good cut-out tools already exist outside Obsidian.
- **Colour key alone**: removed with it. It only handles flat backgrounds, and a second tool does that as well.
