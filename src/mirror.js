import * as THREE from 'three';
import { U } from './atmos.js';

/* Planar reflection: the world drawn again from below the water, or from below the wet road, at low resolution.
   Only things on layer 1 are drawn. Where nothing was drawn alpha is 0 and the sky shows instead. */
export const REFLECTS = 1;
export const reflective = o => { o.traverse(x => x.layers.enable(REFLECTS)); return o; };
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;

export class Mirror {
  constructor() { // `swap(on)` lets the world show simpler trees while the reflection is drawn
    this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(REFLECTS); this.rt = null; this.n = new THREE.Vector3(0, 1, 0); this.p = new THREE.Vector3();
    this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.plane = new THREE.Plane(); this.clip = new THREE.Vector4(); this.q = new THREE.Vector4(); this.off();
  }
  off() { this.lit = false; this.swap = null; /* or it would keep the last road's forest in memory */ U.uMirror.value.set(0, 0); U.tMirror.value = blank; }
  size(w, h) {
    if (this.rt?.width === w && this.rt.height === h) return; this.rt?.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  }
  dispose() { this.rt?.dispose(); this.rt = null; this.off(); }
  /** Draw the reflection in the plane through `p` with normal `n`. `road` says which surface may use it. */
  render(r, scene, camera, p, n, road) {
    const flip = v => v.addScaledVector(n, -2 * v.dot(n)), c = this.cam, height = this.a.copy(camera.position).sub(p).dot(n);
    if (height < 0.15) return this.off();
    c.position.copy(camera.position).addScaledVector(n, -2 * height); const fwd = flip(camera.getWorldDirection(this.a));
    c.up.copy(flip(this.b.set(0, 1, 0).applyQuaternion(camera.quaternion))); c.lookAt(this.b.copy(c.position).add(fwd)); c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    U.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Bend the near plane onto the mirror so nothing below the surface shows up in it.
    const m = c.projectionMatrix, e = m.elements, k = this.plane.setFromNormalAndCoplanarPoint(n, p).applyMatrix4(c.matrixWorldInverse), clip = this.clip.set(k.normal.x, k.normal.y, k.normal.z, k.constant), q = this.q;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w; c.projectionMatrixInverse.copy(m).invert();
    const auto = r.shadowMap.autoUpdate, alpha = r.getClearAlpha(), mw = scene.matrixWorldAutoUpdate;
    U.tMirror.value = blank; U.uMirror.value.set(0, 0); r.shadowMap.autoUpdate = false; scene.matrixWorldAutoUpdate = false; r.setClearAlpha(0); r.setRenderTarget(this.rt); r.clear(); this.swap?.(true); r.render(scene, c); this.swap?.(false);
    r.shadowMap.autoUpdate = auto; scene.matrixWorldAutoUpdate = mw; r.setClearAlpha(alpha);
    this.lit = true; U.tMirror.value = this.rt.texture; U.uMirror.value.set(road ? 0 : 1, road ? 1 : 0); U.uMirrorP.value.set(n.x, n.y, n.z, -n.dot(p));
  }
}
