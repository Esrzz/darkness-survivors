import { useEffect, useRef, useState } from 'react'
import { dayOf } from '../../shared/daily'
import { allMissions, isBaseMission, METRICS, MISSION_GOAL_MAX, MISSION_REWARD_MAX, MISSION_TEXT_MAX, MISSIONS_MAX, missionsFor, validDate, type Metric, type MissionDef, type MissionWhen } from '../../shared/missions'
import { ROOM_MAPS } from '../../shared/room'
import { ENEMY_INFO } from '../game/engine'
import { CHARACTERS } from '../game/sprite'
import { WEAPONS } from '../game/upgrades'
import { useDialog } from '../lib/dialog'
import { askMissionStats, dropMission, saveMission, useGold } from '../lib/gold'
import { iconOf, needsFull, textOf, useMissionDefs } from '../lib/missions'
import ConfirmModal from './ConfirmModal'

const METRIC_LABELS: Record<Metric, string> = {
  matar: 'Enemigos eliminados',
  jefes: 'Jefes derrotados',
  nivel: 'Nivel alcanzado',
  tiempo: 'Minutos jugados',
  monedas: 'Monedas juntadas',
  signos: 'Signos de pregunta abiertos',
  curar: 'Vida curada',
  robar: 'Vida robada',
  evoluciones: 'Evoluciones conseguidas',
  danio: 'Daño hecho',
  partidas: 'Partidas jugadas',
  maestria: 'Maestría juntada',
}
const WHEN: Record<'dia' | 'mes', { id: MissionWhen; label: string }[]> = {
  dia: [
    { id: 'facil', label: 'Al azar: fácil' },
    { id: 'media', label: 'Al azar: media' },
    { id: 'dificil', label: 'Al azar: difícil' },
    { id: 'siempre', label: 'Todos los días' },
    { id: 'fecha', label: 'Un solo día' },
  ],
  mes: [
    { id: 'siempre', label: 'Todos los meses' },
    { id: 'fecha', label: 'Un solo mes' },
  ],
}
const showDate = (date: string) => new Date(`${date.length === 7 ? `${date}-01` : date}T12:00:00`).toLocaleDateString('es-AR', date.length === 7 ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' })
const whenText = (m: MissionDef) => (m.when === 'fecha' && m.date ? showDate(m.date) : WHEN[m.period].find((w) => w.id === m.when)?.label)

/** Lo que se está escribiendo: los números, como texto */
interface Draft extends Omit<MissionDef, 'goal' | 'reward'> {
  goal: string
  reward: string
}
const draftOf = (m: MissionDef): Draft => ({ ...m, goal: String(m.metric === 'tiempo' ? Math.round((m.goal / 60) * 100) / 100 : m.goal), reward: String(m.reward) })
const fresh = (period: 'dia' | 'mes'): Draft => ({ id: 'nueva', period, metric: 'matar', goal: period === 'mes' ? '10000' : '500', reward: period === 'mes' ? '300' : '40', best: false, when: 'siempre' })
const parse = (text: string) => (text.trim() ? Number(text.replace(',', '.')) : NaN)

/** El borrador como misión, o qué le falta */
function finish(d: Draft): MissionDef | string {
  const goal = d.metric === 'tiempo' ? Math.round(parse(d.goal) * 60) : parse(d.goal)
  const reward = parse(d.reward)
  if (!Number.isInteger(goal) || goal < 1 || goal > MISSION_GOAL_MAX) return 'El objetivo tiene que ser un número mayor que cero.'
  if (!Number.isInteger(reward) || reward < 0 || reward > MISSION_REWARD_MAX) return `El premio va de 0 a ${MISSION_REWARD_MAX.toLocaleString('es-AR')} monedas.`
  if (d.when === 'fecha' && !validDate(d.date, d.period)) return d.period === 'mes' ? 'Elegí el mes.' : 'Elegí el día.'
  return { ...d, goal, reward }
}

/** Solo el Owner: crear, cambiar, apagar y borrar las misiones del día y del mes. Le llegan en el momento a todos. */
export default function MissionsModal({ onClose }: { onClose: () => void }) {
  const dialog = useDialog()
  const { connected, missionStats: stats } = useGold()
  useEffect(() => {
    if (connected) askMissionStats()
  }, [connected])
  const saved = useMissionDefs()
  const [period, setPeriod] = useState<'dia' | 'mes'>('dia')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [problem, setProblem] = useState('')
  const [dropping, setDropping] = useState<MissionDef | null>(null)
  /** Se mandó un cambio y se espera la lista nueva */
  const [sending, setSending] = useState(false)
  const back = () => (setDraft(null), setProblem(''))

  // La lista nueva es la respuesta del servidor: recién ahí está guardado
  const seen = useRef(saved)
  useEffect(() => {
    if (seen.current === saved) return
    seen.current = saved
    if (sending) back()
    setSending(false)
  }, [saved, sending])
  useEffect(() => {
    if (!sending) return
    const timer = window.setTimeout(() => (setSending(false), setProblem('No se pudo guardar. Probá de nuevo.')), 6000)
    return () => window.clearTimeout(timer)
  }, [sending])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.code === 'Escape' && !dropping && (draft ? back() : onClose())
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, draft, dropping])

  /** Cuántos la cumplieron: los de hoy (o este mes), de los que jugaron, y el total de los últimos días */
  const countText = (m: MissionDef) => {
    const row = stats?.rows.find((r) => r.id === m.id)
    const players = stats?.players[m.period] ?? 0
    const now = row?.now ?? 0
    const total = row?.total ?? 0
    const when = m.period === 'dia' ? 'Hoy' : 'Este mes'
    return `${active.has(m.id) || now ? `${when} la cumplieron ${now} de ${players} ${players === 1 ? 'jugador' : 'jugadores'}${players ? ` (${Math.round((now / players) * 100)} %)` : ''} · ` : ''}${m.period === 'dia' ? 'Últimos 30 días' : 'Últimos 12 meses'}: ${total} ${total === 1 ? 'vez' : 'veces'}`
  }
  const send = (ok: boolean) => (ok ? (setProblem(''), setSending(true)) : setProblem('Sin conexión. Probá de nuevo en un rato.'))
  const all = allMissions(saved)
  const now = missionsFor(saved, dayOf())
  const active = new Set([...now.day, ...now.month].map((m) => m.id))
  const list = all.filter((m) => m.period === period)
  const groups = WHEN[period].map((w) => ({ ...w, list: list.filter((m) => m.when === w.id) })).filter((g) => g.list.length)
  const own = all.length - all.filter((m) => isBaseMission(m.id)).length

  const set = (change: Partial<Draft>) => (setProblem(''), setDraft((d) => d && { ...d, ...change }))
  const pick = (label: string, value: string | undefined, options: [string, string][], change: (v: string | undefined) => void, any: string) => (
    <label className="mission-field">
      <span>{label}</span>
      <select className="input" value={value ?? ''} onChange={(e) => change(e.target.value || undefined)}>
        <option value="">{any}</option>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  )
  const done = draft && finish(draft)
  const ready = done && typeof done !== 'string' ? done : null

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !draft && onClose()}>
      <section className="modal missions-modal" role="dialog" aria-modal="true" aria-labelledby="missions-title">
        <div className="st-header">
          <h2 id="missions-title">{!draft ? 'Misiones' : draft.id === 'nueva' ? 'Misión nueva' : 'Cambiar misión'}</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={draft ? back : onClose}>✕</button>
        </div>
        {!connected && <p className="st-hint">Sin conexión. Reintentando…</p>}

        {!draft ? (
          <>
            <div className="st-tabs" role="tablist">
              {([['dia', 'Del día'], ['mes', 'Del mes']] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={period === id} className={`st-tab${period === id ? ' on' : ''}`} onClick={() => setPeriod(id)}>{label}</button>
              ))}
            </div>
            <p className="st-hint">{period === 'dia' ? 'Cada día sale una fácil, una media y una difícil al azar, más las fijas. Los cambios les llegan en el momento a todos.' : 'Las del mes suman todas las partidas hasta fin de mes.'}</p>
            <button type="button" className="btn primary" disabled={!connected || own >= MISSIONS_MAX} onClick={() => (setProblem(''), setDraft(fresh(period)))}>Crear misión</button>
            {problem && <p className="st-note" role="alert">{problem}</p>}
            {!list.length && <p className="st-hint">Todavía no hay misiones del mes.</p>}
            {groups.map((g) => (
              <div key={g.id} className="missions-group">
                <h3>{g.label}</h3>
                <ul>
                  {g.list.map((m) => (
                    <li key={m.id} className={m.off ? 'off' : ''}>
                      <img src={iconOf(m)} alt="" draggable={false} />
                      <span>
                        <b>{textOf(m)}</b>
                        <small>
                          +{m.reward.toLocaleString('es-AR')} monedas{m.when === 'fecha' && ` · ${whenText(m)}`}
                          {active.has(m.id) && <em> · {period === 'dia' ? 'Sale hoy' : 'Sale este mes'}</em>}
                          {m.off && ' · Apagada'}
                          {needsFull(m) && ' · Pide la versión completa'}
                          {isBaseMission(m.id) && saved.some((s) => s.id === m.id) && ' · Cambiada'}
                        </small>
                        {stats && <small className="mission-count">{countText(m)}</small>}
                      </span>
                      <button type="button" className="btn small" disabled={!connected || sending} onClick={() => send(saveMission({ ...m, off: !m.off }))}>{m.off ? 'Prender' : 'Apagar'}</button>
                      <button type="button" className="btn small" disabled={!connected} onClick={() => (setProblem(''), setDraft(draftOf(m)))}>Cambiar</button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        ) : (
          <form
            className="mission-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              if (typeof done === 'string') setProblem(done)
              else if (done) send(saveMission(done))
            }}
          >
            <label className="mission-field">
              <span>Qué hay que hacer</span>
              <select className="input" value={draft.metric} onChange={(e) => {
                const metric = e.target.value as Metric
                set({ metric, best: metric === 'nivel' || (metric !== 'partidas' && draft.best), enemy: undefined, weapon: undefined })
              }}>
                {METRICS.map((m) => <option key={m} value={m}>{METRIC_LABELS[m]}</option>)}
              </select>
            </label>
            <label className="mission-field">
              <span>{draft.metric === 'tiempo' ? 'Cuántos minutos' : 'Cuánto'}</span>
              <input className="input" inputMode="decimal" value={draft.goal} onChange={(e) => set({ goal: e.target.value })} />
            </label>
            <label className="mission-field">
              <span>Premio en monedas</span>
              <input className="input" inputMode="numeric" value={draft.reward} onChange={(e) => set({ reward: e.target.value })} />
            </label>
            <label className="mission-field">
              <span>Cuándo sale</span>
              <select className="input" value={draft.when} onChange={(e) => set({ when: e.target.value as MissionWhen, date: undefined })}>
                {WHEN[draft.period].map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
              </select>
            </label>
            {draft.when === 'fecha' && (
              <label className="mission-field">
                <span>{draft.period === 'mes' ? 'Mes' : 'Día'}</span>
                <input className="input" type={draft.period === 'mes' ? 'month' : 'date'} placeholder={draft.period === 'mes' ? '2026-12' : undefined} min={draft.period === 'mes' ? dayOf().slice(0, 7) : dayOf()} value={draft.date ?? ''} onChange={(e) => set({ date: e.target.value })} />
              </label>
            )}
            {draft.metric !== 'nivel' && draft.metric !== 'partidas' && (
              <label className="mission-field">
                <span>Cómo se cuenta</span>
                <select className="input" value={draft.best ? 'una' : 'suma'} onChange={(e) => set({ best: e.target.value === 'una' })}>
                  <option value="suma">{draft.period === 'mes' ? 'Sumando las partidas del mes' : 'Sumando las partidas del día'}</option>
                  <option value="una">En una sola partida</option>
                </select>
              </label>
            )}
            {draft.metric === 'matar' && pick('Enemigo', draft.enemy, Object.entries(ENEMY_INFO).map(([id, e]) => [id, e.name]), (enemy) => set({ enemy }), 'Cualquiera')}
            {draft.metric === 'danio' && pick('Arma', draft.weapon, Object.entries(WEAPONS).map(([id, w]) => [id, w.name]), (weapon) => set({ weapon }), 'Cualquiera')}
            {pick('Personaje', draft.character, CHARACTERS.map((c) => [c.id, c.name]), (character) => set({ character }), 'Cualquiera')}
            {pick('Mapa', draft.map, ROOM_MAPS.map((m) => [m.id, m.name]), (map) => set({ map }), 'Cualquiera')}
            <label className="mission-field wide">
              <span>Texto</span>
              <input className="input" value={draft.text ?? ''} maxLength={MISSION_TEXT_MAX} placeholder={ready ? textOf({ ...ready, text: undefined }) : 'Se escribe solo'} onChange={(e) => set({ text: e.target.value })} />
            </label>
            {ready && (
              <p className="mission-preview">
                <img src={iconOf(ready)} alt="" draggable={false} />
                <b>{textOf({ ...ready, text: ready.text?.trim() })}</b>
                <span className="mission-prize">+{ready.reward.toLocaleString('es-AR')}<img src="/game/icons/moneda.png" alt="monedas" draggable={false} /></span>
              </p>
            )}
            {ready && needsFull(ready) && <p className="st-hint wide">En la demo no se puede hacer: les va a salir marcada como «Versión completa».</p>}
            {problem && <p className="st-note wide" role="alert">{problem}</p>}
            <div className="modal-actions wide">
              {draft.id !== 'nueva' && (!isBaseMission(draft.id) || saved.some((s) => s.id === draft.id)) && (
                <button type="button" className="btn danger" disabled={!connected || sending} onClick={() => setDropping(all.find((m) => m.id === draft.id) ?? null)}>{isBaseMission(draft.id) ? 'Volver a la original' : 'Borrar'}</button>
              )}
              <button type="button" className="btn ghost" onClick={back}>Cancelar</button>
              <button type="submit" className="btn primary" disabled={!connected || sending}>{sending ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </form>
        )}
      </section>
      {dropping && (
        <ConfirmModal
          title={isBaseMission(dropping.id) ? '¿Volver a la original?' : '¿Borrar la misión?'}
          text={isBaseMission(dropping.id) ? 'Se pierden los cambios que le hiciste.' : `«${textOf(dropping)}» deja de salir. A los que ya la cumplieron no se les saca el premio.`}
          confirm={isBaseMission(dropping.id) ? 'Volver a la original' : 'Borrar'}
          onConfirm={() => (setDropping(null), send(dropMission(dropping.id)))}
          onCancel={() => setDropping(null)}
        />
      )}
    </div>
  )
}
