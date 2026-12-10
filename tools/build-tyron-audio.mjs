import { mkdir, writeFile } from 'node:fs/promises';

const output = new URL('../public/assets/audio/', import.meta.url);
await mkdir(output, { recursive: true });
const rate = 24_000;
const oscillator = (hz, t) => Math.sin(t * Math.PI * 2 * hz);

async function wav(name, duration, sample) {
  const frames = Math.round(duration * rate);
  const data = Buffer.alloc(44 + frames * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i += 1) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample(i / rate))) * 32767), 44 + i * 2);
  }
  await writeFile(new URL(`${name}.wav`, output), data);
}

function noise(seed) {
  return () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed / 2_147_483_648 - 1;
  };
}

for (const material of ['grass', 'stone']) {
  for (let variation = 0; variation < 3; variation += 1) {
    const next = noise(341 + variation * 56);
    const grass = material === 'grass';
    let soft = 0;
    let grit = 0;
    await wav(`${material}-${variation + 1}`, .29, (t) => {
      const value = next();
      soft += (value - soft) * (grass ? .18 : .34);
      grit += (value - grit) * .04;
      const onset = Math.min(1, t / .009);
      const shuffle = (soft - grit) * Math.exp(-t * (grass ? 11 : 24)) * (grass ? .6 : .33);
      const body = .22 * oscillator((grass ? 79 : 153) + variation * 11 - t * 54, t) * Math.exp(-t * 31);
      const toeTime = Math.max(0, t - .068 - variation * .008);
      const toe = (soft + (grass ? 0 : oscillator(568, t) * .08)) * Math.min(1, toeTime * 110) * Math.exp(-toeTime * 19) * .28;
      return (shuffle + body + toe) * onset * Math.min(1, (.29 - t) * 22);
    });
  }
}

await wav('nexus-prism', 8, (t) => {
  const breath = .71 + oscillator(.25, t) * .14 + oscillator(.375, t) * .07;
  return breath * (.39 * oscillator(55, t) + .11 * oscillator(82.5, t)
    + .16 * oscillator(110, t) + .044 * oscillator(165, t) + .034 * oscillator(220.25, t));
});

for (const action of ['attack', 'heavy', 'freeze']) {
  const next = noise(570);
  const duration = action === 'freeze' ? 1.39 : action === 'heavy' ? .64 : .4;
  let wash = 0;
  await wav(action, duration, (t) => {
    const strength = Math.min(t * 100, 1) * Math.min(1, (duration - t) * 10);
    wash += (next() - wash) * (.045 + Math.max(0, .27 - t) * 1.5);
    if (action === 'freeze') {
      const low = (.24 * oscillator(88, t) + .17 * oscillator(132 - t * 29, t)) * Math.exp(-t * 3);
      const chime = (.19 * oscillator(527, t) + .095 * oscillator(790, t) + .085 * oscillator(1054, t)) * Math.exp(-t * 4);
      return (low + chime + wash * .27 * Math.exp(-t * 4)) * strength;
    }
    const heavy = action === 'heavy';
    return (wash * .7 * Math.exp(-t * (heavy ? 6 : 10))
      + .28 * oscillator(heavy ? 129 - t * 71 : 329 - t * 260, t) * Math.exp(-t * 12)
      + .14 * oscillator(heavy ? 577 : 817, t) * Math.exp(-t * 13)) * strength;
  });
}
