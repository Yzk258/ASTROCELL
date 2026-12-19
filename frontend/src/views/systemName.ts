import type { GalaxyMorphology } from '../apis/client'

export const morphologyName: Record<GalaxyMorphology, string> = {
  spiral: '螺旋型',
  ring: '环状型',
  elliptical: '椭圆型',
}

export function systemName(system?: { name:string; morphology:GalaxyMorphology }) {
  return system ? system.name + ' · ' + morphologyName[system.morphology] : ''
}
