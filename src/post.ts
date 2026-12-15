import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { Quality } from './settings';

// Nachbearbeitung für den realistischen Look, je nach Grafikqualität:
//   niedrig: direkt rendern (schnell, wie früher)
//   mittel:  Kantenglättung (MSAA), Leuchten heller Lichter (Bloom), Farbabstimmung
//   hoch:    zusätzlich Umgebungsverdeckung (GTAO): dunkle Kontaktschatten in Ecken, unter Autos, an Mauerfüßen

/** Letzter Schritt: Farbabstimmung (keine Kamera-Effekte wie Vignette oder Filmkorn, die Atmosphäre steckt in der Welt) */
const GradeShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, time: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      // Lichter leicht warm, Schatten leicht kühl (wie Abendlicht auf Film)
      c.rgb += mix(vec3(-0.008, 0.0, 0.018), vec3(0.02, 0.008, -0.015), smoothstep(0.2, 0.8, l));
      // sanfte S-Kurve für mehr Tiefe
      c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), 0.18);
      gl_FragColor = c;
    }`,
};

export class Post {
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private ao: GTAOPass;
  private grade: ShaderPass;
  private quality: Quality = 'hoch';
  private w = 1;
  private h = 1;
  private pr = 1;
  private time = 0;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new GTAOPass(scene, camera, 1, 1);
    this.ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.5, thickness: 1.5, scale: 1, samples: 12 });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.ao.blendIntensity = 0.85;
    // Teilchen, Staubschwaden, Rauch, Feuer und Laser werfen keine Verdeckung (sonst dunkle Rechtecke)
    const ao = this.ao as unknown as { _visibilityCache: THREE.Object3D[]; _overrideVisibility: () => void };
    ao._overrideVisibility = () => {
      scene.traverse((o) => {
        if (!o.visible) return;
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        const skip = (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite
          || (m && !Array.isArray(m) && (m.transparent || (m as THREE.MeshBasicMaterial).isMeshBasicMaterial || (m as THREE.ShaderMaterial).isShaderMaterial));
        if (skip) { o.visible = false; ao._visibilityCache.push(o); }
      });
    };
    this.composer.addPass(this.ao);
    // nur sehr helle Stellen leuchten über: Sonne, Scheinwerfer, Feuer, Laser, Mündungsfeuer
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.ao.enabled = q === 'hoch';
    this.composer.renderTarget1.samples = this.composer.renderTarget2.samples = q === 'niedrig' ? 0 : 4;
    this.setSize(this.w, this.h, this.renderer.getPixelRatio());
  }

  setSize(w: number, h: number, pr: number) {
    this.w = w; this.h = h; this.pr = pr;
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    // Verdeckung und Leuchten in halber Auflösung: sieht fast gleich aus, kostet ein Viertel
    const hw = Math.max(1, Math.round((w * pr) / 2)), hh = Math.max(1, Math.round((h * pr) / 2));
    this.ao.setSize(hw, hh);
    this.bloom.setSize(hw, hh);
  }

  render(dt: number) {
    if (this.quality === 'niedrig') {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.time = (this.time + dt) % 100;
    this.grade.uniforms.time.value = this.time;
    this.composer.render(dt);
  }
}
