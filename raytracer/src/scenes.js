'use strict';

// Materials: 0 diffuse, 1 metal (mirror), 2 glass, 3 light.
const ball = (pos, r, color, mat = 0, rough = 0) => ({ pos, r, color, mat, rough });
const box = (min, max, color, mat = 0, rough = 0) => ({ min, max, color, mat, rough });

const SCENES = {
  'Showcase': {
    floor: true,
    skyTop: [0.15, 0.25, 0.45], skyBottom: [0.55, 0.6, 0.7],
    camera: { target: [0, 0.8, 0], yaw: 0.25, pitch: 0.22, dist: 7 },
    spheres: [
      ball([0, 1, 0], 1, [0.95, 0.95, 0.95], 2),
      ball([-2.2, 1, -0.4], 1, [0.8, 0.12, 0.1]),
      ball([2.2, 1, -0.4], 1, [0.95, 0.75, 0.4], 1, 0.02),
      ball([-0.9, 0.4, 1.7], 0.4, [0.1, 0.4, 0.85]),
      ball([1.2, 0.35, 1.6], 0.35, [0.7, 0.75, 0.8], 1, 0.25),
      ball([-3, 5, 3], 1, [14, 12.5, 11], 3),
    ],
    boxes: [],
  },
  'Mirror room': {
    floor: true,
    skyTop: [0.02, 0.02, 0.04], skyBottom: [0.05, 0.05, 0.08],
    camera: { target: [0, 1.2, 0], yaw: 0.35, pitch: 0.18, dist: 6.5 },
    spheres: [
      ball([-0.9, 0.8, 0], 0.8, [0.9, 0.9, 0.9], 1),
      ball([1, 0.6, 0.7], 0.6, [0.15, 0.7, 0.35]),
      ball([0, 4, 1], 0.5, [30, 27, 22], 3),
    ],
    boxes: [
      box([-4, 0, -3.2], [4, 4, -3], [0.85, 0.88, 0.9], 1),
      box([-4.2, 0, -3], [-4, 4, 3], [0.75, 0.2, 0.2]),
      box([4, 0, -3], [4.2, 4, 3], [0.2, 0.3, 0.75]),
      box([0.6, 0, -1.6], [1.8, 2, -0.6], [0.8, 0.75, 0.6]),
    ],
  },
  'Shadow study': {
    floor: true,
    skyTop: [0.04, 0.05, 0.08], skyBottom: [0.1, 0.1, 0.12],
    camera: { target: [0, 0.8, 0], yaw: 0, pitch: 0.55, dist: 9 },
    spheres: [
      ball([0, 1.6, 0], 0.7, [0.85, 0.85, 0.85]),
      ball([-4, 4, 1], 0.25, [90, 30, 20], 3),
      ball([4, 4, 1], 0.9, [2, 4.5, 8], 3),
    ],
    boxes: [
      box([-2.4, 0, -0.4], [-1.8, 1.8, 0.2], [0.8, 0.8, 0.8]),
      box([1.8, 0, -0.4], [2.4, 1.8, 0.2], [0.8, 0.8, 0.8]),
    ],
  },
};
