export type PlanetState = 'void' | 'barren' | 'primitive' | 'active_civ' | 'ruins'
export type GalaxyMorphology = 'spiral' | 'ring' | 'elliptical'
export type CivTendency = 'player' | 'expansionist' | 'diplomatic' | 'isolationist'
export type ActionType =
  | 'rest_and_develop'
  | 'declare_war'
  | 'transfer_internal'
  | 'propose_alliance'
  | 'transfer_external'
  | 'colonize'
  | 'build_military'
  | 'restore_eco'
  | 'cultural_outreach'
export type RelationType = 'uncontacted' | 'contacted' | 'allied' | 'war' | 'subjugated'
export type EndingType =
  | 'dominion'
  | 'chaos'
  | 'as_before'
  | 'grand_unity'
  | 'utopian_illusion'
  | 'poetry'

export type Planet = {
  id: number
  name: string
  x: number
  y: number
  systemId: number
  state: PlanetState
  ownerCivId: number | null
  isHomeworld: boolean
  isAutoManaged: boolean
  mineral: number
  environment: number
  wealth: number
  techLevel: number
  development: number
  stability: number
  militaryPower: number
}

export type StarSystem = {
  id: number
  name: string
  x: number
  y: number
  morphology: GalaxyMorphology
  planetIds: number[]
  dominantCivId: number | null
  isContested: boolean
  systemHazard: number
}

export type FogSystemStub = {
  id: number
  x: number
  y: number
  morphology: GalaxyMorphology
}

export type Civilization = {
  id: number
  name: string
  color: string
  tendency: CivTendency
  homePlanetId: number
  isAlive: boolean
  hasEverContacted: boolean
  techTier: number
  visionRadius: number
  influenceRadius: number
  growthRate?: number
  totalEnergy: number
  culturePower: number
  ownedPlanets: number[]
}

export type HyperlaneEdge = {
  id: number
  fromPlanetId: number
  toPlanetId: number
  isInterSystem: boolean
  weight: number
}

export type OngoingTask = {
  id: string
  kind: 'transfer_internal' | 'transfer_external' | 'colonize'
  fromPlanetId: number
  toPlanetId: number
  initiatorCivId: number
  remainingTicks: number
  mineralPayload: number
  militaryPayload: number
}

export type WarSession = {
  id: string
  attackerPlanetId: number
  defenderPlanetId: number
  attackerCivId: number
  defenderCivId: number
  startedTick: number
  wasAlliedBefore: boolean
}

export type PendingRequest = {
  id: string
  fromCivId: number
  toCivId: number
  fromPlanetId: number
  toPlanetId: number
  kind: 'alliance' | 'transfer_external'
  mineralAmount: number
  militaryAmount: number
  createdTick: number
}

export type DiplomacyRelation = {
  civA: number
  civB: number
  relation: RelationType
  favorability: number
}

export type TurnEvent = {
  milestone?: string | null
  tick: number
  kind: string
  sourcePlanetId: number | null
  targetPlanetId: number | null
  summary: string
}

export type UniverseSize = 'small' | 'medium' | 'large'

export type VisibleWorldResponse = {
  saveId: string
  saveName: string
  universeSize: string
  worldWidth: number
  worldHeight: number
  tick: number
  maxTicks: number
  isolationThreshold: number
  playerCivId: number
  visibleSystems: StarSystem[]
  foggedSystems: FogSystemStub[]
  visiblePlanets: Planet[]
  visibleEdges: HyperlaneEdge[]
  visibleCivilizations: Civilization[]
  visibleTasks: OngoingTask[]
  visibleWars: WarSession[]
  incomingRequests: PendingRequest[]
  outgoingRequests?: PendingRequest[]
  relations: DiplomacyRelation[]
  recentEvents: TurnEvent[]
  ending: EndingType | null
  isolationWarning: boolean
  totalPlanetCount: number
  revealedPlanetCount: number
}

export type Observation<A> = {firstTick: number; lastTick: number; data: A}
export type FieldGuide = {
  startTick: number
  tick: number
  planets: Observation<Planet>[]
  systems: Observation<StarSystem>[]
  civilizations: Observation<Civilization>[]
  relations: DiplomacyRelation[]
}

export type Chronicle = {
  id: string
  tick: number
  startTick: number
  reasons: string[]
  facts: string[]
  status: 'generating' | 'text_ready' | 'ready' | 'fallback'
  title: string
  text: string
  mood: string
  aiText: boolean
  illustrated: boolean
  notice: string
  attempts: number
}

export type ChronicleBook = {
  entries: Chronicle[]
  mode: 'MOCK' | 'TEXT_ONLY' | 'FULL'
  configured: boolean
  textUsed: number
  textLimit: number
  imageUsed: number
  imageLimit: number
  dailyImages: number
  dailyLimit: number
  tokens: number
  periodicImage: boolean
}

export type ChronicleSettings = {
  mode: ChronicleBook['mode']
  textModel: string
  imageModel: string
  textLimit: number
  imageLimit: number
  textTimeout: number
  imageTimeout: number
  periodicImage: boolean
}

export type ChronicleSettingsView = {
  settings: ChronicleSettings
  defaults: ChronicleSettings
  modes: ChronicleSettings['mode'][]
  textModels: string[]
  imageModels: string[]
  keySource: 'personal' | 'shared' | 'none' | 'error'
  configured: boolean
  textUsed: number
  imageUsed: number
  dailyTextsLeft: number
  dailyImagesLeft: number
}

export type HistoryEntry = {
  tick: number
  systems: number
  territory: number
  civilizations: number
  technology: number
  strength: number
  events: TurnEvent[]
  partial: boolean
}

export type BranchInfo = {
  saveId: string
  saveName: string
  parentId: string | null
  forkTick: number
  tick: number
  ending: EndingType | null
  firstRestorable: number
}

export type SaveSummary = {
  saveId: string
  saveName: string
  tick: number
  ending: EndingType | null
  updatedAt: number
}

export type AuthResponse = {
  userToken: string
  user: { id: string; username: string }
}

export type PlayerCommand = {
  planetId: number
  action: ActionType
  targetPlanetId?: number | null
  mineralAmount?: number | null
  militaryAmount?: number | null
}

export type DiplomacyReply = {
  requestId: string
  accept: boolean
}

async function postApi<T>(apiName: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/${apiName}`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `请求失败 (${res.status})`)
  }
  return data as T
}

export const api = {
  health: async () => {
    const res = await fetch('/api/health')
    return res.json() as Promise<{ status: string; dbMode: string }>
  },
  register: (username: string, password: string) =>
    postApi<AuthResponse>('registeraccountapi', { username, password }),
  login: (username: string, password: string) =>
    postApi<AuthResponse>('loginaccountapi', { username, password }),
  listSaves: (userToken: string) =>
    postApi<{ saves: SaveSummary[] }>('listsavesapi', { userToken }),
  listBranches: (userToken: string, saveId: string, signal: AbortSignal) =>
    postApi<BranchInfo[]>('listbranchesapi', { userToken,saveId },signal),
  forkBranch: (userToken: string, saveId: string, tick: number, name: string) =>
    postApi<VisibleWorldResponse>('forkbranchapi', { userToken,saveId,tick,name }),
  createSave: (
    userToken: string,
    opts: {
      saveName: string
      universeSize: UniverseSize
      systemCount?: number | null
      planetsPerSystemMin?: number | null
      planetsPerSystemMax?: number | null
      worldSeed?: number | null
    },
  ) => postApi<VisibleWorldResponse>('createsaveapi', { userToken, ...opts }),
  getVisibleWorld: (userToken: string, saveId: string) =>
    postApi<VisibleWorldResponse>('getvisibleworldapi', { userToken, saveId }),
  chronicleSettings: (userToken: string, saveId: string, signal: AbortSignal) =>
    postApi<ChronicleSettingsView>('getchroniclesettingsapi', { userToken, saveId }, signal),
  tokenHubPublicKey: (userToken: string) =>
    postApi<{ publicKey: string; label: string }>('gettokenhubpublickeyapi', { userToken }),
  updateChronicleSettings: (userToken: string, saveId: string, settings: ChronicleSettings, encryptedKey?: string, clearKey = false) =>
    postApi<ChronicleSettingsView>('updatechroniclesettingsapi', { userToken, saveId, settings, encryptedKey, clearKey }),
  chronicles: (userToken: string,saveId: string,signal: AbortSignal) =>
    postApi<ChronicleBook>('listchroniclesapi',{userToken,saveId},signal),
  chronicleImage: (userToken: string,saveId: string,entryId: string,signal: AbortSignal) =>
    postApi<string>('getchronicleimageapi',{userToken,saveId,entryId},signal),
  retryChronicle: (userToken: string,saveId: string,entryId: string) =>
    postApi<boolean>('retrychronicleapi',{userToken,saveId,entryId}),
  fieldGuide: (userToken: string, saveId: string, tick: number, signal: AbortSignal) =>
    postApi<FieldGuide>('getfieldguideapi', { userToken, saveId, tick }, signal),
  listHistory: (userToken: string, saveId: string, signal: AbortSignal) =>
    postApi<HistoryEntry[]>('listhistoryapi', { userToken, saveId }, signal),
  historyFrame: (userToken: string, saveId: string, tick: number, signal: AbortSignal) =>
    postApi<VisibleWorldResponse>('gethistoryframeapi', { userToken, saveId, tick }, signal),
  deleteSave: (userToken: string, saveId: string) =>
    postApi<{ deleted: boolean; saveId: string }>('deletesaveapi', { userToken, saveId }),
  toggleAutoManage: (userToken: string, saveId: string, planetId: number, enabled: boolean) =>
    postApi<VisibleWorldResponse>('toggleautomanageapi', {
      userToken,
      saveId,
      planetId,
      enabled,
    }),
  advanceTurn: (
    userToken: string,
    saveId: string,
    expectedTick: number,
    commands: PlayerCommand[],
    diplomacyReplies: DiplomacyReply[],
  ) =>
    postApi<{ world: VisibleWorldResponse; turnEvents: TurnEvent[] }>('advanceturnapi', {
      userToken,
      saveId,
      expectedTick,
      commands,
      diplomacyReplies,
    }),
  triggerIsolationEnding: (userToken: string, saveId: string) =>
    postApi<VisibleWorldResponse>('triggerisolationendingapi', { userToken, saveId }),
}
