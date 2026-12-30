import {
  BackSide,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  Points,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  Texture,
  TextureLoader,
  Vector3,
} from 'three'
import { randomSource } from '../core/generate'
import { POLAR } from './spatial'

// The textures contain display-referred RGB. Keep them untagged and shade in
// this same range. Directional light and scattering are illustrative composites.
const vertexShader = `
varying vec2 coord;
varying vec3 n;
varying vec3 sight;
varying vec3 local;
void main() {
  vec4 p = modelMatrix * vec4(position,1.);
  sight = cameraPosition - p.xyz;
  n = normalize(vec3(normal.x,normal.y/0.99664719,normal.z));
  // Geodetic latitude differs from the reduced latitude of the scaled sphere.
  coord = vec2(uv.x,0.5+asin(clamp(n.y,-1.,1.))/3.14159265);
  local = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}
`

const fragmentShader = `
uniform sampler2D day;
uniform sampler2D night;
uniform sampler2D clouds;
uniform vec3 sun;
uniform float cloudAmount;
uniform float atmosphere;
varying vec2 coord;
varying vec3 n;
varying vec3 sight;
void main(){
  vec3 N=normalize(n);
  vec3 V=normalize(sight);
  float light=dot(N,sun);
  float incidence=max(dot(V,N),0.);
  float fresnel=1.-incidence;
  float sunlit=smoothstep(-0.145,0.165,light);
  float diffuse=0.47 + 0.61*sqrt(max(0.,light));
  vec3 soil=texture2D(day,coord).rgb;
  // Deep, nearly black ocean in the topography product.
  float water=(1.-smoothstep(0.06,0.19,soil.r+soil.g))*smoothstep(.018,.05,soil.b-soil.r);
  vec3 ocean=vec3(0.027,0.093,0.187)+soil*vec3(.56,.8,.74);
  float glint=pow(max(dot(reflect(-sun,N),V),0.),38.);
  ocean+=vec3(.18,.18,.14)*glint;
  vec3 base=mix(soil*vec3(1.07,1.045,1.04),ocean,water);
  vec3 emission=texture2D(night,coord).rgb;
  float cities=max(0.,emission.r-0.32*emission.b-.014);
  float cloud=cloudAmount<=0. ? 0. : texture2D(clouds,coord,cloudAmount<.8?1.5:0.).r;
  float haze=cloudAmount*smoothstep(.05,.9,cloud);
  vec3 lights=vec3(1.68,1.14,.52)*pow(cities,.78);
  vec3 dark=vec3(.009,.019,.037) + base*.046 + emission*vec3(.055,.075,.14);
  dark+=haze*vec3(.036,.046,.066);
  dark+=lights*(1.-haze*.37);
  vec3 terrain=mix(base,vec3(.99,.995,1.),haze*.85);
  vec3 daySide=terrain*diffuse;
  daySide+=vec3(.051,.09,.168)*fresnel;
  vec3 color=mix(dark,daySide,sunlit);
  float rim=pow(fresnel,4.)*.37+pow(fresnel,15.)*.79;
  color+=atmosphere*vec3(.29,.6,1.08)*rim*(.20+.80*smoothstep(-.35,.5,light));
  gl_FragColor=vec4(color,1.);
}
`

const edgeShader = `
uniform vec3 sun;
uniform float atmosphere;
varying vec3 local;
void main(){
  // Distance to the line of sight in ellipsoid space. The opaque globe
  // covers the near side. The halo never writes depth.
  vec3 oblate = vec3(1.,1./.99664719,1.);
  vec3 eye = cameraPosition * oblate;
  vec3 ray = normalize((local - cameraPosition)*oblate);
  vec3 closest = eye - dot(eye,ray)*ray;
  float h = max(length(closest)-1.,0.);
  float l = smoothstep(-.55,.48,dot(normalize(closest),sun));
  float intensity = (.45*exp(-h*92.)+.52*exp(-h*460.))*(.15+.85*l);
  vec3 color = mix(vec3(.054,.195,.52),vec3(.25,.58,1.),l);
  gl_FragColor=vec4(color,atmosphere*intensity);
}
`
// Preserve the decoded image for WebGL context restoration. The texture owns
// its ImageBitmap and releases it when a new edition replaces it or on teardown.
async function earthTexture(url: string, detail: boolean, signal: AbortSignal) {
  if (!detail || typeof createImageBitmap !== 'function') return new TextureLoader().loadAsync(url)
  const response = await fetch(url, { signal })
  if (!response.ok) throw Error('Earth texture unavailable')
  const blob = await response.blob()
  const image = await createImageBitmap(blob, {
    imageOrientation: 'flipY',
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  }).catch(() => null)
  if (!image) {
    // Older browsers may accept WebP in an image element only.
    const objectUrl = URL.createObjectURL(blob)
    try {
      return await new TextureLoader().loadAsync(objectUrl)
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  }
  const texture = new Texture(image)
  texture.needsUpdate = true
  texture.addEventListener('dispose', () => image.close())
  return texture
}

type Layer = 'day' | 'night' | 'clouds'
export class Planet {
  readonly sun = new Vector3(0, 0, 1)
  readonly uniforms = {
    day: { value: new Texture() },
    night: { value: new Texture() },
    clouds: { value: new Texture() },
    sun: { value: this.sun },
    cloudAmount: { value: 1 },
    atmosphere: { value: 1 },
  }
  private sphere = new SphereGeometry(1, 192, 112)
  readonly body = new Mesh(
    this.sphere,
    new ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader }),
  )
  readonly rim = new Mesh(
    this.sphere,
    new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader: edgeShader,
      side: BackSide,
      transparent: true,
      depthWrite: false,
    }),
  )
  ready = false
  private disposed = false
  private details = new AbortController()
  private pending: { name: Layer; texture: Texture }[] = []
  private refining = false
  private readonly maps = ['day', 'night', 'clouds'] as const
  constructor(
    private invalidate: () => void,
    private error: (msg: string) => void,
  ) {
    this.body.scale.set(1, POLAR, 1)
    this.rim.scale.set(1.065, 1.065 * POLAR, 1.065)
    this.rim.renderOrder = 1
    void this.load(false)
  }
  refine() {
    if (!this.ready || this.refining || this.disposed) return
    this.refining = true
    void this.load(true)
  }
  private replace(name: Layer, texture: Texture) {
    this.uniforms[name].value.dispose()
    this.uniforms[name].value = texture
  }
  // On a warm reload all three images can finish decoding at once. Avoid
  // issuing multiple large texture uploads and mipmap builds in one frame.
  uploadNext() {
    if (!this.pending.length) return
    const next = this.pending.shift()
    if (next) this.replace(next.name, next.texture)
    if (this.pending.length) this.invalidate()
  }
  private async load(detail: boolean) {
    const results = await Promise.allSettled(
      this.maps.map(async (name) => {
        const tex = await earthTexture(
          `/maps/${name}${detail ? '-detail' : ''}.webp`,
          detail,
          this.details.signal,
        )
        if (this.disposed) {
          tex.dispose()
          return
        }
        tex.wrapS = RepeatWrapping
        tex.anisotropy = detail ? 4 : 1
        if (detail) this.pending.push({ name, texture: tex })
        else this.replace(name, tex)
        this.invalidate()
      }),
    )
    if (this.disposed) return
    if (results.some((r) => r.status === 'rejected'))
      this.error(
        detail ? 'Some high-detail maps are unavailable.' : 'An Earth texture could not be loaded.',
      )
    this.ready = Boolean(this.uniforms.day.value.image)
    this.invalidate()
  }
  dispose() {
    this.disposed = true
    this.details.abort()
    for (const { texture } of this.pending) texture.dispose()
    this.pending.length = 0
    this.sphere.dispose()
    this.body.material.dispose()
    this.rim.material.dispose()
    for (const name of this.maps) this.uniforms[name].value.dispose()
  }
}

export function stars() {
  const count = 3100
  const vertices = new Float32Array(count * 3)
  const rng = randomSource(0x825332)
  for (let i = 0; i < count; i++) {
    const polar = rng() * 2 - 1
    const r = Math.sqrt(1 - polar * polar)
    const a = rng() * Math.PI * 2
    vertices.set([r * Math.cos(a), polar, r * Math.sin(a)], i * 3)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  const points = new Points(
    geo,
    new ShaderMaterial({
      uniforms: { ratio: { value: 1 } },
      depthWrite: false,
      transparent: true,
      vertexShader: `uniform float ratio;
      varying float alpha;
      void main(){
        float seed=fract(411.3*position.z);
        alpha=.15+.36*seed;
        gl_PointSize=ratio*(.65+seed*.76);
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position*50.,1.);
        gl_Position.z=gl_Position.w*.9999999;
      }`,
      fragmentShader: `varying float alpha;
      void main(){gl_FragColor=vec4(.65,.74,.89,alpha*(1.-smoothstep(.0,.5,length(gl_PointCoord-.5))));}`,
    }),
  )
  points.frustumCulled = false
  points.renderOrder = 0
  return points
}
