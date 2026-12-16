import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { batchStaticGroup } from './meshBatcher';

test('batchStaticGroup merges meshes sharing material/cell, preserves material refs, and skips excluded subtrees', () => {
  const root = new THREE.Group();
  const matA = new THREE.MeshStandardMaterial({ color: '#ff0000' });
  const matB = new THREE.MeshStandardMaterial({ color: '#00ff00' });

  // 4 meshes with matA in cell (0, 0) (BoxGeometry is indexed by default)
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), matA);
    m.position.set(10 + i * 3, 1, 10);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }

  // 2 meshes with matB in cell (0, 0), one using CylinderGeometry (different indexed geo)
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3, 8), matB);
  cyl.position.set(20, 1.5, 20);
  root.add(cyl);

  const boxB = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matB);
  boxB.position.set(25, 0.5, 25);
  root.add(boxB);

  // Excluded subtree with userData.noBatch
  const dynamicGroup = new THREE.Group();
  dynamicGroup.userData.noBatch = true;
  const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.2), matA);
  dynamicGroup.add(doorMesh);
  root.add(dynamicGroup);

  const stats = batchStaticGroup(root, 180);
  assert.equal(stats.sourceMeshes, 6);
  assert.equal(stats.mergedMeshes, 2);

  // Verify dynamicGroup stayed intact and untouched
  assert.equal(dynamicGroup.children.length, 1);
  assert.equal(dynamicGroup.children[0], doorMesh);

  // Verify merged meshes preserve exact shared material references
  const mergedMeshes: THREE.Mesh[] = [];
  for (const child of root.children) {
    if (child instanceof THREE.Mesh) mergedMeshes.push(child);
  }
  assert.equal(mergedMeshes.length, 2);
  const mats = new Set(mergedMeshes.map((m) => m.material));
  assert.ok(mats.has(matA));
  assert.ok(mats.has(matB));
});

test('batchStaticGroup splits distant meshes into separate spatial cells for frustum culling', () => {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff' });

  const near = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  near.position.set(10, 0, 10);
  root.add(near);

  const far = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  far.position.set(420, 0, 10);
  root.add(far);

  const stats = batchStaticGroup(root, 180);
  assert.equal(stats.sourceMeshes, 2);
  assert.equal(stats.mergedMeshes, 2);
});
