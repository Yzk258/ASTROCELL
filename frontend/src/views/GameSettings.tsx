import { Icon } from './Hud'
import { useEffect, useRef, useState } from 'react'
import { api, type ChronicleSettings, type ChronicleSettingsView } from '../apis/client'

type Mode = ChronicleSettings['mode']
type Props = { userToken: string; saveId: string; preview: boolean }
const modes: Record<Mode, string> = { FULL: '图文 API 优先', TEXT_ONLY: '仅文本 API', MOCK: '本地离线' }
const control = 'mt-1.5 block w-full min-w-0 border border-rule-strong bg-ink px-2 py-2 font-mono text-[13px] text-bone'
const previewKey = 'orbital-atlas.demo.settings.v1'

function demoSettings(): ChronicleSettingsView {
  const defaults: ChronicleSettings = {
    mode: 'FULL', textModel: 'deepseek-v4.1-flash', imageModel: 'hy-world2-panorama',
    textLimit: 20, imageLimit: 4, textTimeout: 45, imageTimeout: 130, periodicImage: false,
  }
  let settings = defaults
  try { settings = { ...defaults, ...JSON.parse(localStorage.getItem(previewKey) ?? '{}') } }
  catch { /* Storage may be disabled for local files. */ }
  return {
    defaults, settings, modes: ['FULL', 'TEXT_ONLY', 'MOCK'], configured: false, keySource: 'none',
    textModels: [defaults.textModel, 'deepseek-v4.1-flash-economy'],
    imageModels: [defaults.imageModel, 'wand-vega-image-lite'],
    textUsed: 0, imageUsed: 0, dailyTextsLeft: 60, dailyImagesLeft: 10,
  }
}

function ModelPanel({ kind, view, draft, change }: {
  kind: 'text' | 'image'; view: ChronicleSettingsView; draft: ChronicleSettings
  change: (patch: Partial<ChronicleSettings>) => void
}) {
  const text = kind === 'text'
  const name = text ? '文本' : '插图'
  const model = text ? 'textModel' : 'imageModel'
  const timeout = text ? 'textTimeout' : 'imageTimeout'
  const limit = text ? 'textLimit' : 'imageLimit'
  const max = view.defaults[limit]
  const used = text ? view.textUsed : view.imageUsed
  const left = text ? view.dailyTextsLeft : view.dailyImagesLeft
  const disabled = draft.mode === 'MOCK' || (!text && draft.mode !== 'FULL')
  const remaining = Math.max(0, draft[limit] - used) || 0
  const path = text ? '/chat/completions' : draft.imageModel === 'hy-world2-panorama'
    ? '/wand/hunyuan-image/world2-panorama' : '/wand/vega-images/generations'
  return <fieldset disabled={disabled} className="min-w-0 border border-rule bg-panel-alt p-4 disabled:opacity-60">
    <div className="flex items-center justify-between">
      <strong className="text-sm text-bone">{text ? '叙事文本' : '星史插图'}</strong>
      <span className="font-mono text-xs text-amber">
        {disabled ? '已关闭' : !remaining ? '本局额度已用尽' : !left ? '今日额度已用尽' : '本局剩余 ' + remaining + ' 次'}
      </span>
    </div>
    <div className="mb-3 mt-2 h-1 bg-rule-strong">
      <div className={text ? 'h-full bg-cerulean' : 'h-full bg-amber'}
        style={{width: Math.min(100, 100 * used / (draft[limit] || 1)) + '%'}}/>
    </div>
    <label className="block">模型
      <select aria-label={name + '模型'} className={control} value={draft[model]} onChange={e=>change({ [model]: e.target.value })}>
        {(text ? view.textModels : view.imageModels).map(m=><option key={m}>{m}</option>)}
      </select>
    </label>
    <div className="mt-1 break-all font-mono text-[11px] text-stone">{path}</div>
    <div className="mt-3 grid grid-cols-2 gap-3">
      <label>每局上限（次）
        <input aria-label={name + '每局上限'} className={control} type="number" required min={0} max={max}
          value={Number.isNaN(draft[limit]) ? '' : draft[limit]} onChange={e=>change({ [limit]: e.target.valueAsNumber })}/>
      </label>
      <label>超时（秒）
        <input aria-label={name + '超时'} className={control} type="number" required min={1} max={text ? 90 : 180}
          value={Number.isNaN(draft[timeout]) ? '' : draft[timeout]} onChange={e=>change({ [timeout]: e.target.valueAsNumber })}/>
      </label>
    </div>
    <div className="mt-2 flex justify-between text-[11px] text-stone">
      <span>已用 {used} 次 · 最多 {max} 次</span><span>1 – {text ? 90 : 180} 秒</span>
    </div>
  </fieldset>
}

async function encryptKey(userToken: string, value: string) {
  if (!/^[!-~]{8,300}$/.test(value)) throw new Error('请输入完整的 API Key，长度为 8 至 300 个字符，不含空格。')
  const { publicKey, label } = await api.tokenHubPublicKey(userToken)
  const decode = (data: string) => Uint8Array.from(atob(data), c => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('spki', decode(publicKey),
    { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
  const ciphertext = await crypto.subtle.encrypt({ name: 'RSA-OAEP', label: decode(label) },
    key, new TextEncoder().encode(value))
  return btoa(String.fromCharCode(...new Uint8Array(ciphertext)))
}

function SettingsDialog({ userToken, saveId, preview, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [clearKey, setClearKey] = useState(false)
  const [editingKey, setEditingKey] = useState(false)
  const canEncrypt = window.isSecureContext && Boolean(window.crypto?.subtle)
  const [view, setView] = useState<ChronicleSettingsView>()
  const [draft, setDraft] = useState<ChronicleSettings>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    dialog.current?.showModal()
    async function load() {
      try {
        const result = preview ? demoSettings() : await api.chronicleSettings(userToken, saveId, abort.signal)
        if (!abort.signal.aborted) { setView(result); setDraft(result.settings) }
      } catch (err) {
        if (!abort.signal.aborted) setError(err instanceof Error ? err.message : '读取设置失败')
      }
    }
    void load()
    return () => abort.abort()
  }, [userToken, saveId, preview])

  function change(patch: Partial<ChronicleSettings>) {
    setError('')
    setDraft(current => current && { ...current, ...patch })
  }
  async function save() {
    if (!view || !draft || saving) return
    setSaving(true)
    try {
      const settings = { ...draft }
      // Disabled inputs skip browser validation. Keep valid edits when the mode changes.
      function valid(value: number, min: number, max: number, previous: number) {
        return Number.isInteger(value) && value >= min && value <= max ? value : previous
      }
      settings.textLimit = valid(draft.textLimit, 0, view.defaults.textLimit, view.settings.textLimit)
      settings.imageLimit = valid(draft.imageLimit, 0, view.defaults.imageLimit, view.settings.imageLimit)
      settings.textTimeout = valid(draft.textTimeout, 1, 90, view.settings.textTimeout)
      settings.imageTimeout = valid(draft.imageTimeout, 1, 180, view.settings.imageTimeout)
      if (preview) localStorage.setItem(previewKey, JSON.stringify(settings))
      else {
        const value = input.current?.value.trim()
        const encrypted = value && !clearKey ? await encryptKey(userToken, value) : undefined
        await api.updateChronicleSettings(userToken, saveId, settings, encrypted, clearKey)
        if (input.current) input.current.value = ''
      }
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试')
      setSaving(false)
    }
  }
  return <dialog ref={dialog} aria-label="游戏设置" onCancel={e=>{ e.preventDefault(); if (!saving) close() }}
    className="fixed inset-0 m-auto max-h-[94dvh] w-[min(94vw,736px)] max-w-none overflow-auto border border-rule-strong bg-panel text-left font-sans text-xs text-[#b8bec6] shadow-2xl backdrop:bg-black/75">
    <div className="flex items-center gap-4 border-b border-rule px-5 py-4">
      <h2 className="border-l-4 border-signal pl-3 text-base font-semibold tracking-widest text-bone">游戏设置</h2>
      <span className="font-mono text-[11px] tracking-wider text-stone">AI / 图文编年史</span>
      <button autoFocus disabled={saving} className="ml-auto text-bone hover:text-signal" onClick={close}>关闭 ×</button>
    </div>
    {view && draft ? <form onSubmit={e=>{e.preventDefault(); void save()}}>
      <fieldset disabled={saving} className="min-w-0 space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><b className="mr-3 text-sm text-bone">TokenHub</b><span className="font-mono text-[11px]">https://tokenhub.tencentmaas.com/v1</span></div>
          <span className={view.configured && !preview ? 'text-sage' : 'text-amber'}>
            {preview ? '● 离线演示' : view.keySource === 'personal' ? '● 个人密钥已配置' :
              view.keySource === 'shared' ? '● 使用服务器共享密钥' :
              view.keySource === 'error' ? '● 配置读取失败 · 本地生成' : '● 未配置密钥 · 本地生成'}
          </span>
        </div>
        {!preview && <div>
          <div className="flex items-center gap-3">
            <label htmlFor="tokenhub-key" className="shrink-0 font-mono text-bone">API Key</label>
            <input id="tokenhub-key" type="password" autoComplete="new-password" autoCapitalize="off" spellCheck={false}
              className="min-w-0 flex-1 border border-rule-strong bg-ink px-3 py-2.5 text-bone"
              ref={input} disabled={clearKey || !canEncrypt}
              onChange={e=>{setEditingKey(Boolean(e.target.value.trim())); setError('')}}
              placeholder={clearKey ? '保存后移除个人密钥' : view.configured ? '••••••••   留空保持不变，输入新密钥可替换' : '粘贴 TokenHub API Key'}/>
            {view.keySource === 'personal' && <button type="button" className="shrink-0 text-amber hover:underline"
              onClick={()=>{setClearKey(!clearKey); setEditingKey(false); if (input.current) input.current.value = ''}}>
              {clearKey ? '撤销移除' : '移除密钥'}
            </button>}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#aeb8c4]">
            {!canEncrypt ? '请通过 localhost 或 HTTPS 打开游戏，才能加密提交密钥。' :
              clearKey ? '保存后本账号全部存档改用共享密钥。若没有共享密钥，将自动离线。' :
              '个人密钥加密保存，供本账号所有存档使用。模型、额度和超时仅对本局生效。'}
          </p>
        </div>}
        <div role="group" aria-label="生成模式" className="grid grid-cols-3 border border-rule-strong bg-ink">
          {(Object.keys(modes) as Mode[]).map(mode=><button key={mode} type="button" disabled={!view.modes.includes(mode)}
            className="border-r border-rule py-2.5 font-semibold last:border-0 hover:text-bone aria-pressed:bg-bone aria-pressed:text-ink"
            aria-pressed={draft.mode === mode} onClick={()=>change({ mode })}>{modes[mode]}</button>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <ModelPanel kind="text" view={view} draft={draft} change={change}/>
          <ModelPanel kind="image" view={view} draft={draft} change={change}/>
        </div>
        <label className="flex items-center gap-2 text-bone">
          <input type="checkbox" className="size-4 accent-signal" disabled={draft.mode !== 'FULL'}
            checked={draft.periodicImage} onChange={e=>change({periodicImage:e.target.checked})}/>
          每 15 回合的纪元记录也生成插图
        </label>
        <div className="space-y-1.5 border-l-2 border-amber bg-ink px-3 py-2.5 leading-relaxed">
          <p className="text-[#edbd78]">{preview ? '演示仅在本机保存设置，不会请求模型。' :
            draft.mode === 'MOCK' ? '本局使用本地纪要与星景，已发出的请求仍可能计费。' :
            clearKey ? '如需停止本局后续请求，请选择「本地离线」。' :
            !view.configured && !editingKey ? '未配置可用密钥时自动离线。填写密钥并保存后，后续调用可能产生费用。' :
            '新篇章将按设置自动调用 API，可能产生费用。今日全服剩余文本 ' + view.dailyTextsLeft + ' 次、插图 ' + view.dailyImagesLeft + ' 次。'}</p>
          <p>达到限额或超时后，本篇自动使用本地内容。插图失败会保留正文。失败和超时计入次数，修改设置不会清零。</p>
        </div>
        {error && <p role="alert" className="text-[#ff9786]">{error}</p>}
      </fieldset>
      <footer className="flex items-center gap-3 border-t border-rule bg-ink px-5 py-3">
        <button type="button" disabled={saving} className="hover:text-bone" onClick={()=>change(view.defaults)}>恢复默认</button>
        <button type="button" disabled={saving} className="ml-auto border border-rule-strong px-4 py-2" onClick={close}>取消</button>
        <button disabled={saving} className="bg-signal px-5 py-2 font-bold text-ink hover:bg-[#ef8657]">{saving ? '保存中…' : editingKey || clearKey ? '保存密钥和设置' : '保存本局设置'}</button>
      </footer>
    </form> : <p role="status" className="p-6">{error || '正在读取本局设置…'}</p>}
  </dialog>
}

export function GameSettings(props: Props) {
  const [open, setOpen] = useState(false)
  return <>
    <button className="hud-button" aria-label="设置" title="设置" aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      <Icon name="settings"/>
    </button>
    {open && <SettingsDialog {...props} close={()=>setOpen(false)}/>}
  </>
}
