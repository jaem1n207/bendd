import {
  anchorHeight,
  axisX,
  EARTH_KM,
  LENS,
  RAD,
  type Frame,
} from '@/components/travel-atlas/lib/flight';
import { linkProgram } from '@/components/travel-atlas/lib/gl-program';

const VERTEX = `
attribute vec2 corner;
varying vec2 screen;
void main(){ screen=corner; gl_Position=vec4(corner,0.,1.); }`;
const FRAGMENT = `
precision highp float;
varying vec2 screen;
uniform sampler2D panorama;
uniform vec2 axis, lens, tilt;
uniform vec3 earth;
uniform float bearing, limb, high;
void main(){
  vec3 ray=normalize(vec3((screen-axis)*lens,1.));
  // Angular distance from the optical ray to the actual Earth tangent.
  float elevation=max(0.,acos(clamp(dot(ray,earth),-1.,1.))-limb);
  float az=bearing+atan(ray.x,ray.z*tilt.x+ray.y*tilt.y);
  float u=fract(.60+(az-1.10)/6.2831853);
  float v=.955-clamp(elevation*(.93+.31*high),0.,.955);
  vec3 sky=texture2D(panorama,vec2(u,v)).rgb;
  float orbit=high*(1.-exp(-elevation*7.));
  vec3 space=vec3(.010,.018,.043)+max(sky-.19,0.)*.33;
  sky=mix(sky,space,orbit*.94);
  float rim=exp(-elevation*(74.+high*30.));
  float sun=max(0.,cos(az-1.10));
  sky+=rim*mix(vec3(.045,.125,.21),vec3(.24,.14,.09),pow(sun,6.))*(.45+.55*high);
  gl_FragColor=vec4(sky,1.);
}`;

export function createNightSky(gl: WebGLRenderingContext) {
  const program = linkProgram(gl, VERTEX, FRAGMENT);
  const loc = gl.getAttribLocation(program, 'corner'),
    buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  );
  const u = Object.fromEntries(
    [
      'panorama',
      'axis',
      'lens',
      'tilt',
      'earth',
      'bearing',
      'limb',
      'high',
    ].map(name => [name, gl.getUniformLocation(program, name)])
  );
  let panorama: WebGLTexture | null = null;
  return {
    setTexture(texture: WebGLTexture) {
      panorama = texture;
    },
    draw(frame: Frame, w: number, h: number) {
      if (!panorama) {
        return;
      }
      const c = frame.camera,
        p = c.pitch * RAD;
      const down = EARTH_KM * Math.cos(p),
        along = c.range + EARTH_KM * Math.sin(p);
      const distance = Math.hypot(down, along);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, panorama);
      gl.uniform1i(u.panorama, 0);
      gl.uniform2f(
        u.axis,
        (2 * axisX(w, h, c)) / w - 1,
        1 - 2 * anchorHeight(w, h, c)
      );
      gl.uniform2f(u.lens, w / (h * LENS), 1 / LENS);
      gl.uniform2f(u.tilt, Math.cos(p), Math.sin(p));
      gl.uniform3f(u.earth, 0, -down / distance, along / distance);
      gl.uniform1f(u.bearing, c.bearing * RAD);
      gl.uniform1f(u.limb, Math.asin(EARTH_KM / distance));
      gl.uniform1f(u.high, Math.min(1, c.range / 2250));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disableVertexAttribArray(loc);
    },
    destroy() {
      gl.deleteTexture(panorama);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}
