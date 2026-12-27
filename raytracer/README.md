# GPU Ray Tracer

A progressive path tracer that runs on your GPU in the browser. Plain WebGL2, no dependencies, no build step.

![Showcase](docs/scene1.png)

## Run it

Open `index.html` in a browser with WebGL2 (current Chrome, Edge, Firefox or Safari).

## Features

- Diffuse, mirror, rough metal, glass and light materials
- Soft shadows from shadow rays aimed at spherical lights
- Multiple reflections and refractions (adjustable bounce count)
- Anti-aliasing and depth of field
- Progressive refinement: the image gets cleaner while the camera is still
- Orbit and zoom (mouse or touch), three scenes, PNG export

## How it works

A fragment shader runs once per pixel, in parallel on the GPU. Each frame it fires one ray per pixel
into the scene and follows its bounces. At matte surfaces it also sends a ray toward each light to
test for shadows. The result is averaged into a floating-point texture, and a second shader tone maps it.

| File | Contents |
| --- | --- |
| `src/shaders.js` | Ray tracing and display shaders |
| `src/scenes.js` | Scene definitions |
| `src/main.js` | WebGL setup, camera, controls |

## Add a scene

Add an entry to `SCENES` in `src/scenes.js`. Limits: 16 spheres and 8 boxes.
Lights should be spheres; glowing boxes work but are much noisier.

| Mirror room | Shadow study |
| --- | --- |
| ![Mirror room](docs/scene2.png) | ![Shadow study](docs/scene3.png) |
