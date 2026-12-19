import type { Civilization, Planet } from '../apis/client'

export type BiomeArchetype =
  | 'oceanic'
  | 'industrial'
  | 'arid'
  | 'technocratic'
  | 'barren'
  | 'ruins'
  | 'temperate'

export type ArchitectureStyle = 'spire' | 'hub' | 'bastion' | 'dome'

export type PlanetMorphology = {
  seed: number
  archetype: BiomeArchetype
  archetypeLabel: string
  displacementAmp: number
  terrainFreq: number
  ridgedWeight: number
  seaLevel: number
  craterCount: number
  atmoColor: [number, number, number]
  atmoDensity: number
  hasPlanetaryRing: boolean
  ringColor: string
  ringTilt: number
  moonCount: number
  archStyle: ArchitectureStyle
  archStyleLabel: string
  surfaceStructureCount: number
  cityLightRgb: [number, number, number]
  orbitalTier: 0 | 1 | 2 | 3
  orbitalTierLabel: string
}

export function hashInt(n: number): number {
  let x = (n ^ 0x9e3779b9) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0
  return (x ^ (x >>> 16)) >>> 0
}

export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function deriveMorphology(planet: Planet, civ?: Civilization): PlanetMorphology {
  const seed = hashInt(planet.id * 2654435761 + 481516)
  const env = planet.environment
  const min = planet.mineral
  const wealth = planet.wealth
  const tech = planet.techLevel
  const mil = planet.militaryPower

  let archetype: BiomeArchetype = 'temperate'
  let archetypeLabel = '温带陆海星 (Temperate)'

  if (planet.state === 'ruins') {
    archetype = 'ruins'
    archetypeLabel = '文明废墟 (Ruins)'
  } else if (planet.state === 'barren') {
    archetype = 'barren'
    archetypeLabel = '荒芜矿岩 (Barren)'
  } else if (env >= 72) {
    archetype = 'oceanic'
    archetypeLabel = '海洋生态圈 (Oceanic)'
  } else if (env < 36 && min >= 65) {
    archetype = 'industrial'
    archetypeLabel = '工业矿冶星 (Industrial)'
  } else if (env < 45) {
    archetype = 'arid'
    archetypeLabel = '干旱峡谷星 (Arid)'
  } else if (tech >= 60) {
    archetype = 'technocratic'
    archetypeLabel = '高科星港 (Arcology)'
  }

  const displacementAmp =
    archetype === 'barren' || archetype === 'ruins'
      ? 0.125
      : archetype === 'industrial'
        ? 0.105
        : archetype === 'arid'
          ? 0.092
          : archetype === 'oceanic'
            ? 0.055
            : 0.07 + (min / 100) * 0.038

  const terrainFreq =
    archetype === 'oceanic' ? 2.55 : archetype === 'arid' || archetype === 'industrial' ? 2.1 : 1.9 + ((seed % 100) / 100) * 0.65

  const ridgedWeight =
    archetype === 'industrial' || archetype === 'barren' || archetype === 'ruins'
      ? 0.72
      : archetype === 'arid'
        ? 0.58
        : archetype === 'oceanic'
          ? 0.22
          : 0.38

  const seaLevel =
    archetype === 'barren' || archetype === 'ruins'
      ? 0.0
      : archetype === 'oceanic'
        ? 0.56
        : archetype === 'arid'
          ? 0.34
          : archetype === 'industrial'
            ? 0.3
            : 0.48

  const craterCount =
    archetype === 'barren' || archetype === 'ruins'
      ? 14
      : archetype === 'industrial'
        ? 7
        : archetype === 'arid'
          ? 5
          : 0

  let atmoColor: [number, number, number] = [0.34, 0.62, 0.85]
  let atmoDensity = 0.62
  if (archetype === 'barren' || archetype === 'ruins') {
    atmoColor = [0.45, 0.48, 0.55]
    atmoDensity = 0.12
  } else if (archetype === 'oceanic') {
    atmoColor = [0.28, 0.72, 0.92]
    atmoDensity = 0.85
  } else if (archetype === 'industrial') {
    atmoColor = [0.85, 0.44, 0.22]
    atmoDensity = 0.78
  } else if (archetype === 'arid') {
    atmoColor = [0.82, 0.62, 0.34]
    atmoDensity = 0.48
  }

  const hasPlanetaryRing = min >= 75 || (planet.id % 5 === 1 && archetype !== 'oceanic')
  const ringColor =
    archetype === 'industrial' || archetype === 'arid'
      ? '#c89b6e'
      : archetype === 'barren' || archetype === 'ruins'
        ? '#9aa3b2'
        : '#9bc4d8'
  const ringTilt = 0.28 + ((seed % 37) / 37) * 0.42
  const moonCount = planet.isHomeworld ? 2 : planet.id % 2 === 0 ? 1 : 0

  // Civilization tendency drives surface architecture style & city light hue
  let archStyle: ArchitectureStyle = 'hub'
  let archStyleLabel = '星港塔群'
  let cityLightRgb: [number, number, number] = [255, 186, 86]

  if (civ?.tendency === 'expansionist' || mil >= 55) {
    archStyle = 'bastion'
    archStyleLabel = '要塞棱堡'
    cityLightRgb = [255, 126, 92]
  } else if (civ?.tendency === 'isolationist' || tech >= 60) {
    archStyle = 'spire'
    archStyleLabel = '观测尖塔'
    cityLightRgb = [132, 206, 255]
  } else if (civ?.tendency === 'diplomatic') {
    archStyle = 'dome'
    archStyleLabel = '穹顶商港'
    cityLightRgb = [255, 224, 132]
  }

  const surfaceStructureCount =
    planet.state !== 'active_civ'
      ? 0
      : Math.min(26, Math.max(4, Math.round((wealth / 100) * 16 + (mil / 100) * 10)))

  let orbitalTier: 0 | 1 | 2 | 3 = 0
  let orbitalTierLabel = 'T0 · 无轨道设施'
  if (planet.state === 'active_civ') {
    if (tech >= 65) {
      orbitalTier = 3
      orbitalTierLabel = 'T3 · 赤道星港环 + 穿梭机'
    } else if (tech >= 38) {
      orbitalTier = 2
      orbitalTierLabel = 'T2 · 旋转空间站 + 缆绳'
    } else if (tech >= 18) {
      orbitalTier = 1
      orbitalTierLabel = 'T1 · 遥测卫星阵列'
    }
  }

  return {
    seed,
    archetype,
    archetypeLabel,
    displacementAmp,
    terrainFreq,
    ridgedWeight,
    seaLevel,
    craterCount,
    atmoColor,
    atmoDensity,
    hasPlanetaryRing,
    ringColor,
    ringTilt,
    moonCount,
    archStyle,
    archStyleLabel,
    surfaceStructureCount,
    cityLightRgb,
    orbitalTier,
    orbitalTierLabel,
  }
}

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1274126177)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t * t * (3 - 2 * t)

function noise3D(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = smooth(x - ix)
  const fy = smooth(y - iy)
  const fz = smooth(z - iz)
  return lerp(
    lerp(
      lerp(hash3(ix, iy, iz, seed), hash3(ix + 1, iy, iz, seed), fx),
      lerp(hash3(ix, iy + 1, iz, seed), hash3(ix + 1, iy + 1, iz, seed), fx),
      fy,
    ),
    lerp(
      lerp(hash3(ix, iy, iz + 1, seed), hash3(ix + 1, iy, iz + 1, seed), fx),
      lerp(hash3(ix, iy + 1, iz + 1, seed), hash3(ix + 1, iy + 1, iz + 1, seed), fx),
      fy,
    ),
    fz,
  )
}

export type Crater = { x: number; y: number; z: number; radius: number; depth: number }

export function generateCraters(seed: number, count: number): Crater[] {
  const rand = mulberry32(seed + 919)
  const list: Crater[] = []
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2
    const phi = Math.acos(2 * rand() - 1)
    list.push({
      x: Math.sin(phi) * Math.cos(theta),
      y: Math.cos(phi),
      z: Math.sin(phi) * Math.sin(theta),
      radius: 0.14 + rand() * 0.24,
      depth: 0.14 + rand() * 0.16,
    })
  }
  return list
}

export function sampleElevation(
  nx: number,
  ny: number,
  nz: number,
  morph: PlanetMorphology,
  craters: Crater[],
): number {
  const f = morph.terrainFreq
  let fbm = 0
  let ridge = 0
  let amp = 0.5
  let freq = 1
  let norm = 0

  for (let i = 0; i < 4; i++) {
    const v = noise3D(nx * f * freq + 2.3, ny * f * freq - 1.7, nz * f * freq + 4.1, morph.seed + i * 73)
    fbm += v * amp
    const r = 1 - Math.abs(v * 2 - 1)
    ridge += r * r * amp
    norm += amp
    amp *= 0.5
    freq *= 2.05
  }

  let h = lerp(fbm / norm, ridge / norm, morph.ridgedWeight)
  for (const c of craters) {
    const d = Math.hypot(nx - c.x, ny - c.y, nz - c.z)
    if (d < c.radius) {
      const t = d / c.radius
      const bowl =
        t < 0.72
          ? -c.depth * (1 - (t / 0.72) * (t / 0.72))
          : c.depth * 0.28 * Math.sin(((t - 0.72) / 0.28) * Math.PI)
      h += bowl
    }
  }
  return Math.max(0, Math.min(1, h))
}
