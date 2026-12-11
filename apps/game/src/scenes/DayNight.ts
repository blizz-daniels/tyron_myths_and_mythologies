import * as THREE from 'three';
import { hashCoordinates } from '@tyron/shared/random';
import { architecture } from './NexusLandmarks';

export const DAY_LENGTH = 480;
export const FIRST_JOURNEY_TIME = 15.5 / 24;
const { smoothstep, lerp } = THREE.MathUtils;
const moonlight = new THREE.Color(0x91a9db);
const morningLight = new THREE.Color(0xffa26e);
const daylight = new THREE.Color(0xffedcf);
const clearFog = new THREE.Color(0xb8d8e4);
const duskFog = new THREE.Color(0xc69392);
const nightFog = new THREE.Color(0x151f38);
const nightGround = new THREE.Color(0x46536c);
const dayGround = new THREE.Color(0x80866b);

// Tileable coverage is sampled twice by the sky shader for drifting cloud layers.
function cloudCoverage(): THREE.DataTexture {
  const size = 128;
  const pixels = new Uint8Array(size * size);
  const layer = (x: number, z: number, count: number, seed: number) => {
    const u = x / size * count, v = z / size * count;
    const i = Math.floor(u), j = Math.floor(v);
    const fade = (n: number) => n * n * (3 - 2 * n);
    const n = (cx: number, cz: number) => hashCoordinates(seed, cx % count, cz % count) / 0xffffffff;
    return lerp(lerp(n(i, j), n(i + 1, j), fade(u - i)), lerp(n(i, j + 1), n(i + 1, j + 1), fade(u - i)), fade(v - j));
  };
  for (let z = 0; z < size; z += 1) {
    for (let x = 0; x < size; x += 1) {
      pixels[z * size + x] = 255 * (layer(x, z, 5, 336) * .57 + layer(x, z, 11, 452) * .28 + layer(x, z, 24, 71) * .15);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class DayNight {
  public time: number;
  public daylight = 0;
  public lanterns = 0;
  private readonly sunDirection = new THREE.Vector3();
  private readonly fog = new THREE.FogExp2(0xb8d8e4, .0042);
  private readonly hemisphere = new THREE.HemisphereLight(0xc4e5ff, 0x677467, 1.7);
  private readonly directional = new THREE.DirectionalLight(0xffedcf, 2.3);
  private readonly texture = cloudCoverage();
  private readonly sky = new THREE.Mesh(new THREE.SphereGeometry(380, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: {
      day: { value: 1 }, twilight: { value: 0 }, elapsed: { value: 0 },
      sunDirection: { value: this.sunDirection }, cloudMap: { value: this.texture },
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float day, twilight, elapsed;
      uniform vec3 sunDirection;
      uniform sampler2D cloudMap;
      varying vec3 direction;

      float random(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      void main() {
        vec3 ray = normalize(direction);
        float altitude = smoothstep(-0.08, 0.86, ray.y);
        float sun = dot(ray, sunDirection);
        float facing = clamp(sun, 0.0, 1.0);
        vec3 night = mix(vec3(.032, .052, .10), vec3(.006, .014, .038), altitude);
        vec3 sky = mix(night, mix(vec3(.62, .79, .86), vec3(.075, .37, .67), altitude), day);
        sky = mix(sky, vec3(.84, .29, .13), twilight * pow(1.0 - altitude, 4.0) * (.18 + .72 * pow(facing, 3.0)));

        float sunVisible = smoothstep(-.08, .025, sunDirection.y);
        sky += vec3(.46, .26, .085) * pow(facing, 38.0) * sunVisible;
        sky = mix(sky, vec3(1., .84, .48), smoothstep(.99922, .99969, sun) * sunVisible);
        float moon = dot(ray, -sunDirection);
        float moonVisible = smoothstep(-.04, .12, -sunDirection.y) * (1.0 - day);
        sky += vec3(.095, .135, .24) * pow(max(0.0, moon), 18.0) * moonVisible;
        sky = mix(sky, vec3(.69, .83, 1.), smoothstep(.99895, .99938, moon) * moonVisible);

        vec2 stars = vec2(atan(ray.z, ray.x) * 82.0, asin(ray.y) * 136.0);
        float starNoise = random(floor(stars));
        float sparkle = 1.0 - smoothstep(.045, .19, length(fract(stars) - vec2(.5)));
        sky += vec3(.7, .82, 1.) * sparkle * smoothstep(.985, 1.0, starNoise)
          * (1.0 - smoothstep(.02, .29, day)) * smoothstep(.04, .35, ray.y);

        vec2 uv = ray.xz / max(.11, ray.y + .18);
        vec2 wind = vec2(elapsed * .0035, elapsed * .0012);
        float lower = texture2D(cloudMap, uv * .28 + wind).r;
        float upper = texture2D(cloudMap, uv * .51 + vec2(.43, .19) - wind * .7).r;
        float cloud = lower * .78 + upper * .22;
        float cover = smoothstep(.45, .67, cloud) * smoothstep(.025, .235, ray.y);
        vec3 cloudColor = mix(vec3(.075, .103, .159), mix(vec3(.62, .69, .77), vec3(.99, .96, .89), smoothstep(.46, .71, cloud)), day);
        cloudColor = mix(cloudColor, vec3(.83, .49, .44), twilight * (.22 + facing * .38));
        gl_FragColor = vec4(mix(sky, cloudColor, cover), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  private readonly lamps = Array.from({ length: 10 }, () => new THREE.PointLight(0xffb36b, 0, 25, 1.75));
  private readonly sources: THREE.Vector3[] = [];
  private readonly lastSample = new THREE.Vector3(Infinity, 0, Infinity);
  private readonly lightTarget = new THREE.Vector3();
  private readonly cloudOffset: number;
  private elapsed = 0;
  private nextSample = 0;

  public constructor(private readonly scene: THREE.Scene, time = FIRST_JOURNEY_TIME) {
    this.time = Number.isFinite(time) ? THREE.MathUtils.euclideanModulo(time, 1) : FIRST_JOURNEY_TIME;
    this.cloudOffset = this.time * 32;
    scene.fog = this.fog;
    this.sky.name = 'Sky, clouds and stars';
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.directional.castShadow = true;
    this.directional.shadow.mapSize.set(1024, 1024);
    const camera = this.directional.shadow.camera;
    camera.left = -82; camera.right = 82; camera.top = 82; camera.bottom = -82;
    camera.far = 260;
    camera.updateProjectionMatrix();
    this.directional.shadow.normalBias = .05;
    for (const lamp of this.lamps) { lamp.name = 'Nearby night lantern'; lamp.visible = false; }
    scene.add(this.sky, this.hemisphere, this.directional, this.directional.target, ...this.lamps);
    this.advance(0);
  }

  public get minutes(): number { return Math.floor(this.time * 1440); }

  public advance(delta: number): void {
    this.elapsed += delta;
    this.time = (this.time + delta / DAY_LENGTH) % 1;
    const hourAngle = (this.time - .25) * Math.PI * 2;
    this.sunDirection.set(-Math.cos(hourAngle), Math.sin(hourAngle) * .84, -.38).normalize();
    const altitude = this.sunDirection.y;
    this.daylight = smoothstep(altitude, -.19, .26);
    this.lanterns = 1 - smoothstep(altitude, -.14, .16);
    const twilight = 1 - smoothstep(Math.abs(altitude), .025, .35);
    this.sky.material.uniforms.day.value = this.daylight;
    this.sky.material.uniforms.twilight.value = twilight;
    this.sky.material.uniforms.elapsed.value = this.elapsed + this.cloudOffset;
    this.fog.color.copy(nightFog).lerp(clearFog, this.daylight).lerp(duskFog, twilight * .32);
    this.fog.density = lerp(.0051, .0041, this.daylight);
    this.hemisphere.intensity = lerp(.72, 1.72, this.daylight);
    this.hemisphere.color.copy(moonlight).lerp(clearFog, this.daylight);
    this.hemisphere.groundColor.copy(nightGround).lerp(dayGround, this.daylight);
    this.directional.intensity = 2.38 * smoothstep(altitude, -.025, .24) + .52 * smoothstep(-altitude, .035, .35);
    this.directional.color.copy(altitude >= 0 ? morningLight : moonlight);
    if (altitude >= 0) this.directional.color.lerp(daylight, smoothstep(altitude, .02, .57));
    architecture.glass.emissiveIntensity = .20 + this.lanterns * 2.1;
  }

  public positionLights(player: THREE.Vector3): void {
    this.sky.position.copy(player);
    this.lightTarget.set(Math.round(player.x / 8) * 8, 0, Math.round(player.z / 8) * 8);
    this.directional.target.position.copy(this.lightTarget);
    this.directional.position.copy(this.lightTarget).addScaledVector(this.sunDirection, this.sunDirection.y >= 0 ? 105 : -105);
    this.directional.position.y = Math.max(14, this.directional.position.y);
    if (this.lanterns > .015 && (this.elapsed >= this.nextSample || player.distanceToSquared(this.lastSample) > 36)) {
      this.lastSample.copy(player);
      this.nextSample = this.elapsed + .45;
      this.sources.length = 0;
      this.scene.updateMatrixWorld();
      this.scene.traverse((node) => {
        if (!node.userData.nightLantern) return;
        const position = node.getWorldPosition(new THREE.Vector3());
        if (position.distanceToSquared(player) < 44 ** 2) this.sources.push(position);
      });
      this.sources.sort((a, b) => a.distanceToSquared(player) - b.distanceToSquared(player));
    }
    for (const [i, lamp] of this.lamps.entries()) {
      const source = this.sources[i];
      lamp.visible = Boolean(source) && this.lanterns > .015;
      if (!source || !lamp.visible) continue;
      lamp.position.copy(source);
      const flicker = Math.sin(this.elapsed * 3.9 + source.x * .43 + source.z * .28);
      lamp.intensity = (25 + flicker * 1.1) * this.lanterns;
    }
  }

  public dispose(): void {
    this.scene.remove(this.sky, this.hemisphere, this.directional, this.directional.target, ...this.lamps);
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.texture.dispose();
    this.directional.shadow.dispose();
  }
}
