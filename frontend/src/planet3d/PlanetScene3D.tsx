import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Civilization, GalaxyMorphology, Planet } from '../apis/client'
import {
  deriveMorphology,
  generateCraters,
  mulberry32,
  sampleElevation,
  type PlanetMorphology,
} from './morphogenesis'

export type Camera3D = {
  azimuth: number
  elevation: number
  distance: number
}

type PlanetScene3DProps = {
  planet: Planet
  civ?: Civilization
  morphology: GalaxyMorphology
  camera: Camera3D
  onCameraChange: (cam: Camera3D) => void
  sunAngle: number
  wireframe: boolean
  label?: string
}

function biomeVertexColor(
  elev: number,
  absLat: number,
  morph: PlanetMorphology,
): [number, number, number] {
  if (morph.archetype === 'ruins') {
    const g = 0.18 + elev * 0.26
    return [g * 1.12, g * 0.92, g * 0.86]
  }
  if (morph.archetype === 'barren') {
    const g = 0.24 + elev * 0.34
    return [g * 1.08, g * 0.98, g * 0.9]
  }
  if (absLat > 0.85 + (elev - 0.5) * 0.14 && morph.archetype !== 'industrial') {
    return [0.82, 0.86, 0.9]
  }
  if (elev < morph.seaLevel) return [0.06, 0.18, 0.28]

  const landT = Math.min(1, (elev - morph.seaLevel) / Math.max(0.15, 1 - morph.seaLevel))
  if (morph.archetype === 'oceanic') {
    if (landT < 0.12) return [0.72, 0.68, 0.52]
    if (landT < 0.68) return [0.16 + landT * 0.1, 0.44 + landT * 0.14, 0.24]
    return [0.56, 0.58, 0.56]
  }
  if (morph.archetype === 'industrial') {
    if (landT < 0.22) return [0.24, 0.17, 0.14]
    if (landT < 0.72) return [0.48, 0.26, 0.17]
    return [0.64, 0.46, 0.34]
  }
  if (morph.archetype === 'arid') {
    if (landT < 0.3) return [0.62, 0.46, 0.28]
    if (landT < 0.72) return [0.74, 0.54, 0.33]
    return [0.52, 0.38, 0.27]
  }
  if (morph.archetype === 'technocratic') {
    if (landT < 0.4) return [0.24, 0.34, 0.38]
    if (landT < 0.75) return [0.36, 0.44, 0.48]
    return [0.76, 0.82, 0.86]
  }
  if (landT < 0.1) return [0.64, 0.6, 0.46]
  if (landT < 0.6) return [0.24, 0.46, 0.27]
  if (landT < 0.82) return [0.46, 0.44, 0.4]
  return [0.82, 0.85, 0.88]
}

export function PlanetScene3D({
  planet,
  civ,
  morphology,
  camera,
  onCameraChange,
  sunAngle,
  wireframe,
  label,
}: PlanetScene3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)

  const camRef = useRef(camera)
  camRef.current = camera
  const sunRef = useRef(sunAngle)
  sunRef.current = sunAngle
  const onCamChangeRef = useRef(onCameraChange)
  onCamChangeRef.current = onCameraChange
  const dragRef = useRef<{ x: number; y: number; az: number; el: number } | null>(null)

  const rootGroupRef = useRef<THREE.Group | null>(null)
  const skyGroupRef = useRef<THREE.Group | null>(null)
  const animPartsRef = useRef<{
    planetPivot?: THREE.Group
    orbitPivot?: THREE.Group
    moons: { pivot: THREE.Group; speed: number }[]
    shuttles: { mesh: THREE.Mesh; angle: number; speed: number; radius: number }[]
  }>({ moons: [], shuttles: [] })

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setWebglFailed(true)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(host.clientWidth || 400, host.clientHeight || 400)
    host.innerHTML = ''
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const threeCam = new THREE.PerspectiveCamera(
      38,
      (host.clientWidth || 400) / Math.max(1, host.clientHeight || 400),
      0.1,
      100,
    )

    const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.35)
    scene.add(sunLight)
    const rimLight = new THREE.DirectionalLight(0x52789e, 0.45)
    rimLight.position.set(-5, -2, -4)
    scene.add(rimLight)
    scene.add(new THREE.AmbientLight(0x283240, 0.45))

    const skyGroup = new THREE.Group()
    scene.add(skyGroup)
    skyGroupRef.current = skyGroup

    const rootGroup = new THREE.Group()
    scene.add(rootGroup)
    rootGroupRef.current = rootGroup

    const ro = new ResizeObserver(() => {
      const w = host.clientWidth
      const h = host.clientHeight
      if (w > 0 && h > 0) {
        threeCam.aspect = w / h
        threeCam.updateProjectionMatrix()
        renderer.setSize(w, h)
      }
    })
    ro.observe(host)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let rafId = 0
    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop)
      const c = camRef.current
      const el = Math.max(-1.25, Math.min(1.25, c.elevation))
      threeCam.position.set(
        c.distance * Math.cos(el) * Math.sin(c.azimuth),
        c.distance * Math.sin(el),
        c.distance * Math.cos(el) * Math.cos(c.azimuth),
      )
      threeCam.lookAt(0, 0, 0)

      // Drift the whole orbital system in the camera plane, keeping the sky
      // and controls steady. Scale with distance so zooming won't magnify it.
      const phase = now * (2 * Math.PI / 8200)
      const amplitude = reducedMotion.matches ? 0 : c.distance * 0.0038
      rootGroup.position.set(.28 * Math.cos(phase), Math.sin(phase), 0)
        .multiplyScalar(amplitude).applyQuaternion(threeCam.quaternion)

      const rad = (sunRef.current * Math.PI) / 180
      sunLight.position.set(Math.cos(rad) * 10, 2.8, Math.sin(rad) * 10)

      const parts = animPartsRef.current
      if (parts.planetPivot) parts.planetPivot.rotation.y += 0.0022
      if (parts.orbitPivot) parts.orbitPivot.rotation.y += 0.004
      for (const m of parts.moons) m.pivot.rotation.y += m.speed
      for (const sh of parts.shuttles) {
        sh.angle += sh.speed
        sh.mesh.position.set(Math.cos(sh.angle) * sh.radius, Math.sin(sh.angle * 2) * 0.06, Math.sin(sh.angle) * sh.radius)
      }

      renderer.render(scene, threeCam)
    }
    loop(performance.now())

    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
      const disposeTree = (g: THREE.Group) => {
        g.traverse((obj) => {
          if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose()
          if ((obj as THREE.Mesh).material) {
            const m = (obj as THREE.Mesh).material
            if (Array.isArray(m)) m.forEach((x) => x.dispose())
            else m.dispose()
          }
        })
      }
      disposeTree(rootGroup)
      disposeTree(skyGroup)
      renderer.dispose()
      host.innerHTML = ''
    }
  }, [])

  // Position-aware 3D Milky Way Skybox
  useEffect(() => {
    const sky = skyGroupRef.current
    if (!sky) return
    while (sky.children.length > 0) {
      const ch = sky.children[0]
      sky.remove(ch)
      ch.traverse((obj) => {
        if ((obj as THREE.Points).geometry) (obj as THREE.Points).geometry.dispose()
        if ((obj as THREE.Points).material) {
          const m = (obj as THREE.Points).material
          if (Array.isArray(m)) m.forEach((x) => x.dispose())
          else m.dispose()
        }
      })
    }

    const bandGroup = new THREE.Group()
    bandGroup.rotation.z = morphology === 'elliptical' ? -0.2 : -0.44
    bandGroup.rotation.y = Math.atan2(-(planet.y - 340), -(planet.x - 500))
    sky.add(bandGroup)

    const rand = mulberry32(424299 + planet.systemId * 997)
    const gauss = () => {
      const u1 = Math.max(1e-6, rand())
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * rand())
    }

    const bandSpread = morphology === 'elliptical' ? 0.5 : morphology === 'ring' ? 0.13 : 0.17
    const starCount = 2400
    const pos = new Float32Array(starCount * 3)
    const col = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i++) {
      const inBand = i < 1750
      const r = 24 + rand() * 18
      const theta = rand() * Math.PI * 2
      const yNorm = inBand ? Math.max(-0.98, Math.min(0.98, gauss() * bandSpread)) : 2 * rand() - 1
      const horiz = Math.sqrt(Math.max(0, 1 - yNorm * yNorm))
      pos[i * 3] = r * horiz * Math.cos(theta)
      pos[i * 3 + 1] = r * yNorm
      pos[i * 3 + 2] = r * horiz * Math.sin(theta)
      const b = (inBand ? 0.55 : 0.32) + rand() * 0.45
      col[i * 3] = (morphology === 'elliptical' ? 0.96 : 0.82) * b
      col[i * 3 + 1] = 0.88 * b
      col[i * 3 + 2] = (morphology === 'elliptical' ? 0.72 : 0.96) * b
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    bandGroup.add(
      new THREE.Points(
        geo,
        new THREE.PointsMaterial({ size: 0.088, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
      ),
    )
  }, [morphology, planet.systemId, planet.x, planet.y])

  // Procedural 3D planet geometry driven by backend Planet metrics
  useEffect(() => {
    const root = rootGroupRef.current
    if (!root) return
    while (root.children.length > 0) {
      const ch = root.children[0]
      root.remove(ch)
      ch.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose()
        if ((obj as THREE.Mesh).material) {
          const m = (obj as THREE.Mesh).material
          if (Array.isArray(m)) m.forEach((x) => x.dispose())
          else m.dispose()
        }
      })
    }

    const morph = deriveMorphology(planet, civ)
    const craters = generateCraters(morph.seed, morph.craterCount)
    const rand = mulberry32(morph.seed + 777)

    const planetPivot = new THREE.Group()
    root.add(planetPivot)

    const landGeo = new THREE.SphereGeometry(1, 160, 112)
    const posAttr = landGeo.attributes.position
    const colorsArr = new Float32Array(posAttr.count * 3)
    const landSites: { dir: THREE.Vector3; radius: number }[] = []
    const v = new THREE.Vector3()

    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).normalize()
      const elev = sampleElevation(v.x, v.y, v.z, morph, craters)
      const r = 1.0 + (elev - morph.seaLevel) * morph.displacementAmp
      posAttr.setXYZ(i, v.x * r, v.y * r, v.z * r)
      const [cr, cg, cb] = biomeVertexColor(elev, Math.abs(v.y), morph)
      colorsArr[i * 3] = cr
      colorsArr[i * 3 + 1] = cg
      colorsArr[i * 3 + 2] = cb
      if (elev > morph.seaLevel + 0.04 && elev < 0.78 && Math.abs(v.y) < 0.76) {
        landSites.push({ dir: v.clone(), radius: r })
      }
    }
    landGeo.setAttribute('color', new THREE.BufferAttribute(colorsArr, 3))
    landGeo.computeVertexNormals()

    planetPivot.add(
      new THREE.Mesh(
        landGeo,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: morph.archetype === 'industrial' || morph.archetype === 'barren' || morph.archetype === 'ruins' ? 0.92 : 0.78,
          metalness: morph.archetype === 'technocratic' ? 0.18 : 0.05,
          flatShading: morph.archetype === 'barren' || morph.archetype === 'industrial' || morph.archetype === 'ruins',
          wireframe,
        }),
      ),
    )

    if (morph.seaLevel > 0) {
      planetPivot.add(
        new THREE.Mesh(
          new THREE.SphereGeometry(1, 160, 112),
          new THREE.MeshStandardMaterial({
            color: morph.archetype === 'oceanic' ? 0x164e78 : morph.archetype === 'industrial' ? 0x3b2c26 : 0x1a4668,
            roughness: 0.48,
            metalness: 0.22,
            transparent: true,
            opacity: 0.88,
            wireframe,
          }),
        ),
      )
    }

    if (morph.surfaceStructureCount > 0 && landSites.length > 0) {
      const lightColor = new THREE.Color(
        morph.cityLightRgb[0] / 255,
        morph.cityLightRgb[1] / 255,
        morph.cityLightRgb[2] / 255,
      )
      const scaleF = 0.55 + (planet.wealth / 100) * 0.95
      const structMat = new THREE.MeshStandardMaterial({
        color: 0xd8dce3,
        emissive: lightColor,
        emissiveIntensity: 0.45 + (planet.wealth / 100) * 1.15,
        roughness: 0.4,
        metalness: 0.5,
      })
      const step = Math.max(1, Math.floor(landSites.length / morph.surfaceStructureCount))
      const up = new THREE.Vector3(0, 1, 0)
      for (let k = 0; k < morph.surfaceStructureCount; k++) {
        const site = landSites[(k * step + (morph.seed % step)) % landSites.length]
        const h = (0.032 + rand() * 0.048) * scaleF
        const geo =
          morph.archStyle === 'spire'
            ? new THREE.ConeGeometry(0.014, h * 1.4, 4)
            : morph.archStyle === 'bastion'
              ? new THREE.CylinderGeometry(0.012, 0.024, h * 0.9, 6)
              : morph.archStyle === 'dome'
                ? new THREE.SphereGeometry(0.022 * scaleF, 10, 8)
                : new THREE.BoxGeometry(0.022, h, 0.022)
        const mesh = new THREE.Mesh(geo, structMat)
        mesh.position.copy(site.dir).multiplyScalar(site.radius + h * 0.3)
        mesh.quaternion.setFromUnitVectors(up, site.dir)
        planetPivot.add(mesh)
      }
    }

    if (morph.atmoDensity > 0.05) {
      planetPivot.add(
        new THREE.Mesh(
          new THREE.SphereGeometry(1.05, 80, 48),
          new THREE.ShaderMaterial({
            uniforms: {
              tint: {value: new THREE.Color(...morph.atmoColor)},
              density: {value: morph.atmoDensity},
            },
            vertexShader: `
              varying float angle;
              void main() {
                vec4 pos = modelViewMatrix * vec4(position, 1.);
                angle = abs(dot(normalize(normalMatrix * normal), normalize(pos.xyz)));
                gl_Position = projectionMatrix * pos;
              }`,
            fragmentShader: `
              varying float angle;
              uniform vec3 tint;
              uniform float density;
              void main() {
                float glow = smoothstep(0., .32, angle) * (1. - smoothstep(.32, .56, angle));
                gl_FragColor = vec4(tint, .55 * density * glow);
              }`,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      )
    }

    if (morph.hasPlanetaryRing) {
      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(1.32, 1.88, 72),
        new THREE.MeshBasicMaterial({
          color: morph.ringColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.34,
          wireframe,
        }),
      )
      ringMesh.rotation.x = Math.PI / 2 + morph.ringTilt
      ringMesh.rotation.y = 0.25
      root.add(ringMesh)
    }

    const orbitPivot = new THREE.Group()
    root.add(orbitPivot)
    const shuttles: { mesh: THREE.Mesh; angle: number; speed: number; radius: number }[] = []

    if (morph.orbitalTier >= 1) {
      const satCount = morph.orbitalTier === 1 ? 2 : 3
      for (let i = 0; i < satCount; i++) {
        const orbitR = 1.24 + i * 0.09
        const track = new THREE.Mesh(
          new THREE.RingGeometry(orbitR - 0.0025, orbitR + 0.0025, 64),
          new THREE.MeshBasicMaterial({ color: 0x8f8c84, side: THREE.DoubleSide, transparent: true, opacity: 0.3 }),
        )
        track.rotation.x = Math.PI / 2 + (i - 1) * 0.42
        orbitPivot.add(track)
        const sat = new THREE.Mesh(
          new THREE.BoxGeometry(0.05, 0.02, 0.02),
          new THREE.MeshStandardMaterial({ color: 0xebe7df, emissive: 0x5798c4, emissiveIntensity: 0.6 }),
        )
        const a = i * 2.2
        sat.position.set(Math.cos(a) * orbitR, Math.sin(a) * 0.22 * (i - 1), Math.sin(a) * orbitR)
        orbitPivot.add(sat)
      }
    }

    if (morph.orbitalTier >= 2) {
      const station = new THREE.Mesh(
        new THREE.TorusGeometry(0.085, 0.016, 10, 24),
        new THREE.MeshStandardMaterial({ color: 0xebe7df, emissive: 0xd49b3a, emissiveIntensity: 0.45, metalness: 0.7, roughness: 0.25 }),
      )
      station.position.set(1.42, 0, 0)
      orbitPivot.add(station)
      const tether = new THREE.Mesh(
        new THREE.CylinderGeometry(0.003, 0.003, 0.44, 6),
        new THREE.MeshBasicMaterial({ color: 0xdf6b35, transparent: true, opacity: 0.75 }),
      )
      tether.rotation.z = Math.PI / 2
      tether.position.set(1.2, 0, 0)
      orbitPivot.add(tether)
    }

    if (morph.orbitalTier >= 3) {
      const dockRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.56, 0.015, 8, 84),
        new THREE.MeshStandardMaterial({ color: 0xebe7df, emissive: 0x5798c4, emissiveIntensity: 0.55, metalness: 0.8, roughness: 0.2, wireframe }),
      )
      dockRing.rotation.x = Math.PI / 2 + 0.1
      orbitPivot.add(dockRing)
      for (let i = 0; i < 4; i++) {
        const sh = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.016, 0.016), new THREE.MeshBasicMaterial({ color: 0xdf6b35 }))
        root.add(sh)
        shuttles.push({ mesh: sh, angle: (i * Math.PI) / 2, speed: 0.012 + i * 0.002, radius: 1.56 })
      }
    }

    const moons: { pivot: THREE.Group; speed: number }[] = []
    for (let m = 0; m < morph.moonCount; m++) {
      const mPivot = new THREE.Group()
      mPivot.rotation.z = m === 0 ? 0.18 : -0.26
      const moonMesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.1 + m * 0.035, 2),
        new THREE.MeshStandardMaterial({ color: m === 0 ? 0x8f8c84 : 0x736c66, roughness: 0.95, flatShading: true }),
      )
      moonMesh.position.set(1.98 + m * 0.36, 0, 0)
      mPivot.add(moonMesh)
      root.add(mPivot)
      moons.push({ pivot: mPivot, speed: m === 0 ? 0.0055 : -0.0038 })
    }

    animPartsRef.current = { planetPivot, orbitPivot, moons, shuttles }
  }, [
    planet.id,
    planet.state,
    planet.mineral,
    planet.environment,
    planet.wealth,
    planet.techLevel,
    planet.militaryPower,
    civ?.tendency,
    wireframe,
  ])

  if (webglFailed) {
    return (
      <div className="flex size-full flex-col items-center justify-center bg-[#0b0d10] p-6 font-mono text-xs text-stone">
        WEBGL 不可用，已切换为数值观测模式
      </div>
    )
  }

  return (
    <div
      className="relative size-full cursor-grab active:cursor-grabbing select-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        dragRef.current = { x: e.clientX, y: e.clientY, az: camera.azimuth, el: camera.elevation }
      }}
      onLostPointerCapture={() => {
        dragRef.current = null
      }}
      onPointerMove={(e) => {
        const d = dragRef.current
        if (!d) return
        onCamChangeRef.current({
          ...camRef.current,
          azimuth: d.az - (e.clientX - d.x) * 0.008,
          elevation: Math.max(-1.2, Math.min(1.2, d.el + (e.clientY - d.y) * 0.007)),
        })
      }}
      onWheel={(e) => {
        const nextDist = Math.max(2.0, Math.min(5.6, camRef.current.distance + (e.deltaY > 0 ? 0.22 : -0.22)))
        onCamChangeRef.current({ ...camRef.current, distance: nextDist })
      }}
    >
      <div ref={hostRef} className="size-full" />
      {label && (
        <div className="pointer-events-none absolute top-3 left-3 border border-rule bg-[#0b0d10e8] px-2.5 py-1 font-mono text-[11px] text-bone">
          {label}
        </div>
      )}
    </div>
  )
}
