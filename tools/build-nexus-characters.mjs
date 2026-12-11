import { mkdir, readFile, writeFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// GLTFExporter uses the browser FileReader to finish its GLB, including in Node.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = result;
      this.onloadend();
    });
  }
};

const palettes = {
  martheous: { skin: '#a26748', hair: '#24191e', shirt: '#ead3ad', coat: '#373039', lower: '#514139', trim: '#d7a656', accent: '#812b40', width: .97 },
  worker: { skin: '#995b3c', hair: '#281e19', shirt: '#a18967', coat: '#766348', lower: '#534a40', trim: '#795239', accent: '#6e492b', width: 1 },
  villager: { skin: '#a56c4b', hair: '#312520', shirt: '#cfbf9e', coat: '#44534f', lower: '#453e3e', trim: '#a47543', accent: '#d3b993', width: 1.04 },
  mechanic: { skin: '#ac7145', hair: '#29201f', shirt: '#776a4a', coat: '#4b4341', lower: '#594e40', trim: '#bf9150', accent: '#806344', width: 1.28 },
  merchant: { skin: '#87513b', hair: '#4a3934', shirt: '#9e694c', coat: '#73384e', lower: '#594237', trim: '#d8a746', accent: '#996140', width: 1.51 },
  guard: { skin: '#916247', hair: '#312318', shirt: '#676a6b', coat: '#454a53', lower: '#4c4543', trim: '#aa8147', accent: '#862f2d', width: 1.25 },
  elder: { skin: '#9a694c', hair: '#c9c3ae', shirt: '#62606c', coat: '#343540', lower: '#504237', trim: '#c5a15a', accent: '#87734f', width: 1.14 },
};
const playerClips = {
  idle: 'Idle_Loop', 'idle-alt': 'Idle_FoldArms_Loop', jog: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', takeoff: 'Jump_Start',
  airborne: 'Jump_Loop', land: 'Jump_Land', roll: 'Roll', attack: 'Sword_Regular_A', interact: 'Interact',
  heavy: 'Sword_Attack', freeze: 'Spell_Simple_Shoot', ride: 'Sitting_Idle_Loop',
};
const civilianClips = {
  worker: { idle: 'Idle_Loop', 'idle-alt': 'Idle_FoldArms_Loop', walk: 'Walk_Loop', talk: 'Idle_Talking_Loop' },
  villager: { idle: 'Idle_Loop', 'idle-alt': 'Idle_FoldArms_Loop', walk: 'Walk_Carry_Loop', talk: 'Idle_Talking_Loop' },
  mechanic: { idle: 'Idle_FoldArms_Loop', 'idle-alt': 'Idle_Loop', walk: 'Walk_Loop', talk: 'Idle_Talking_Loop' },
  merchant: { idle: 'Idle_Loop', 'idle-alt': 'Idle_FoldArms_Loop', walk: 'Walk_Loop', talk: 'Idle_Talking_Loop' },
  guard: { idle: 'Idle_Loop', 'idle-alt': 'Idle_FoldArms_Loop', walk: 'Walk_Formal_Loop', talk: 'Yes' },
  elder: { idle: 'Idle_Loop', 'idle-alt': 'Idle_No_Loop', walk: 'Walk_Formal_Loop', talk: 'Yes' },
};

const [libraryOnePath, libraryTwoPath, ...roles] = process.argv.slice(2);
if (!libraryOnePath || !libraryTwoPath) {
  throw new Error('Usage: node tools/build-nexus-characters.mjs <UAL1_Standard.glb> <UAL2_Standard.glb> [role ...]');
}
for (const role of roles) if (!Object.hasOwn(palettes, role)) throw new Error(`Unknown character role ${role}`);
const loader = new GLTFLoader();
const readGlb = async (path) => loader.parseAsync(new Uint8Array(await readFile(path)).buffer, '');
const libraries = await Promise.all([readGlb(libraryOnePath), readGlb(libraryTwoPath)]);
const sources = new Map(libraries.flatMap(({ animations }) => animations.map((clip) => [clip.name, clip])));
const output = new URL('../public/assets/nexus-characters/', import.meta.url);
await mkdir(output, { recursive: true });

for (const [role, palette] of Object.entries(palettes)) {
  if (roles.length && !roles.includes(role)) continue;
  const rig = await readGlb(libraryOnePath);
  const skeleton = rig.scene.getObjectByName('Mannequin_1').skeleton;
  rig.scene.getObjectByName('Mannequin').removeFromParent();
  rig.scene.updateMatrixWorld(true);
  const model = buildCharacter(role, palette, rig.scene, skeleton);
  const animations = Object.entries(role === 'martheous' ? playerClips : civilianClips[role]).map(([action, source]) => {
    const clip = sources.get(source);
    if (!clip) throw new Error(`Missing source animation ${source}`);
    // The model scale is fixed and the game controller owns world translation.
    const tracks = clip.tracks.filter((track) => (
      !track.name.endsWith('.scale') && track.name !== 'root.position'
      && (!track.name.endsWith('.position') || track.name === 'pelvis.position')
    ));
    return new T.AnimationClip(action, clip.duration, tracks);
  });
  const binary = await new GLTFExporter().parseAsync(model, { binary: true, animations });
  await writeFile(new URL(`${role}.glb`, output), Buffer.from(binary));
}

function buildCharacter(role, p, rig, skeleton) {
  const group = new T.Group();
  group.name = role;
  group.add(rig);
  const parts = [];
  const boneIndices = new Map(skeleton.bones.map((bone, index) => [bone.name, index]));
  const main = new T.MeshStandardMaterial({ name: 'Dyed fabric and leather', vertexColors: true, roughness: .83, flatShading: true });
  const metal = new T.MeshStandardMaterial({ name: 'Bronze and steel', vertexColors: true, roughness: .42, metalness: .46, flatShading: true });
  const markings = new T.MeshStandardMaterial({ name: 'Time energy markings', vertexColors: true, emissive: '#e7a04a', emissiveIntensity: .2 });
  const essence = new T.MeshStandardMaterial({ name: 'Time energy essence', vertexColors: true, emissive: '#b156ff', emissiveIntensity: .2 });
  const head = 'Head';
  const chest = 'spine_03';
  const hips = 'pelvis';
  const leather = '#493027';

  function add(geometry, color, weights, isMetal = false) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const points = g.getAttribute('position');
    const colors = [];
    const joints = [];
    const values = [];
    const tint = new T.Color(color);
    for (let i = 0; i < points.count; i += 1) {
      const point = new T.Vector3().fromBufferAttribute(points, i);
      const binding = typeof weights === 'string' ? [[weights, 1]] : weights(point);
      colors.push(Math.round(tint.r * 255), Math.round(tint.g * 255), Math.round(tint.b * 255));
      const indices = binding.map(([bone]) => boneIndices.get(bone));
      if (indices.includes(undefined)) throw new Error('Missing model joint');
      joints.push(...indices, ...Array(4 - indices.length).fill(0));
      values.push(...binding.map(([, weight]) => weight), ...Array(4 - indices.length).fill(0));
    }
    g.deleteAttribute('uv');
    g.setAttribute('color', new T.Uint8BufferAttribute(colors, 3, true));
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4));
    g.setAttribute('skinWeight', new T.Float32BufferAttribute(values, 4));
    parts.push({ geometry: g, isMetal });
  }

  function ellipsoid(x, y, z, sx, sy, sz, color, joint, segments = 9, rings = 6, isMetal = false) {
    add(new T.SphereGeometry(1, segments, rings).scale(sx, sy, sz).translate(x, y, z), color, joint, isMetal);
  }

  function box(x, y, z, sx, sy, sz, color, joint, angle = 0, isMetal = false) {
    add(new T.BoxGeometry(sx, sy, sz).rotateZ(angle).translate(x, y, z), color, joint, isMetal);
  }

  function bar(start, end, lower, upper, color, joint, sides = 8, isMetal = false) {
    const a = new T.Vector3(...start);
    const b = new T.Vector3(...end);
    const direction = b.clone().sub(a);
    const midpoint = a.lerp(b, .5);
    const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), direction.clone().normalize());
    const transform = new T.Matrix4().compose(midpoint, rotation, new T.Vector3(1, 1, 1));
    add(new T.CylinderGeometry(upper, lower, direction.length(), sides).applyMatrix4(transform), color, joint, isMetal);
  }

  function piping(points, radius, color, joint, isMetal = false) {
    const curve = new T.CatmullRomCurve3(points.map((point) => new T.Vector3(...point)));
    add(new T.TubeGeometry(curve, (points.length - 1) * 3, radius, 5), color, joint, isMetal);
  }

  function ring(x, y, z, radius, thickness, color, joint) {
    add(new T.TorusGeometry(radius, thickness, 5, 12).translate(x, y, z), color, joint, true);
  }

  function loft(rings, color, weights, sideCount = 10) {
    const points = [];
    const indices = [];
    for (const [y, width, depth, z, x = 0] of rings) {
      for (let i = 0; i < sideCount; i += 1) {
        const a = i * 2 * Math.PI / sideCount;
        points.push(x + Math.sin(a) * width, y, z + Math.cos(a) * depth);
      }
    }
    for (let i = 0; i < rings.length - 1; i += 1) {
      for (let j = 0; j < sideCount; j += 1) {
        const a = i * sideCount + j;
        const b = i * sideCount + (j + 1) % sideCount;
        indices.push(a, b, b + sideCount, a, b + sideCount, a + sideCount);
      }
    }
    for (let j = 1; j < sideCount - 1; j += 1) {
      const top = (rings.length - 1) * sideCount;
      indices.push(0, j + 1, j, top, top + j, top + j + 1);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    add(geometry, color, weights);
  }

  function cloth(corners, color, weights, thickness = .014, finish = false) {
    const [left, right, hemRight, tip, hemLeft] = corners;
    const center = [(left[0] + right[0] + tip[0]) / 3, (left[1] + right[1] + tip[1]) / 3, (left[2] + right[2] + tip[2]) / 3 + thickness];
    const points = [left, right, hemRight, tip, hemLeft, center];
    const faces = [];
    for (let i = 0; i < 5; i += 1) faces.push(5, i, (i + 1) % 5, 5, (i + 1) % 5, i);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));
    geometry.setIndex(faces);
    const surface = geometry.toNonIndexed();
    surface.computeVertexNormals();
    add(surface, color, weights, finish);
  }

  const torso = ({ y }) => {
    const amount = T.MathUtils.smoothstep(y, .99, 1.31);
    return [[hips, 1 - amount], [chest, amount]];
  };
  const skirt = ({ x, y }) => {
    const amount = .82 * (1 - T.MathUtils.smoothstep(y, .46, .96));
    const left = T.MathUtils.smoothstep(x, -.15, .15);
    return [[hips, 1 - amount], ['thigh_l', amount * left], ['thigh_r', amount * (1 - left)]];
  };
  const w = p.width;
  loft([[.87, .16*w, .115, -.025], [.99, .155*w, .117*w, -.025], [1.11, .145*w, .112*w, -.02],
    [1.3, .183*w, .142*w, -.018], [1.43, .218*w, .117*w, -.04], [1.48, .099, .092, -.02]], p.coat, torso);
  loft([[1.436, .073, .067, -.016], [1.59, .07, .067, .001]], p.skin, 'neck_01');
  loft([[1.536, .04, .047, .058], [1.57, .073, .086, .03], [1.64, .095, .101, .022],
    [1.718, .094, .104, .001], [1.778, .07, .082, -.012], [1.808, .021, .032, -.014]], p.skin, head, 12);
  ellipsoid(0, 1.637, .126, .023, .037, .035, p.skin, head, 7);
  ellipsoid(0, 1.584, .119, .033, .009, .013, '#693b35', head);
  for (const sign of [-1, 1]) {
    ellipsoid(.095*sign, 1.626, .008, .019, .036, .023, p.skin, head);
    ellipsoid(.044*sign, 1.666, .099, .025, .011, .012, '#e0d3b8', head);
    ellipsoid(.044*sign, 1.666, .11, .009, .01, .006, '#28211f', head);
    box(.045*sign, 1.683, .103, .047, .011, .012, p.hair, head, -.1*sign);
  }

  for (const [side, sign] of [['l', 1], ['r', -1]]) {
    const thigh = `thigh_${side}`;
    const calf = `calf_${side}`;
    const foot = `foot_${side}`;
    const upper = `upperarm_${side}`;
    const lower = `lowerarm_${side}`;
    const hand = `hand_${side}`;
    const arm = ({ x }) => {
      const amount = T.MathUtils.smoothstep(Math.abs(x), .426, .506);
      return [[upper, 1 - amount], [lower, amount]];
    };
    const leg = ({ y }) => {
      const amount = T.MathUtils.smoothstep(y, .46, .61);
      return [[calf, 1 - amount], [thigh, amount]];
    };
    if (!['villager', 'elder', 'merchant'].includes(role)) {
      loft([[.18, .058, .06, -.02, .089*sign], [.36, .075, .073, -.024, .089*sign], [.52, .068, .075, -.005, .089*sign],
        [.7, .074*w, .09, .006, .089*sign], [.86, .077*w, .088, .002, .089*sign], [.935, .072*w, .076, -.022, .083*sign]], p.lower, leg);
    }
    const bootTop = ['martheous', 'guard'].includes(role) ? .402 : .234;
    loft([[.01, .071, .128, .043, .09*sign], [.045, .072, .134, .045, .09*sign], [.105, .067, .093, .009, .09*sign],
      [.167, .056, .065, -.023, .089*sign]], leather, foot);
    loft([[.098, .061, .067, -.027, .089*sign], [.18, .062, .069, -.026, .089*sign],
      [bootTop, .077, .078, -.022, .089*sign], [bootTop+.023, .078, .078, -.022, .089*sign]], role === 'guard' ? '#64676e' : '#5c4030', calf);
    for (let y = .17; y < bootTop; y += .047) {
      box(.09*sign, y, .049, .09, .016, .013, p.trim, calf, .16*sign);
    }
    const shoulder = Math.min(w, 1.24);
    ellipsoid(.214*sign, 1.439, -.067, .114*shoulder, .093*shoulder, .101*shoulder, p.shirt, upper);
    const sleevesEnd = role === 'mechanic' ? .305 : .425;
    bar([.22*sign, 1.441, -.066], [sleevesEnd*sign, 1.441, -.07], .08*shoulder, .063, p.shirt, arm);
    bar([(sleevesEnd-.025)*sign, 1.441, -.07], [.731*sign, 1.441, -.066], .056, .035, p.skin, arm);
    bar([.719*sign, 1.441, -.063], [.81*sign, 1.44, -.059], .043, .05, role === 'guard' ? leather : p.skin, hand);
    const fingerNames = ['index', 'middle', 'ring', 'pinky', 'thumb'];
    for (const finger of fingerNames) {
      const joints = [1, 2, 3].map((n) => rig.getObjectByName(`${finger}_0${n}_${side}`));
      if (joints.some((joint) => !joint)) continue;
      const points = joints.map((joint) => joint.getWorldPosition(new T.Vector3()));
      const tip = points[2].clone().lerp(points[1], -.75);
      points.push(tip);
      for (let i = 0; i < 3; i += 1) {
        bar(points[i].toArray(), points[i+1].toArray(), .014 - i*.002, .013 - i*.002, role === 'guard' ? leather : p.skin, joints[i].name, 5);
      }
    }
    if (['martheous', 'guard', 'mechanic'].includes(role)) {
      bar([.54*sign, 1.441, -.068], [.69*sign, 1.441, -.065], .067, .056, role === 'guard' ? '#77777b' : leather, lower, 7, role === 'guard');
      for (const x of [.56, .665]) {
        const bandRadius = x < .6 ? .069 : .062;
        bar([x*sign, 1.441, -.068], [(x+.02)*sign, 1.441, -.068], bandRadius, bandRadius, p.trim, lower, 8, true);
      }
    }
  }

  loft([[.901, .176*w, .12*w, -.021], [.97, .17*w, .122*w, -.02]], leather, hips);
  box(0, .936, .112*w, .09, .067, .034, p.trim, hips, 0, true);
  box(0, .936, .134*w, .049, .033, .018, leather, hips);

  function tunic(color, endY, width, apronDepth = 0) {
    if (apronDepth > 0) {
      const waist = .137*w;
      cloth([[-width*.62, .95, waist], [width*.62, .95, waist], [width, endY+.04, apronDepth],
        [.018, endY, apronDepth+.026], [-width, endY+.03, apronDepth]], color, skirt);
      piping([[-width*.91, endY+.045, apronDepth+.003], [.018, endY+.018, apronDepth+.029],
        [width*.91, endY+.05, apronDepth+.003]], .011, p.trim, skirt);
      return;
    }
    loft([[endY, width, width*.79, -.016], [endY+.045, width*.99, width*.79, -.016], [.84, .19*w, .158*w, -.018],
      [.963, .168*w, .124*w, -.024]], color, skirt);
    loft([[endY+.018, width*1.012, width*.81, -.016], [endY+.04, width*1.005, width*.805, -.016]], p.trim, skirt);
  }

  function collar(color) {
    loft([[1.356, .207*w, .137*w, -.024], [1.386, .225*w, .131*w, -.025],
      [1.446, .123*w, .108, -.018], [1.495, .09, .092, -.014]], color, chest);
    piping([[-.208*w, 1.405, .002], [-.145*w, 1.375, .105*w], [.01, 1.359, .123*w], [.171*w, 1.416, .065*w]], .014, p.accent, chest);
  }

  function straps(color, cross = false) {
    for (const sign of cross ? [-1, 1] : [1]) {
      piping([[sign*.159*w, 1.437, .063*w], [sign*.103*w, 1.31, .129*w],
        [-sign*.012*w, 1.155, .119*w], [-sign*.121*w, .973, .085*w]], .028, color, torso);
    }
  }

  function pouch(x, y, z, scale = 1) {
    ellipsoid(x, y, z, .067*scale, .098*scale, .039*scale, leather, hips, 8, 5);
    box(x, y+.035*scale, z+.026*scale, .126*scale, .057*scale, .027*scale, p.accent, hips);
    ellipsoid(x, y+.009*scale, z+.05*scale, .016*scale, .016*scale, .009*scale, p.trim, hips, 6, 4, true);
  }

  function clock(x, y, z, radius, joint) {
    ellipsoid(x, y, z-.006, radius*.95, radius*.95, .017, leather, joint, 10);
    ring(x, y, z, radius, .009, p.trim, joint);
    ring(x, y, z+.009, radius*.72, .004, p.trim, joint);
    for (let i = 0; i < 8; i += 1) {
      const angle = i * Math.PI / 4;
      const mark = (r) => [x + Math.cos(angle)*r, y + Math.sin(angle)*r, z+.007];
      bar(mark(radius*.7), mark(radius*1.17), .004, .005, p.trim, joint, 5, true);
    }
    bar([x, y, z+.015], [x+.023*radius/.06, y+.035*radius/.06, z+.015], .005, .003, p.trim, joint, 5, true);
  }

  function curls(long) {
    ellipsoid(0, 1.747, -.027, .108, .083, .107, p.hair, head, 11, 7);
    const count = long ? 17 : 13;
    for (let i = 0; i < count; i += 1) {
      const angle = i * 2.39996;
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      const low = long && (z < .45 || Math.abs(x) > .89);
      const end = [x*(low ? .124 : .099), low ? 1.55 - (i%3)*.043 : 1.74 + (i%3)*.017, z*.108-.022];
      piping([[x*.042, 1.793, z*.039-.015], [x*.085, 1.813-(i%3)*.013, z*.085-.02],
        [x*.119, 1.76, z*.123-.025], end], .014 + (i%3)*.004, i%3 === 0 ? '#3e2c2b' : p.hair, head);
      if (long && low && i%2 === 0) ellipsoid(end[0], end[1]+.025, end[2], .023, .014, .023, p.trim, head, 7, 4, true);
    }
  }

  function beard(long) {
    loft([[long ? 1.315 : 1.48, .018, .018, .117], [1.51, long ? .061 : .047, .038, .107],
      [1.578, .082, .052, .081], [1.625, .089, .034, .071]], p.hair, head, 9);
    for (const sign of [-1, 1]) {
      piping([[sign*.064, 1.61, .111], [sign*.03, 1.603, .142], [sign*.01, 1.61, .143]], .013, p.hair, head);
      piping([[sign*.057, 1.551, .123], [sign*.03, 1.48, .139], [sign*.013, long ? 1.345 : 1.49, .131]], .008, long ? '#a5a293' : '#776553', head);
    }
  }

  if (role === 'martheous') {
    curls(true);
    for (let i = 0; i < 14; i += 1) {
      const angle = i * 2.39996;
      const x = Math.sin(angle) * .09;
      const fall = (i % 5) * .017;
      piping([[x*.43, 1.79, -.07], [x*.77, 1.825, -.16], [x*1.35, 1.76, -.22 - fall*.4],
        [x*1.68+.027, 1.58-fall, -.205-fall], [x*1.24, 1.53-fall, -.24-fall*.5]], .013 + (i % 3)*.003,
      i % 3 === 0 ? '#46302f' : p.hair, head);
      if (i % 4 === 1) ellipsoid(x*1.68+.027, 1.58-fall, -.205-fall, .017, .019, .02, p.trim, head, 7, 4, true);
    }
    for (const sign of [-1, 1]) {
      ring(sign*.111, 1.58, .038, .015, .005, p.trim, head);
      ring(sign*.112, 1.548, .038, .019, .004, p.trim, head);
      ellipsoid(sign*.045, 1.666, .113, .0078, .0092, .006, '#a65d1e', head, 7, 5);
      ellipsoid(sign*.045, 1.666, .117, .0039, .0073, .004, '#271c1f', head, 6, 4);
    }
    piping([[.035, 1.637, .125], [.053, 1.627, .116], [.075, 1.608, .099], [.076, 1.583, .086]], .0039, '#bb7547', head, 'markings');
    piping([[.052, 1.625, .117], [.077, 1.634, .100], [.09, 1.64, .083]], .0034, '#bb7547', head, 'markings');
    piping([[-.035, 1.508, -.081], [0, 1.489, -.104], [.034, 1.510, -.081]], .005, '#d6a056', 'neck_01', 'markings');
    collar(p.accent);
    straps('#8b6842');
    clock(.099, 1.362, .152, .049, chest);
    tunic('#3f4149', .575, .229);
    tunic('#223556', .571, .091, .194);
    cloth([[-.198, 1.43, -.109], [.195, 1.423, -.108], [.22, .546, -.163],
      [.151, .38, -.205], [-.183, .695, -.167]], '#752d32', ({ x, y }) => y > .97 ? torso({ y }) : skirt({ x, y }), .014, 'cape');
    cloth([[-.11, 1.394, -.128], [.131, 1.391, -.136], [.133, .68, -.183],
      [-.011, .508, -.209], [-.132, .734, -.177]], p.accent, ({ x, y }) => y > .97 ? torso({ y }) : skirt({ x, y }), .014, 'cape');
    for (const sign of [-1, 1]) {
      piping([[sign*.056, .903, .152], [sign*.074, .744, .192], [sign*.044, .632, .218]], .008, p.trim, skirt);
      const cuff = `lowerarm_${sign > 0 ? 'l' : 'r'}`;
      piping([[sign*.565, 1.451, -.002], [sign*.611, 1.468, -.007], [sign*.658, 1.452, -.007]], .007, p.trim, cuff, true);
      box(sign*.09, .347, .065, .073, .038, .025, p.trim, `calf_${sign > 0 ? 'l' : 'r'}`, 0, true);
    }
    piping([[.128, .861, -.194], [.129, .695, -.2], [.148, .484, -.213]], .01, p.trim, skirt, 'capeTrim');
    const cloakRing = new T.TorusGeometry(.077, .0039, 5, 24).translate(.018, .76, -.221);
    add(cloakRing, '#d4a350', skirt, 'capeTrim');
    piping([[-.024, .8, -.223], [.052, .8, -.223], [-.024, .721, -.227], [.052, .721, -.227], [-.024, .8, -.223]], .0037, p.trim, skirt, 'capeTrim');
    piping([[.018, .869, -.213], [.018, .836, -.223], [.018, .665, -.228], [.018, .642, -.221]], .0042, '#b88445', skirt, 'capeTrim');
    pouch(.178, .835, .089, .85);
    pouch(-.193, .822, -.038, 1.19);
    clock(.106, .924, .143, .045, hips);
    const vialX = .212;
    const vialZ = -.075;
    bar([vialX, .754, vialZ], [vialX, .819, vialZ], .035, .014, '#ac67e1', hips, 8, 'essence');
    bar([vialX, .819, vialZ], [vialX, .882, vialZ], .014, .035, '#c78bff', hips, 8, 'essence');
    for (const y of [.748, .882]) bar([vialX, y, vialZ], [vialX, y+.02, vialZ], .042, .038, p.trim, hips, 8, true);
    for (const sign of [-1, 1]) {
      bar([vialX+sign*.031, .766, vialZ], [vialX+sign*.031, .887, vialZ], .006, .006, p.trim, hips, 5, true);
    }
    bar([-.155, 1.073, -.09], [-.36, .445, -.122], .023, .04, leather, hips, 6);
    bar([-.158, 1.073, -.09], [-.124, 1.177, -.09], .027, .021, '#594034', hips, 6);
    finish('Martheous');
    addDrawnBlade();
    return group;
  }

  if (role === 'worker') {
    curls(false);
    tunic(p.coat, .63, .224);
    piping([[-.117, 1.463, .064], [-.078, 1.341, .108], [0, 1.262, .132],
      [.082, 1.363, .114], [.112, 1.465, .062]], .016, '#d0a575', torso);
    pouch(.17, .85, .081, .82);
  }
  if (role === 'villager') {
    ellipsoid(0, 1.724, -.037, .11, .103, .113, p.accent, head, 10, 8);
    ellipsoid(0, 1.589, -.075, .119, .125, .075, '#bfa881', head);
    piping([[-.106, 1.597, .025], [-.103, 1.714, .014], [0, 1.785, .064],
      [.103, 1.714, .014], [.106, 1.597, .025]], .014, '#e0cfac', head);
    tunic(p.coat, .112, .276);
    tunic(p.accent, .256, .159, .209);
    collar('#a29779');
    const basket = 'pelvis';
    loft([[.573, .09, .076, .053, -.307], [.639, .126, .101, .05, -.307],
      [.807, .147, .119, .05, -.307], [.833, .155, .126, .05, -.307]], '#957346', basket);
    for (let y = .646; y < .83; y += .044) {
      const radius = .128 + (y-.646)*.14;
      loft([[y, radius, radius*.83, .05, -.307], [y+.018, radius+.01, radius*.86, .05, -.307]], '#b9985e', basket);
    }
    piping([[-.454, .803, .057], [-.4, .977, .059], [-.306, .994, .067], [-.201, .953, .058], [-.158, .803, .057]], .019, '#bb945a', basket);
    ellipsoid(-.315, .838, .055, .1, .043, .078, '#647348', basket);
  }
  if (role === 'mechanic') {
    curls(false);
    straps(leather, true);
    tunic(p.accent, .502, .178, .167);
    ring(-.052, 1.741, .085, .04, .009, p.trim, head);
    ring(.052, 1.741, .085, .04, .009, p.trim, head);
    ellipsoid(-.052, 1.741, .08, .035, .032, .019, '#567270', head);
    ellipsoid(.052, 1.741, .08, .035, .032, .019, '#567270', head);
    for (const x of [-.204, .188, .103]) pouch(x, .81, .111, .9);
    bar([.168, .97, .165], [.193, .636, .17], .019, .021, '#8e6e4d', hips, 6);
    box(.194, .646, .17, .15, .059, .051, '#6f7474', hips, -.15, true);
  }
  if (role === 'merchant') {
    ellipsoid(0, 1.758, -.029, .094, .054, .091, '#584239', head);
    beard(false);
    tunic(p.coat, .125, .328);
    collar('#914d68');
    straps(p.trim, true);
    tunic('#a77c4a', .23, .16, .259);
    for (const [x, y, scale] of [[-.239, .777, 1.4], [.243, .721, 1.2], [.143, .819, .85]]) pouch(x, y, .146, scale);
  }
  if (role === 'guard') {
    loft([[1.626, .109, .115, -.011], [1.713, .132, .135, -.016], [1.787, .115, .115, -.019],
      [1.849, .059, .058, -.019], [1.885, .012, .019, -.017]], '#74777e', head, 10);
    piping([[-.117, 1.67, .035], [-.087, 1.697, .093], [0, 1.708, .119], [.087, 1.697, .093],
      [.117, 1.67, .035]], .012, p.trim, head, true);
    box(0, 1.654, .13, .028, .103, .021, p.trim, head, 0, true);
    collar(p.accent);
    for (const sign of [-1, 1]) {
      ellipsoid(sign*.212, 1.414, -.051, .12, .101, .125, '#74777e', `upperarm_${sign>0 ? 'l' : 'r'}`, 8, 4, true);
      ellipsoid(sign*.091, .533, .061, .069, .084, .037, '#74777e', `calf_${sign>0 ? 'l' : 'r'}`, 7, 4, true);
    }
    clock(0, 1.3, .171, .062, chest);
    tunic(p.coat, .562, .233);
    tunic(p.accent, .392, .145, .195);
    staff(false);
  }
  if (role === 'elder') {
    ellipsoid(0, 1.737, -.055, .101, .06, .09, p.hair, head);
    ellipsoid(-.081, 1.669, -.025, .033, .067, .068, p.hair, head);
    ellipsoid(.081, 1.669, -.025, .033, .067, .068, p.hair, head);
    beard(true);
    tunic(p.coat, .098, .296);
    collar(p.accent);
    straps(p.trim);
    cloth([[-.216, 1.459, -.118], [.21, 1.45, -.119], [.277, .224, -.166], [.041, .134, -.21],
      [-.286, .214, -.165]], '#4e4852', ({ x, y }) => y > .97 ? torso({ y }) : skirt({ x, y }));
    staff(true);
  }
  finish(role);
  return group;

  function staff(ornate) {
    const x = .377;
    const z = .093;
    bar([x, .019, z], [x, ornate ? 1.928 : 1.95, z], .021, .022, leather, 'root');
    for (const y of [.13, .889, 1.72]) bar([x, y, z], [x, y+.083, z], .025, .025, p.trim, 'root', 8, true);
    if (ornate) {
      clock(x, 2, z, .109, 'root');
      ring(x, 2, z-.008, .079, .013, p.trim, 'root');
    } else {
      bar([x, 1.88, z], [x, 2.03, z], .018, .046, '#a9a7a1', 'root', 4, true);
      bar([x, 2.03, z], [x, 2.19, z], .046, .002, '#a9a7a1', 'root', 4, true);
    }
  }

  function addDrawnBlade() {
    const sword = new T.Group();
    sword.name = 'DrawnBlade';
    sword.position.set(-.018, .104, .035);
    sword.rotation.set(Math.PI / 2, 0, .1);
    const steel = new T.MeshStandardMaterial({ color: '#eee3c0', roughness: .29, metalness: .5 });
    const bronze = new T.MeshStandardMaterial({ color: p.trim, roughness: .45, metalness: .42 });
    const blade = new T.Mesh(new T.CylinderGeometry(.002, .059, .68, 4).scale(1, 1, .38), steel);
    blade.position.y = .419;
    const fuller = new T.Mesh(new T.CylinderGeometry(.002, .017, .49, 4).scale(1, 1, .27), bronze);
    fuller.position.set(0, .351, .023);
    const crossguard = new T.Mesh(new T.TorusGeometry(.073, .012, 7, 20, Math.PI), bronze);
    crossguard.position.y = .072;
    crossguard.rotation.z = Math.PI;
    const gem = new T.Mesh(new T.OctahedronGeometry(.031), new T.MeshStandardMaterial({
      name: 'Time energy Timeblade', color: '#ad6ce6', emissive: '#914ef0', emissiveIntensity: .27,
    }));
    gem.position.y = .075;
    const grip = new T.Mesh(new T.CylinderGeometry(.019, .021, .128, 6), new T.MeshStandardMaterial({ color: leather }));
    const pommel = new T.Mesh(new T.CylinderGeometry(.024, .031, .027, 8), bronze);
    pommel.position.y = -.07;
    sword.add(blade, fuller, crossguard, gem, grip, pommel);
    rig.getObjectByName('hand_r').add(sword);
  }

  function finish(name) {
    const finishes = [[main, false], [metal, true], [markings, 'markings'], [essence, 'essence'], [main, 'cape'], [metal, 'capeTrim']];
    for (const [material, isMetal] of finishes) {
      const meshes = parts.filter((part) => part.isMetal === isMetal).map((part) => part.geometry);
      if (meshes.length === 0) continue;
      const mesh = new T.SkinnedMesh(mergeVertices(mergeGeometries(meshes)), material);
      const capePreview = isMetal === 'cape' || isMetal === 'capeTrim';
      mesh.name = `${name} ${capePreview ? isMetal : material.name}`;
      if (capePreview) mesh.userData.capePreview = true;
      group.add(mesh);
      mesh.bind(skeleton, new T.Matrix4());
    }
  }
}
