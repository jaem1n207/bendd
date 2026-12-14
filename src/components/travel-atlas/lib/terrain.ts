import { createNightSky } from '@/components/travel-atlas/lib/night-sky';
import { createCloudDeck } from '@/components/travel-atlas/lib/cloud-deck';
import { linkProgram } from '@/components/travel-atlas/lib/gl-program';
import type { createEnergyWave } from '@/components/travel-atlas/lib/energy-wave';
import {
  anchorHeight,
  axisX,
  EARTH_KM,
  LENS,
  RAD,
  streetOpacity,
  type Frame,
  type Look,
} from '@/components/travel-atlas/lib/flight';

export interface MapSheet {
  nw: number[];
  se: number[];
  tile: number[];
}

const WORLD_COLUMNS = 200;
const WORLD_ROWS = 100;
// Each face lies outside the sphere inscribed at half a cell diagonal.
// Rays below this grazing incidence can miss the mesh but hit the ideal sphere.
const WORLD_LIMB_SINE = Math.sin(
  Math.hypot(Math.PI / WORLD_COLUMNS, Math.PI / (2 * WORLD_ROWS))
);

const VERTEX = `
attribute vec4 geo;
uniform vec2 focus, lens, bearing, pitch;
uniform float distanceKm, anchor, pan;
varying vec2 uv;
varying float facing;
void main() {
  vec2 d = geo.xy-focus;
  float c=cos(geo.y), f=focus.y;
  vec2 halfSine=sin(d*.5);
  float east=c*sin(d.x);
  float north=sin(d.y)+sin(f)*c*(2.*(halfSine.x*halfSine.x));
  float up=-2.*((halfSine.y*halfSine.y)+c*cos(f)*(halfSine.x*halfSine.x));
  vec3 p=vec3(east,north,up)*${EARTH_KM.toFixed(1)};
  float right=dot(p.xy,vec2(bearing.x,-bearing.y));
  float along=dot(p.xy,bearing.yx);
  float depth=distanceKm+along*pitch.x-p.z*pitch.y;
  float vertical=along*pitch.y+p.z*pitch.x;
  gl_Position=vec4(right*lens.x+pan*depth, vertical*lens.y+anchor*depth, depth-0.06, depth);
  uv=geo.zw;
  facing=(distanceKm*((1.+up)*pitch.y-dot(vec2(east,north),bearing.yx)*pitch.x)+p.z)/max(depth,.01);
}`;

const FRAGMENT = `
precision highp float;
varying vec2 uv;
varying float facing;
uniform sampler2D baseMap, lanes;
uniform float local, distanceKm, solid, wave, probe, detailOpacity;
uniform vec2 hub;
void main(){
  vec3 color=texture2D(baseMap,uv).rgb;
  float haze=1.-smoothstep(0.,.48,facing);
  if(local<.5){
    float altitude=smoothstep(18.,650.,distanceKm);
    float lum=dot(color,vec3(.30,.52,.18));
    vec3 terrain=vec3(.03,.055,.093)+lum*vec3(.20,.24,.30);
    vec3 lights=smoothstep(.19,.82,lum)*vec3(1.03,.70,.40);
    color=mix(vec3(.024,.047,.078)+lum*.05,terrain+lights,altitude);
    float rim=pow(haze,3.6)*altitude;
    color+=vec3(.095,.195,.31)*rim;
    color+=vec3(.13,.21,.30)*pow(haze,14.)*altitude;
    gl_FragColor=vec4(color,1.);
    return;
  }
  vec2 edge=min(uv,1.-uv);
  float alpha=smoothstep(0.,.12,min(edge.x,edge.y));
  if(local>4.5){
    alpha*=smoothstep(35.,105.,distanceKm)*(1.-smoothstep(310.,540.,distanceKm));
    vec3 coast=color*vec3(.86,.91,1.02);
    gl_FragColor=vec4(mix(coast,vec3(.092,.13,.19),haze*.55),alpha);
    return;
  }
  if(local>3.5){
    alpha*=1.-smoothstep(35.,105.,distanceKm);
    gl_FragColor=vec4(mix(color*1.16,vec3(.073,.105,.16),haze*.30),alpha);
    return;
  }
  if(local>2.5){
    alpha*=1.-smoothstep(1900.,4200.,distanceKm);
    // Ease the satellite exposure in after the city streets have receded.
    float macro=smoothstep(60.,310.,distanceKm);
    color=mix(vec3(.018,.033,.056)+min(color,vec3(.4))*.23,color,macro);
    gl_FragColor=vec4(mix(color,vec3(.115,.19,.29),haze*.56),alpha);
    return;
  }
  if(local>1.5){
    alpha*=1.-smoothstep(38.,170.,distanceKm);
    float exposure=mix(.31,1.04,smoothstep(10.,95.,distanceKm));
    gl_FragColor=vec4(mix(color*exposure+vec3(.012,.019,.034),vec3(.055,.079,.117),.16+haze*.43),alpha);
    return;
  }
  alpha*=detailOpacity;
  if(probe>.5 && distance(uv,hub)<clamp(distanceKm*.00040,.0009,.014)){
    gl_FragColor=vec4(.04,1.,.12,1.);return;
  }
  vec3 road=texture2D(lanes,uv).rgb;
  // Recover the along-street phase after mip filtering reduces road coverage.
  float phase=road.b/max(road.r,.001);
  float mark=1.-smoothstep(.10+.97*solid,.21+.97*solid,phase);
  float energy=road.r*mark;
  vec3 warm=mix(vec3(.52,.49,.52),vec3(1.,.64,.32),smoothstep(.14,.62,road.r));
  color=color*1.14+warm*energy*.86;
  if(wave>=0. && road.g<.984){
    float gap=wave-road.g;
    float head=exp(-abs(gap)*68.);
    float tail=smoothstep(0.,.025,gap)*exp(-max(0.,gap)*8.);
    color+=vec3(1.,.89,.72)*road.r*(head*1.5+tail*.75);
  }
  gl_FragColor=vec4(mix(color,vec3(.10,.14,.21),haze*.36),alpha);
}`;

type GL = WebGLRenderingContext;
function mesh(gl: GL, cols: number, rows: number, sheet?: MapSheet) {
  const vertices = new Float32Array((cols + 1) * (rows + 1) * 4);
  const indices = new Uint16Array(rows * cols * 6);
  let vi = 0,
    ii = 0;
  for (let row = 0; row <= rows; row++) {
    const v = row / rows;
    const lat = sheet
      ? Math.atan(
          Math.sinh(
            Math.PI *
              (1 -
                (2 * (sheet.tile[2] + v * sheet.tile[3])) / 2 ** sheet.tile[0])
          )
        )
      : (90 - v * 180) * RAD;
    for (let col = 0; col <= cols; col++) {
      const u = col / cols;
      const lon = sheet
        ? sheet.nw[0] + u * (sheet.se[0] - sheet.nw[0])
        : u * 360 - 180;
      vertices.set([lon * RAD, lat, u, v], vi);
      vi += 4;
      if (col < cols && row < rows) {
        const a = row * (cols + 1) + col,
          b = a + cols + 1;
        indices.set([a, b, a + 1, a + 1, b, b + 1], ii);
        ii += 6;
      }
    }
  }
  const vertex = gl.createBuffer(),
    index = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertex);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return { vertex, index, count: indices.length };
}

function freeMesh(gl: GL, item: ReturnType<typeof mesh>) {
  gl.deleteBuffer(item.vertex);
  gl.deleteBuffer(item.index);
}

async function loadBitmap(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error('Map image unavailable');
  }
  const blob = await response.blob();
  signal.throwIfAborted();
  return createImageBitmap(blob, { colorSpaceConversion: 'none' });
}

const MAX_UPLOAD_TEXELS = 512 * 1024;

function createUploader(gl: GL) {
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  const anisotropy = ext
    ? Math.min(4, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT))
    : 1;
  function allocate() {
    const texture = gl.createTexture();
    if (!texture) {
      throw new Error('Texture allocation failed');
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    return texture;
  }
  function finish() {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    if (ext) {
      gl.texParameterf(
        gl.TEXTURE_2D,
        ext.TEXTURE_MAX_ANISOTROPY_EXT,
        anisotropy
      );
    }
  }
  function upload(bitmap: ImageBitmap) {
    const texture = allocate();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    finish();
    return texture;
  }
  async function uploadCity(bitmap: ImageBitmap, signal: AbortSignal) {
    const rows = Math.max(1, Math.floor(MAX_UPLOAD_TEXELS / bitmap.width));
    if (rows >= bitmap.height) {
      return upload(bitmap);
    }
    const texture = allocate();
    try {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        bitmap.width,
        bitmap.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null
      );
      for (let y = 0; y < bitmap.height; y += rows) {
        if (y > 0) {
          await nextUploadFrame();
        }
        signal.throwIfAborted();
        const strip = await createImageBitmap(
          bitmap,
          0,
          y,
          bitmap.width,
          Math.min(rows, bitmap.height - y)
        );
        try {
          signal.throwIfAborted();
          // Terrain and the cloud pass also bind textures between slices.
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            0,
            y,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            strip
          );
        } finally {
          strip.close();
        }
      }
      finish();
      return texture;
    } catch (error) {
      gl.deleteTexture(texture);
      throw error;
    }
  }
  return { upload, uploadCity };
}

async function nextUploadFrame() {
  if (document.hidden) {
    return;
  }
  await new Promise<void>(resolve => {
    // Also finish when a background tab stops requesting frames during the wait.
    const frame = requestAnimationFrame(finish);
    const timer = window.setTimeout(finish, 100);
    function finish() {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      resolve();
    }
  });
}

export function createTerrain(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl', {
    alpha: true,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  if (!context) {
    throw new Error('WebGL unavailable');
  }
  const gl = context;
  const { upload, uploadCity } = createUploader(gl);
  const p = linkProgram(gl, VERTEX, FRAGMENT);
  const sky = createNightSky(gl);
  const uniforms = Object.fromEntries(
    [
      'focus',
      'lens',
      'bearing',
      'pitch',
      'distanceKm',
      'anchor',
      'pan',
      'baseMap',
      'lanes',
      'local',
      'solid',
      'detailOpacity',
      'wave',
      'hub',
      'probe',
    ].map(name => [name, gl.getUniformLocation(p, name)])
  );
  const location = gl.getAttribLocation(p, 'geo');
  const world = mesh(gl, WORLD_COLUMNS, WORLD_ROWS);
  type Layer = {
    geom: ReturnType<typeof mesh>;
    regionGeom: ReturnType<typeof mesh>;
    base: WebGLTexture;
    lanes: WebGLTexture;
    region: WebGLTexture;
    hub: number[];
    area: string;
  };
  const cities = new Map<string, Layer>();
  const coasts = new Map<
    string,
    { geom: ReturnType<typeof mesh>; texture: WebGLTexture }
  >();
  let earth: WebGLTexture | null = null;
  let current: ReturnType<typeof createEnergyWave> | undefined;
  let clouds: ReturnType<typeof createCloudDeck> | undefined;
  let opening:
    | {
        detail: ReturnType<typeof mesh>;
        region: ReturnType<typeof mesh>;
        coastGeom: ReturnType<typeof mesh>;
        district: WebGLTexture;
        base: WebGLTexture;
        coast: WebGLTexture;
      }
    | undefined;
  const directory = '/travel-atlas/maps/';
  gl.useProgram(p);
  gl.enableVertexAttribArray(location);
  gl.enable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform1i(uniforms.baseMap, 0);
  gl.uniform1i(uniforms.lanes, 1);

  function drawMesh(
    geom: typeof world,
    base: WebGLTexture,
    lanes: WebGLTexture,
    local: number
  ) {
    gl.uniform1f(uniforms.local, local);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, base);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, lanes);
    gl.bindBuffer(gl.ARRAY_BUFFER, geom.vertex);
    gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geom.index);
    gl.drawElements(gl.TRIANGLES, geom.count, gl.UNSIGNED_SHORT, 0);
  }
  function release(layer: Layer) {
    freeMesh(gl, layer.geom);
    freeMesh(gl, layer.regionGeom);
    gl.deleteTexture(layer.region);
    gl.deleteTexture(layer.base);
    gl.deleteTexture(layer.lanes);
  }
  function releaseOpening() {
    if (opening) {
      freeMesh(gl, opening.detail);
      freeMesh(gl, opening.region);
      freeMesh(gl, opening.coastGeom);
      gl.deleteTexture(opening.district);
      gl.deleteTexture(opening.base);
      gl.deleteTexture(opening.coast);
      opening = undefined;
    }
  }
  return {
    async clouds(signal: AbortSignal) {
      const map = await loadBitmap('/travel-atlas/cloud-deck.webp', signal);
      try {
        signal.throwIfAborted();
        clouds = createCloudDeck(gl, map);
        return clouds.layer;
      } finally {
        map.close();
      }
    },
    async prepareCurrent(signal: AbortSignal) {
      const { createEnergyWave } = await import(
        '@/components/travel-atlas/lib/energy-wave'
      );
      signal.throwIfAborted();
      const map = await loadBitmap(directory + 'opening-current.webp', signal);
      try {
        signal.throwIfAborted();
        const streets = upload(map);
        try {
          current = createEnergyWave(gl, streets, WORLD_LIMB_SINE);
        } catch (error) {
          gl.deleteTexture(streets);
          throw error;
        } finally {
          gl.useProgram(p);
        }
      } finally {
        map.close();
      }
    },
    drawCurrent(
      frame: Frame,
      width: number,
      height: number,
      time: number,
      look: Look
    ) {
      current?.draw(
        frame.camera,
        width,
        height,
        time,
        look,
        earth,
        frame.aurora?.gain ?? 0
      );
      gl.useProgram(p);
    },
    async opening(
      sheet: MapSheet & { region: MapSheet; coast: MapSheet },
      signal: AbortSignal
    ) {
      const images = await Promise.allSettled(
        ['opening', 'opening-region', 'opening-coast'].map(key =>
          loadBitmap(directory + key + '.webp', signal)
        )
      );
      try {
        signal.throwIfAborted();
        const [base, region, coast] = images;
        if (
          base.status !== 'fulfilled' ||
          region.status !== 'fulfilled' ||
          coast.status !== 'fulfilled'
        ) {
          throw new Error('Opening coast unavailable');
        }
        releaseOpening();
        opening = {
          detail: mesh(gl, 24, 24, sheet),
          region: mesh(gl, 24, 24, sheet.region),
          base: upload(base.value),
          district: upload(region.value),
          coastGeom: mesh(gl, 40, 40, sheet.coast),
          coast: upload(coast.value),
        };
      } finally {
        for (const image of images) {
          if (image.status === 'fulfilled') {
            image.value.close();
          }
        }
      }
    },
    releaseOpening,
    async sky(signal: AbortSignal) {
      const bitmap = await loadBitmap('/travel-atlas/blue-hour.webp', signal);
      try {
        signal.throwIfAborted();
        sky.setTexture(upload(bitmap));
      } finally {
        bitmap.close();
      }
    },
    async world(signal: AbortSignal) {
      const bitmap = await loadBitmap(directory + 'earth.webp', signal);
      try {
        signal.throwIfAborted();
        earth = upload(bitmap);
      } finally {
        bitmap.close();
      }
    },
    async city(
      id: string,
      sheet: MapSheet & { region: MapSheet; pin: number[] },
      area: { key: string; sheet: MapSheet },
      signal: AbortSignal
    ) {
      const cached = cities.get(id);
      if (cached) {
        cities.delete(id);
        cities.set(id, cached);
        return;
      }
      const assets = [id, id + '-lanes', id + '-region'];
      if (!coasts.has(area.key)) {
        assets.push(area.key + '-coasts');
      }
      const images = await Promise.allSettled(
        assets.map(key => loadBitmap(directory + key + '.webp', signal))
      );
      const pending: WebGLTexture[] = [];
      try {
        signal.throwIfAborted();
        const [base, lanes, region, continental] = images;
        if (
          base.status !== 'fulfilled' ||
          lanes.status !== 'fulfilled' ||
          region.status !== 'fulfilled' ||
          continental?.status === 'rejected'
        ) {
          throw new Error('City map unavailable');
        }
        const bitmaps = [base.value, lanes.value, region.value];
        if (continental?.status === 'fulfilled') {
          bitmaps.push(continental.value);
        }
        for (const bitmap of bitmaps) {
          if (pending.length > 0) {
            await nextUploadFrame();
          }
          signal.throwIfAborted();
          pending.push(await uploadCity(bitmap, signal));
          signal.throwIfAborted();
        }
        const [ground, streets, district, coastTexture] = pending;
        const [z, x, y, span] = sheet.tile;
        const [lon, lat] = sheet.pin;
        const hub = [
          (((lon + 180) / 360) * 2 ** z - x) / span,
          ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) * 2 ** (z - 1) - y) /
            span,
        ];
        if (coastTexture) {
          coasts.set(area.key, {
            geom: mesh(gl, 56, 48, area.sheet),
            texture: coastTexture,
          });
        }
        cities.set(id, {
          area: area.key,
          hub,
          geom: mesh(gl, 24, 24, sheet),
          regionGeom: mesh(gl, 24, 24, sheet.region),
          region: district,
          base: ground,
          lanes: streets,
        });
        pending.length = 0;
        if (cities.size > 2) {
          const first = cities.entries().next().value;
          if (first) {
            release(first[1]);
            cities.delete(first[0]);
            const unused = first[1].area;
            if (
              !Array.from(cities.values()).some(layer => layer.area === unused)
            ) {
              const coast = coasts.get(unused);
              if (coast) {
                freeMesh(gl, coast.geom);
                gl.deleteTexture(coast.texture);
                coasts.delete(unused);
              }
            }
          }
        }
      } finally {
        for (const texture of pending) {
          gl.deleteTexture(texture);
        }
        for (const item of images) {
          if (item.status === 'fulfilled') {
            item.value.close();
          }
        }
      }
    },
    draw(frame: Frame, width: number, height: number, dpr: number, probe = 0) {
      const w = Math.round(width * dpr),
        h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      clouds?.draw(frame, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const cam = frame.camera;
      // At city height the Earth fills the entire view. Only flights need the sky pass.
      if (cam.range > 24 || cam.pitch < 33) {
        sky.draw(frame, width, height);
      }
      gl.useProgram(p);
      gl.enableVertexAttribArray(location);
      gl.uniform2f(uniforms.focus, cam.lon * RAD, cam.lat * RAD);
      gl.uniform2f(
        uniforms.bearing,
        Math.cos(cam.bearing * RAD),
        Math.sin(cam.bearing * RAD)
      );
      gl.uniform2f(
        uniforms.pitch,
        Math.cos(cam.pitch * RAD),
        Math.sin(cam.pitch * RAD)
      );
      gl.uniform2f(uniforms.lens, (LENS * height) / width, LENS);
      gl.uniform1f(uniforms.distanceKm, cam.range);
      gl.uniform1f(uniforms.anchor, 1 - 2 * anchorHeight(width, height, cam));
      gl.uniform1f(uniforms.pan, (2 * axisX(width, height, cam)) / width - 1);
      gl.uniform1f(uniforms.wave, frame.wave);
      gl.uniform1f(uniforms.solid, frame.roads);
      if (earth) {
        drawMesh(world, earth, earth, 0);
      }
      if (cam.range < 4200) {
        for (const coast of coasts.values()) {
          drawMesh(coast.geom, coast.texture, coast.texture, 3);
        }
      }
      if (opening && cam.range > 35 && cam.range < 540) {
        drawMesh(opening.coastGeom, opening.coast, opening.coast, 5);
      }
      if (cam.range >= 170) {
        return;
      }
      if (opening) {
        drawMesh(opening.region, opening.district, opening.district, 2);
        drawMesh(opening.detail, opening.base, opening.base, 4);
      }
      for (const layer of cities.values()) {
        drawMesh(layer.regionGeom, layer.region, layer.region, 2);
      }
      const detail = streetOpacity(cam.range);
      if (detail <= 0) {
        return;
      }
      gl.uniform1f(uniforms.detailOpacity, detail);
      for (const layer of cities.values()) {
        gl.uniform1f(uniforms.probe, probe);
        gl.uniform2f(uniforms.hub, layer.hub[0], layer.hub[1]);
        drawMesh(layer.geom, layer.base, layer.lanes, 1);
      }
    },
    destroy() {
      clouds?.destroy();
      current?.destroy();
      sky.destroy();
      releaseOpening();
      for (const layer of cities.values()) {
        release(layer);
      }
      cities.clear();
      for (const coast of coasts.values()) {
        freeMesh(gl, coast.geom);
        gl.deleteTexture(coast.texture);
      }
      coasts.clear();
      freeMesh(gl, world);
      gl.deleteTexture(earth);
      gl.deleteProgram(p);
    },
  };
}
