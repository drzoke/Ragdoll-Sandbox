import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { makeGridTexture } from './build.js';

/** An empty concrete floor to build your own map on with the Map Editor. */
export const BLANK = {
  id: 'blank',
  name: 'Blank Floor',
  desc: 'An empty floor to build your own map on: take out the Map Editor (Tools) and start building. What you build stays.',
  sky: CONFIG.map.skyColor,
  fog: [45, 190],
  bounds: CONFIG.map.boundary,
  playerSpawn: { pos: [0, 0, 7], yaw: 0 },
  ragdollSpawn: { pos: [0, 0, -2], yaw: 0 },
  buttons: [{ pos: [-3, 0, 4], yaw: 0 }, { pos: [-4.2, 0, 4], yaw: 0 }],

  build(map) {
    const tex = makeGridTexture();
    const size = CONFIG.map.floorSize;
    tex.repeat.set(size / 4, size / 4);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.userData.surface = 'concrete';
    map.add(floor);
    map.floor = floor;
    map.solidMeshes.push(floor);
  },
};
