import * as THREE from 'three';

// Lebensleiste als Billboard über Türmen, Tanks und Mitspielern. Wird von Wänden verdeckt.

const bgMat = new THREE.SpriteMaterial({ color: 0x1a1410, transparent: true, opacity: 0.75, depthWrite: false });

export class HpBar {
  group = new THREE.Group();
  private bg: THREE.Sprite;
  private fill: THREE.Sprite;
  private mat = new THREE.SpriteMaterial({ color: 0x4caf50, depthWrite: false });
  private shown = -1;

  constructor(scene: THREE.Object3D, private width = 6, private height = 0.6) {
    this.bg = new THREE.Sprite(bgMat);
    this.bg.scale.set(width + 0.3, height + 0.3, 1);
    this.fill = new THREE.Sprite(this.mat);
    this.fill.center.set(0, 0.5); // wächst von links
    this.fill.position.x = -width / 2;
    this.fill.renderOrder = 1;
    this.group.add(this.bg, this.fill);
    scene.add(this.group);
  }

  /** frac 0..1, Position über dem Objekt */
  set(frac: number, x: number, y: number, z: number, visible = true) {
    this.group.visible = visible;
    if (!visible) return;
    this.group.position.set(x, y, z);
    const f = Math.max(0, Math.min(1, frac));
    if (Math.abs(f - this.shown) < 0.002) return;
    this.shown = f;
    this.fill.scale.set(Math.max(0.001, this.width * f), this.height, 1);
    this.mat.color.setHex(f > 0.6 ? 0x5cc25c : f > 0.3 ? 0xe8b83a : 0xd8452e);
  }

  dispose() { this.group.removeFromParent(); this.mat.dispose(); }
}
