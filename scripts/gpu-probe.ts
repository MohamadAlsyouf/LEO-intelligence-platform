import { Traffic } from '../src/scene/traffic'
import type { Snapshot } from '../src/shared'
import { displayReport, publicDisplayReport, type VertexProbe } from '../tests/physics/display'
export { validatePublicBytes } from '../src/catalog/snapshot'

// Test-only. Capture vertex outputs before rasterization in a disposable WebGL2
// context. Keep the actual material's interpolation, rotation and projection.
export function measure(snapshot?: Snapshot) {
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) return { available: false as const }
  const extension = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer: string = extension
    ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER)
  const traffic = new Traffic()
  const source = traffic.points.material.vertexShader
  const program = gl.createProgram()
  const vertex = `#version 300 es
precision highp float;
precision highp int;
#define attribute in
#define varying out
in vec3 position;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
out vec3 model;
out vec4 clip;
${source.replace('vec3 cam=', 'model=q; clip=gl_Position; vec3 cam=')}`
  const fragment = `#version 300 es
precision highp float;
out vec4 outColor;
void main(){outColor=vec4(1.);}`
  for (const [kind, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)
    if (!shader) throw Error('Shader creation failed')
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader) || 'Shader compile failed')
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.transformFeedbackVaryings(program, ['model', 'clip'], gl.INTERLEAVED_ATTRIBS)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program) || 'Shader link failed')
  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL2RenderingContext method.
  gl.useProgram(program)
  const tint = gl.getAttribLocation(program, 'tint')
  if (tint >= 0) gl.vertexAttrib4f(tint, 1, 1, 1, 1)
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  gl.uniform1i(uniform('selected'), -1)
  gl.uniform1f(uniform('size'), 1)
  gl.uniform1f(uniform('dpr'), 1)
  gl.uniform3f(uniform('cameraPosition'), 1, 0, 0)
  const first = gl.createBuffer(),
    last = gl.createBuffer(),
    output = gl.createBuffer()
  gl.enable(gl.RASTERIZER_DISCARD)
  const draw: VertexProbe = (pair, weights, angle, view, projection) => {
    for (const [buffer, values, names] of [
      [first, pair.a, ['position', 'v0']],
      [last, pair.b, ['p1', 'v1']],
    ] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, values, gl.STREAM_DRAW)
      for (const [i, name] of names.entries()) {
        const index = gl.getAttribLocation(program, name)
        gl.enableVertexAttribArray(index)
        gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 24, i * 12)
      }
    }
    gl.uniform4fv(uniform('weights'), weights)
    gl.uniform2f(uniform('cs'), Math.cos(angle), Math.sin(angle))
    gl.uniformMatrix4fv(uniform('modelViewMatrix'), false, view)
    gl.uniformMatrix4fv(uniform('projectionMatrix'), false, projection)
    const count = pair.a.length / 6
    const values = new Float32Array(count * 7)
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, output)
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, values.byteLength, gl.STREAM_READ)
    gl.beginTransformFeedback(gl.POINTS)
    gl.drawArrays(gl.POINTS, 0, count)
    gl.endTransformFeedback()
    gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, values)
    const error = gl.getError()
    if (error || !values.every(Number.isFinite)) throw Error(`Invalid transform feedback (${error})`)
    return values
  }
  const report = snapshot ? publicDisplayReport(snapshot, draw) : displayReport(draw)
  for (const buffer of [first, last, output]) gl.deleteBuffer(buffer)
  gl.deleteProgram(program)
  traffic.dispose()
  return { available: true as const, renderer, ...report }
}
