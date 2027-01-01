import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  DoubleSide,
  Mesh,
  Points,
  ShaderMaterial,
  Sphere,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import type { Pair } from '../core/buffers'
import { coefficients } from '../core/buffers'
import type { Membership } from '../core/filters'
import { surface } from '../physics'
import type { Sample } from '../shared'
import type { markerStyle } from './markers'
import { world } from './spatial'
import { hardwareKinds } from './hardware'
import { HardwareSheet } from './symbols'

export class Traffic {
  private sheet = new HardwareSheet()
  private uniforms = {
    hardware: { value: this.sheet.texture },
    category: { value: true },
    weights: { value: new Vector4() },
    cs: { value: new Vector2() },
    dpr: { value: 1 },
    opacity: { value: 1 },
    size: { value: 1 },
    selected: { value: -1 },
  }
  private material = new ShaderMaterial({
    uniforms: this.uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 v0;
      attribute vec3 p1;
      attribute vec3 v1;
      attribute vec4 tint;
      attribute float modelSlot;
      uniform vec4 weights;
      uniform vec2 cs;
      uniform float dpr;
      uniform float size;
      uniform float opacity;
      uniform int selected;
      varying vec4 dotColor;
      varying vec4 sprite;
      void main() {
        if(tint.a==0. || gl_VertexID==selected || isnan(position.x) || isnan(p1.x)) {
          gl_Position=vec4(2.,2.,2.,1.);
          gl_PointSize=1.;
          return;
        }
        vec3 p = weights.x*position+weights.y*v0+weights.z*p1+weights.w*v1;
        vec3 q = vec3(dot(p.xy,cs),p.z,p.x*cs.y-p.y*cs.x)/6378.137;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(q,1.);
        // Overlapping shells are densest where the sight line grazes them.
        vec3 cam=normalize(cameraPosition-q);
        float limb=1.-smoothstep(.0,.65,abs(dot(cam,normalize(q))));
        // In the all-orbits view the small projected Earth underestimates
        // the space available around the higher, more widely spaced shells.
        float outer=smoothstep(1.32,2.5,length(q));
        float width=tint.a<.95 ? 3.8 : max(4.1+3.6*outer,size*(1.-.32*limb));
        float crowd=(1.-smoothstep(5.,10.,width))*(1.-outer);
        float alpha=min(1.,opacity*(1.+.6*outer))*(1.-(.18+.28*crowd)*limb);
        dotColor=vec4(tint.rgb,tint.a*alpha);
        // Lean the satellite glyph along the north/south component of travel.
        // This is a direction cue, not an estimate of spacecraft attitude.
        float lean=modelSlot<1.5 ? clamp(v0.z/14.,-.5,.5)*smoothstep(6.,16.,width) : 0.;
        sprite=vec4(modelSlot,smoothstep(10.,17.,width),cos(lean),sin(lean));
        gl_PointSize=width*dpr;
      }`,
    fragmentShader: `
      varying vec4 dotColor;
      varying vec4 sprite;
      uniform sampler2D hardware;
      uniform bool category;
      void main(){
        vec2 p=mat2(sprite.z,sprite.w,-sprite.w,sprite.z)*(gl_PointCoord-.5);
        if(max(abs(p.x),abs(p.y))>.5) discard;
        vec2 uv=(p+.5+vec2(sprite.x,0.))/vec2(8.,2.);
        vec4 icon=texture2D(hardware,uv);
        icon.rgb=min(vec3(icon.a),icon.rgb*1.45)*dotColor.rgb;
        if(sprite.y>0.){
          vec4 photo=texture2D(hardware,uv+vec2(0.,.5));
          // Preserve the layer value on the model. A small amount of fill
          // light keeps the dark photovoltaic surfaces visible over space.
          vec3 lit=photo.rgb*1.18+photo.a*.1;
          // Saturated red keeps fragments recognizable at model zoom.
          bool fragmentModel=abs(sprite.x-${hardwareKinds.indexOf('debris')}.0)<.5;
          photo.rgb=category && !fragmentModel ? lit*mix(vec3(1.),dotColor.rgb,.55)
            : dotColor.rgb*(.32*photo.a+dot(lit,vec3(.25,.6,.15)));
          icon=mix(icon,photo,sprite.y);
        }
        gl_FragColor=vec4(icon.rgb/max(icon.a,.001),dotColor.a*smoothstep(.13,.86,icon.a));
      }`,
  })
  readonly points = new Points(new BufferGeometry(), this.material)
  private a = new InterleavedBuffer(new Float32Array(), 6)
  private b = new InterleavedBuffer(new Float32Array(), 6)
  private tint = new BufferAttribute(new Uint8Array(), 4, true)
  private slots = new BufferAttribute(new Uint8Array(), 1)
  private old: Pair | null = null
  private colors?: Uint8Array
  constructor(private invalidate: () => void = () => {}) {
    this.points.frustumCulled = false
    this.points.renderOrder = 2
  }
  set(
    pair: Pair | null,
    members: Membership,
    t: number,
    angle: number,
    dpr: number,
    selected: number,
    style: ReturnType<typeof markerStyle>,
    slots: Uint8Array,
  ) {
    this.points.visible = Boolean(pair)
    if (!pair) return
    const u = this.uniforms
    if (pair !== this.old) {
      if (this.a.array.length !== pair.a.length) {
        this.points.geometry.dispose()
        const geometry = new BufferGeometry()
        // Sorting only needs the batch origin. Its physical attributes include
        // NaN for invalid states, which must never enter Three's bounds scan.
        geometry.boundingSphere = new Sphere(new Vector3(), Infinity)
        this.a = new InterleavedBuffer(pair.a, 6).setUsage(DynamicDrawUsage)
        this.b = new InterleavedBuffer(pair.b, 6).setUsage(DynamicDrawUsage)
        this.tint = new BufferAttribute(members.rgba, 4, true).setUsage(DynamicDrawUsage)
        this.slots = new BufferAttribute(slots, 1)
        geometry.setAttribute('position', new InterleavedBufferAttribute(this.a, 3, 0))
        geometry.setAttribute('v0', new InterleavedBufferAttribute(this.a, 3, 3))
        geometry.setAttribute('p1', new InterleavedBufferAttribute(this.b, 3, 0))
        geometry.setAttribute('v1', new InterleavedBufferAttribute(this.b, 3, 3))
        geometry.setAttribute('tint', this.tint)
        geometry.setAttribute('modelSlot', this.slots)
        this.points.geometry = geometry
      } else {
        this.a.array = pair.a
        this.b.array = pair.b
        this.a.needsUpdate = true
        this.b.needsUpdate = true
      }
      this.old = pair
    }
    if (this.colors !== members.rgba) {
      this.colors = members.rgba
      this.tint.array = members.rgba
      this.tint.needsUpdate = true
    }
    if (this.slots.array !== slots) {
      this.slots.array = slots
      this.slots.needsUpdate = true
    }
    if (style.span > 10) this.sheet.detail(this.invalidate)
    u.weights.value.fromArray(coefficients(pair, t))
    u.cs.value.set(Math.cos(angle), Math.sin(angle))
    u.selected.value = selected
    u.dpr.value = dpr
    u.size.value = style.span
    u.opacity.value = style.opacity
    u.category.value = style.category
  }
  dispose() {
    this.sheet.dispose()
    this.points.geometry.dispose()
    this.material.dispose()
  }
}

// Along the arc, each sample has two vertices with identical physical
// coordinates. Offset them perpendicular to the projected tangent in CSS
// pixels. Wide GL lines are not portable across WebGL2 drivers.
const MAX_KNOTS = 2048
export class Track {
  private times = new Float32Array(MAX_KNOTS * 2)
  private coords = new Float32Array(MAX_KNOTS * 6)
  private tangents = new Float32Array(MAX_KNOTS * 6)
  private uniforms = {
    now: { value: 0 },
    cadence: { value: 1 },
    ground: { value: false },
    viewport: { value: new Vector2(1, 1) },
  }
  private mat = new ShaderMaterial({
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
    uniforms: this.uniforms,
    vertexShader: `
      attribute float seconds;
      attribute vec3 direction;
      uniform vec2 viewport;
      uniform bool ground;
      varying float at;
      varying float edge;
      void main(){
        at=seconds;
        edge=float(gl_VertexID & 1)*2.-1.;
        mat4 mvp=projectionMatrix*modelViewMatrix;
        vec4 p=mvp*vec4(position,1.);
        vec4 d=mvp*vec4(direction,0.);
        vec2 slope=(d.xy*p.w-p.xy*d.w)*viewport;
        vec2 normal=vec2(-slope.y,slope.x)/max(length(slope),1e-8);
        p.xy+=normal*edge*(ground?4.2:4.8)*p.w/viewport;
        gl_Position=p;
      }`,
    fragmentShader: `
      varying float at;
      varying float edge;
      uniform float now;
      uniform float cadence;
      uniform bool ground;
      void main(){
        bool past=at<now;
        if(ground ? fract(at/cadence)>.42 : (past && fract(at/cadence)>.60)) discard;
        // The edge and ink share the same projected center. Gaps in dashed
        // segments stay clear, including over bright clouds and dense shells.
        float d=abs(edge)*(ground ? 2.1 : 2.4);
        float ink=1.-smoothstep(ground ? .35 : .53,ground ? 1.06 : 1.36,d);
        float coverage=1.-smoothstep(ground ? 1.04 : 1.28,ground ? 2.1 : 2.4,d);
        const vec3 accent=vec3(.211765,.901961,.760784); // Aurora Mint (#36E6C2) in sRGB
        vec3 color=ground ? vec3(.69,.88,1.) : mix(accent,vec3(1.),past ? .18 : 0.);
        vec3 edgeColor=vec3(.013,.025,.045);
        float opacity=mix(.68,(ground || past) ? .94 : 1.,ink);
        gl_FragColor=vec4(mix(edgeColor,color,ink),coverage*opacity);
      }`,
  })
  readonly line = new Mesh(new BufferGeometry(), this.mat)
  private prev?: Sample[]
  constructor(private ground = false) {
    this.mat.forceSinglePass = true
    this.uniforms.ground.value = ground
    const geometry = this.line.geometry
    const indices = new Uint16Array((MAX_KNOTS - 1) * 6)
    for (let i = 0; i < MAX_KNOTS - 1; i++) {
      const start = i * 2
      indices.set([start, start + 2, start + 1, start + 1, start + 2, start + 3], i * 6)
    }
    geometry.setIndex(new BufferAttribute(indices, 1))
    geometry.setAttribute('position', new BufferAttribute(this.coords, 3).setUsage(DynamicDrawUsage))
    geometry.setAttribute('seconds', new BufferAttribute(this.times, 1).setUsage(DynamicDrawUsage))
    geometry.setAttribute('direction', new BufferAttribute(this.tangents, 3).setUsage(DynamicDrawUsage))
    geometry.setDrawRange(0, 0)
    this.line.renderOrder = ground ? 3 : 4
    this.line.frustumCulled = false
  }
  set(enabled: boolean, samples: Sample[], t: number, angle: number, width: number, height: number) {
    const first = samples[0],
      last = samples.at(-1)
    this.line.visible = Boolean(
      enabled &&
        first &&
        last &&
        samples.length > 1 &&
        samples.length <= MAX_KNOTS &&
        first.t <= t &&
        t <= last.t,
    )
    if (!this.line.visible || !last) return
    this.uniforms.now.value = (t - first.t) / 1000
    this.uniforms.viewport.value.set(width, height)
    // The inertial arc uses the shared display rotation. The ground path
    // already incorporates each sample's own rotation and geodetic footprint.
    this.line.rotation.y = this.ground ? 0 : -angle
    if (this.prev === samples) return
    this.prev = samples
    this.uniforms.cadence.value = Math.max(1, (last.t - first.t) / 5400000) * (this.ground ? 31 : 48)
    const v = new Vector3()
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i]
      if (this.ground) world(surface({ ...p, height: 0 }), v).multiplyScalar(1.00065)
      else world(p.position, v)
      v.toArray(this.coords, 6 * i)
      v.toArray(this.coords, 6 * i + 3)
      this.times[i * 2] = this.times[i * 2 + 1] = (p.t - first.t) / 1000
    }
    for (let i = 0; i < samples.length; i++) {
      const from = Math.max(0, i - 1) * 6
      const to = Math.min(samples.length - 1, i + 1) * 6
      for (let k = 0; k < 3; k++) {
        const value = this.coords[to + k] - this.coords[from + k]
        this.tangents[i * 6 + k] = this.tangents[i * 6 + k + 3] = value
      }
    }
    const g = this.line.geometry
    g.setDrawRange(0, (samples.length - 1) * 6)
    for (const attr of Object.values(g.attributes)) {
      if (attr instanceof BufferAttribute) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, samples.length * attr.itemSize * 2)
        attr.needsUpdate = true
      }
    }
  }
  dispose() {
    this.line.geometry.dispose()
    this.mat.dispose()
  }
}
