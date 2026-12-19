import type { Civilization, Planet, StarSystem, OngoingTask } from '../apis/client'

export const STATE_LABELS: Record<string, string> = {
  active_civ: '活跃文明',
  barren: '荒芜矿星',
  primitive: '原始生命',
  ruins: '文明废墟',
  void: '虚空',
}

export const RELATION_LABELS: Record<string, string> = {
  uncontacted: '未接触',
  contacted: '已接触',
  allied: '已建交',
  war: '交战中',
  subjugated: '已臣服',
}

export const STAT_ROWS = [
  ['mineral', '矿产 MIN', '#d49b3a'],
  ['environment', '环境 ENV', '#6ba368'],
  ['wealth', '财力 WLT', '#df6b35'],
  ['techLevel', '科技 TEC', '#5798c4'],
  ['stability', '稳定 STB', '#8f8c84'],
  ['militaryPower', '战力 MIL', '#ebe7df'],
] as const

type Palette = ReadonlyMap<number, Civilization>

export function systemColor(s: StarSystem, civs: Palette) {
  if (s.isContested) return '#c94c4c'
  return (s.dominantCivId !== null && civs.get(s.dominantCivId)?.color) || '#5798c4'
}

export function planetColor(p: Planet, civs: Palette) {
  if (p.state === 'ruins') return '#343d50'
  return p.ownerCivId === null ? '#92a6c4' : civs.get(p.ownerCivId)?.color ?? '#ebe7df'
}

export function taskColor(kind: OngoingTask['kind']) {
  return kind === 'colonize' ? '#6ba368' : '#d49b3a'
}
