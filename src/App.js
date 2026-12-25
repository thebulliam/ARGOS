import { useState, useEffect, useRef, useCallback } from 'react'
import Core from './components/Core'
import Settings from './components/Settings'
import { useStored } from './lib/store'
import { speak, stopSpeaking, makeListener, listVoices, onVoicesChanged, ttsSupported, listenSupported } from './lib/voice'
import { askClaude, askOllama } from './lib/brain'

const DEFAULTS = {
    user: 'Guillermo', agent: 'ARGOS', voice: '', rate: 1, pitch: 0.85, mute: false,
    provider: 'claude', apiKey: '', model: 'claude-sonnet-5-5', search: true,
    ollamaModel: 'llama3.1', ollamaUrl: 'http://localhost:11434'
}

const LABEL = { idle: 'EN ESPERA', listening: 'ESCUCHANDO', thinking: 'PENSANDO', speaking: 'HABLANDO' }

const TOOLS = [
    { name: 'add_task', description: 'Añade una tarea a la lista del usuario.', input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
    { name: 'complete_task', description: 'Marca como hecha la primera tarea pendiente cuyo texto contenga las palabras dadas.', input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
    { name: 'list_tasks', description: 'Devuelve las tareas pendientes del usuario.', input_schema: { type: 'object', properties: {} } }
]

const SEED = ['Publicar la web nueva en Netlify', 'Elegir pasarela de pago para las apps', 'Rellenar el aviso legal con titular y NIF', 'Promocionar una app esta semana']

const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

function seedTasks() {
    const base = Date.now()
    return SEED.map((text, i) => ({ id: base + i, text, done: false, ex: true }))
}

function dateText(opts) {
    return new Date().toLocaleDateString('es-ES', opts)
}

const MODS = [
    { label: 'Resumen del día', kind: 'ENVIAR', send: 'Hazme un resumen de mi día: la fecha, mis tareas pendientes y por dónde me conviene empezar.' },
    { label: 'Pedir ideas', kind: 'ESCRIBIR', fill: 'Dame cinco ideas para ' },
    { label: 'Buscar en la web', kind: 'ESCRIBIR', fill: 'Busca información actual sobre ' },
    { label: 'Redactar un mensaje', kind: 'ESCRIBIR', fill: 'Redáctame un mensaje para ' },
    { label: 'Ayuda con código', kind: 'ESCRIBIR', fill: 'Ayúdame a resolver este problema de código: ' }
]

export default function App() {
    const [settings, setSettings] = useStored('settings', DEFAULTS)
    const [tasks, setTasks] = useStored('tasks', null)
    const [notes, setNotes] = useStored('notes', '')
    const [status, setStatusState] = useState('idle')
    const [booted, setBooted] = useState(false)
    const [msgs, setMsgs] = useState([{ id: 0, role: 'sys', text: 'Sistema en espera. Pulsa «Despertar» para activar la voz.' }])
    const [input, setInput] = useState('')
    const [newTask, setNewTask] = useState('')
    const [micOn, setMicOn] = useState(false)
    const [wakeOn, setWakeOn] = useState(false)
    const [showSet, setShowSet] = useState(false)
    const [voices, setVoices] = useState([])
    const [clock, setClock] = useState(new Date())

    const cfg = { ...DEFAULTS, ...settings }
    const list = tasks || []

    // referencias al último valor, para usarlas dentro de callbacks y bucles de herramientas
    const cfgRef = useRef(cfg); cfgRef.current = cfg
    const tasksRef = useRef(list); tasksRef.current = list
    const notesRef = useRef(notes); notesRef.current = notes
    const statusRef = useRef('idle')
    const histRef = useRef([])
    const ctrlRef = useRef(null)
    const speechId = useRef(0)
    const lastSpoke = useRef(0)
    const msgId = useRef(1)
    const logRef = useRef(null)
    const cmdRef = useRef(null)
    const recRef = useRef(null)
    const wakeRef = useRef(false)
    const armedUntil = useRef(0)
    const armTimer = useRef(0)
    const bootedRef = useRef(false)

    // primera vez: tareas de ejemplo
    useEffect(() => { if (tasks === null) setTasks(seedTasks()) }, [tasks, setTasks])

    const setStatus = useCallback(s => { statusRef.current = s; setStatusState(s) }, [])

    useEffect(() => { document.body.setAttribute('data-state', status) }, [status])
    useEffect(() => { document.title = cfg.agent.toUpperCase() + ' asistente' }, [cfg.agent])
    useEffect(() => { const i = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(i) }, [])
    useEffect(() => {
        const fill = () => setVoices(listVoices())
        fill()
        return onVoicesChanged(fill)
    }, [])
    useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight }, [msgs])

    const agentName = () => (cfgRef.current.agent || 'ARGOS').toUpperCase()

    const addMsg = useCallback((role, text, sources) => {
        const id = msgId.current++
        setMsgs(m => m.concat([{ id, role, text, sources }]).slice(-40))
        return id
    }, [])

    // ---------- tareas ----------
    const mutate = useCallback(fn => {
        const next = fn(tasksRef.current)
        tasksRef.current = next
        setTasks(next)
    }, [setTasks])

    const addTask = useCallback(text => {
        const t = String(text || '').trim()
        if (!t) return false
        mutate(l => l.concat([{ id: Date.now() + Math.random(), text: t, done: false }]))
        return true
    }, [mutate])

    const completeTask = useCallback(text => {
        const q = String(text || '').toLowerCase()
        const found = tasksRef.current.find(x => !x.done && x.text.toLowerCase().includes(q))
        if (!found) return false
        mutate(l => l.map(x => x === found ? { ...x, done: true } : x))
        return true
    }, [mutate])

    const pending = () => tasksRef.current.filter(t => !t.done).map(t => t.text)

    // ---------- voz de salida ----------
    const say = useCallback(text => {
        const c = cfgRef.current
        const id = ++speechId.current
        if (c.mute || !ttsSupported) { if (statusRef.current !== 'listening') setStatus('idle'); return }
        speak(text, { voice: c.voice, rate: c.rate, pitch: c.pitch }, {
            onStart: () => { if (id === speechId.current) setStatus('speaking') },
            onEnd: () => {
                if (id !== speechId.current) return
                lastSpoke.current = Date.now()
                if (statusRef.current === 'speaking') setStatus('idle')
            }
        })
    }, [setStatus])

    const silence = useCallback(() => {
        speechId.current++
        stopSpeaking()
        if (statusRef.current === 'speaking') setStatus('idle')
    }, [setStatus])

    const reply = useCallback(text => {
        addMsg('agent', text)
        histRef.current.push({ role: 'assistant', content: text })
        say(text)
    }, [addMsg, say])

    // ---------- cerebro ----------
    function instructions() {
        const p = pending()
        const now = new Date()
        const when = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
        const c = cfgRef.current
        const n = notesRef.current
        return 'Eres ' + agentName() + ', el asistente personal por voz de ' + c.user + ', desarrollador independiente de la marca The Bulliam (apps web privadas, estética cyberpunk, trabaja desde España). ' +
            'Hablas en español de España, de tú, con tono sobrio, eficiente y un toque de humor seco. Tus respuestas se leerán en voz alta: máximo tres frases salvo que te pidan más, sin markdown, sin viñetas, sin emojis. ' +
            'Si no sabes algo, dilo. Ahora es ' + when + '. Tareas pendientes: ' + (p.length ? p.join('; ') : 'ninguna') + '. Notas del usuario: ' + (n.trim() ? n.trim().slice(0, 800) : 'vacías') + '. ' +
            'Puedes usar las herramientas para añadir, completar y listar tareas cuando el usuario lo pida; confirma lo que hayas hecho en una frase.'
    }

    async function runTool(name, i) {
        if (name === 'add_task') return addTask(i.text) ? 'Tarea añadida' : 'Texto vacío'
        if (name === 'complete_task') return completeTask(i.text) ? 'Tarea completada' : 'No encontré esa tarea'
        if (name === 'list_tasks') return JSON.stringify(pending())
        return 'Herramienta desconocida'
    }

    function local(text) {
        const t = text.toLowerCase().trim()
        let m
        if (/^(c[aá]llate|silencio|para|basta|cancela)\b/.test(t)) {
            if (ctrlRef.current) ctrlRef.current.abort()
            silence()
            setStatus('idle')
            return true
        }
        if (/qu[eé] hora es|dime la hora/.test(t)) { reply('Son las ' + new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) + '.'); return true }
        if (/qu[eé] (d[ií]a|fecha) es|a cu[aá]ntos estamos/.test(t)) { reply('Hoy es ' + dateText({ weekday: 'long', day: 'numeric', month: 'long' }) + '.'); return true }
        if ((m = text.match(/^(?:a[ñn]ade|apunta|crea)(?: una)? tarea[:\s]+(.+)$/i))) { addTask(m[1]); reply('Hecho. He añadido la tarea: ' + m[1].trim() + '.'); return true }
        if (/qu[eé] tengo pendiente|mis tareas|lista de tareas/.test(t)) {
            const p = pending()
            reply(p.length ? 'Tienes ' + p.length + (p.length === 1 ? ' tarea pendiente: ' : ' tareas pendientes: ') + p.slice(0, 5).join('; ') + '.' : 'No tienes tareas pendientes.')
            return true
        }
        return false
    }

    function errorText(e) {
        if (e.code === 'no_key') return 'Aún no tengo cerebro conectado. Abre los ajustes y pon tu clave de API, o elige Ollama.'
        if (e.code === 'bad_key') return 'Anthropic ha rechazado la clave de API. Revísala en los ajustes.'
        if (e.code === 'rate_limited') return 'Voy demasiado rápido para mis límites. Dame un momento y repite la orden.'
        if (e.code === 'network') return 'No consigo conectar con mi cerebro. Revisa tu conexión o la configuración.'
        return 'No he podido pensar la respuesta. ' + (e.message || '')
    }

    async function ask(raw) {
        const text = String(raw || '').trim()
        if (!text) return
        silence()
        addMsg('user', text)
        setInput('')
        if (local(text)) return
        const c = cfgRef.current
        histRef.current.push({ role: 'user', content: text })
        histRef.current = histRef.current.slice(-12)
        setStatus('thinking')
        if (ctrlRef.current) ctrlRef.current.abort()
        const ctrl = new AbortController()
        ctrlRef.current = ctrl
        try {
            const out = c.provider === 'ollama'
                ? await askOllama({ url: c.ollamaUrl, model: c.ollamaModel, system: instructions(), history: histRef.current, signal: ctrl.signal })
                : await askClaude({ apiKey: c.apiKey, model: c.model, system: instructions(), history: histRef.current, tools: TOOLS, runTool, search: c.search, signal: ctrl.signal })
            if (ctrl.signal.aborted) return
            histRef.current.push({ role: 'assistant', content: out.text })
            addMsg('agent', out.text, out.sources)
            say(out.text)
        } catch (e) {
            if (e.name === 'AbortError') return
            const m = errorText(e)
            histRef.current.pop()
            addMsg('agent', m)
            setStatus('idle')
            say(m)
        }
    }
    const askRef = useRef(ask)
    askRef.current = ask

    async function testBrain() {
        const c = cfgRef.current
        const history = [{ role: 'user', content: 'Responde solo con la palabra: listo' }]
        const out = c.provider === 'ollama'
            ? await askOllama({ url: c.ollamaUrl, model: c.ollamaModel, system: 'Responde brevemente.', history })
            : await askClaude({ apiKey: c.apiKey, model: c.model, system: 'Responde brevemente.', history, tools: [], runTool: async () => '', search: false })
        return out.text
    }

    // ---------- voz de entrada ----------
    const stopMic = useCallback(() => {
        if (recRef.current) { recRef.current.abort(); recRef.current = null }
        setMicOn(false)
    }, [])

    function micClick() {
        if (wakeRef.current) { setWakeOn(false); return }
        if (micOn) { if (recRef.current) recRef.current.stop(); return }
        if (!listenSupported) { addMsg('sys', 'Este navegador no tiene reconocimiento de voz. Usa Chrome o Edge, o escribe tus órdenes.'); return }
        silence()
        let got = ''
        const rec = makeListener({
            interim: true,
            onStart: () => { setMicOn(true); setStatus('listening') },
            onPartial: t => setInput(t),
            onFinal: t => { got = (got + ' ' + t).trim(); setInput(got) },
            onError: e => {
                setMicOn(false)
                if (statusRef.current === 'listening') setStatus('idle')
                if (e === 'not-allowed' || e === 'service-not-allowed') addMsg('sys', 'El micrófono está bloqueado. Dale permiso en el navegador o escribe tus órdenes. Si abriste el archivo directamente, usa localhost o https.')
                else if (e === 'no-speech') addMsg('sys', 'No he oído nada.')
                else if (e !== 'aborted') addMsg('sys', 'Error del micrófono: ' + e)
            },
            onEnd: () => {
                recRef.current = null
                setMicOn(false)
                if (statusRef.current === 'listening') setStatus('idle')
                if (got) askRef.current(got)
            }
        })
        recRef.current = rec
        rec.start()
    }

    // modo llamada: escucha continua y solo reacciona cuando oye el nombre
    useEffect(() => {
        wakeRef.current = wakeOn
        if (!wakeOn) return undefined
        if (!listenSupported) { addMsg('sys', 'Este navegador no tiene reconocimiento de voz.'); setWakeOn(false); return undefined }
        stopMic()
        let alive = true
        let rec = null
        const disarm = () => {
            armedUntil.current = 0
            if (statusRef.current === 'listening') setStatus('idle')
        }
        const handle = text => {
            const st = statusRef.current
            if (st === 'speaking' || st === 'thinking' || Date.now() - lastSpoke.current < 1500) return
            const t = norm(text)
            const name = norm(cfgRef.current.agent || 'argos')
            const idx = t.indexOf(name)
            const armed = Date.now() < armedUntil.current
            let cmd = ''
            if (idx >= 0) cmd = text.slice(text.toLowerCase().indexOf(cfgRef.current.agent.toLowerCase()) >= 0 ? text.toLowerCase().indexOf(cfgRef.current.agent.toLowerCase()) + cfgRef.current.agent.length : idx + name.length).replace(/^[\s,.:;!¡?¿-]+/, '')
            else if (armed) cmd = text.trim()
            else return
            clearTimeout(armTimer.current)
            if (cmd) { disarm(); askRef.current(cmd) } else {
                armedUntil.current = Date.now() + 9000
                setStatus('listening')
                armTimer.current = setTimeout(disarm, 9000)
            }
        }
        const start = () => {
            if (!alive) return
            rec = makeListener({
                continuous: true,
                onFinal: handle,
                onError: e => {
                    if (e === 'not-allowed' || e === 'service-not-allowed') {
                        alive = false
                        setWakeOn(false)
                        addMsg('sys', 'El micrófono está bloqueado. Dale permiso en el navegador (hace falta localhost o https).')
                    }
                },
                onEnd: () => { if (alive) setTimeout(start, 400) }
            })
            recRef.current = rec
            rec.start()
        }
        start()
        addMsg('sys', 'Modo llamada activado. Di «' + agentName() + '» seguido de tu orden.')
        return () => {
            alive = false
            clearTimeout(armTimer.current)
            if (rec) rec.abort()
            recRef.current = null
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wakeOn])

    // ---------- arranque ----------
    function greeting() {
        const h = new Date().getHours()
        const p = h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches'
        const n = pending().length
        return p + ', ' + cfgRef.current.user + '. Todos los sistemas están en línea. Hoy es ' + dateText({ weekday: 'long', day: 'numeric', month: 'long' }) + '. ' +
            (n ? 'Tienes ' + n + (n === 1 ? ' tarea pendiente.' : ' tareas pendientes.') : 'No tienes tareas pendientes.') + ' ¿Por dónde empezamos?'
    }

    const boot = useCallback(() => {
        if (bootedRef.current) return
        bootedRef.current = true
        setBooted(true)
        const c = cfgRef.current
        const brain = c.provider === 'ollama' ? 'modelo local' : c.apiKey ? 'en línea' : 'falta la clave de API'
        const lines = ['Núcleo holográfico… en línea', 'Voz… ' + (ttsSupported ? 'en línea' : 'no disponible'), 'Cerebro… ' + brain, 'Tareas y notas… cargadas']
        setMsgs([])
        lines.forEach((l, i) => setTimeout(() => addMsg('sys', l), i * 320))
        setTimeout(() => {
            const g = greeting()
            histRef.current.push({ role: 'assistant', content: g })
            addMsg('agent', g)
            say(g)
        }, lines.length * 320 + 150)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [addMsg, say])

    // cualquier tecla (o clic en el botón) despierta al asistente
    useEffect(() => {
        if (booted) return undefined
        const onKey = e => { if (e.key !== 'Tab' && e.key !== 'Shift') boot() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [booted, boot])

    useEffect(() => {
        const onKey = e => { if (e.key === 'Escape') setShowSet(false) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [])

    function testVoice() {
        const c = cfgRef.current
        const id = ++speechId.current
        speak('Soy ' + (c.agent || 'ARGOS') + '. Así sonará mi voz.', { voice: c.voice, rate: c.rate, pitch: c.pitch }, {
            onStart: () => { if (id === speechId.current) setStatus('speaking') },
            onEnd: () => { if (id === speechId.current && statusRef.current === 'speaking') setStatus('idle') }
        })
    }

    function modClick(m) {
        if (m.send) { boot(); ask(m.send) } else { setInput(m.fill); if (cmdRef.current) cmdRef.current.focus() }
    }

    const pend = list.filter(t => !t.done).length
    const ds = clock.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
    const brainOk = cfg.provider === 'ollama' || !!cfg.apiKey
    const sys = [
        ['VOZ DE SALIDA', ttsSupported, 'EN LÍNEA'],
        ['VOZ DE ENTRADA', listenSupported, 'EN LÍNEA'],
        ['CEREBRO', brainOk, cfg.provider === 'ollama' ? 'LOCAL' : 'EN LÍNEA', 'SIN CLAVE'],
        ['BÚSQUEDA WEB', cfg.provider === 'claude' && cfg.search && brainOk, 'ACTIVA']
    ]

    return (
        <>
            <div className="floor" aria-hidden="true" />
            <div className="scan" aria-hidden="true" />
            <div className="vignette" aria-hidden="true" />

            <div className="app">
                <header className="bar">
                    <div className="brand"><span className="logo">{agentName()}</span><span className="tag">ASISTENTE PERSONAL · THE BULLIAM</span></div>
                    <div className="hud">
                        <span className="pill">{LABEL[status]}</span>
                        <span id="clock">{clock.toLocaleTimeString('es-ES', { hour12: false })}</span>
                        <span id="date">{ds.charAt(0).toUpperCase() + ds.slice(1)}</span>
                        <button className="hbtn" type="button" aria-pressed={wakeOn} onClick={() => setWakeOn(w => !w)} title="Escucha siempre y reacciona cuando dices el nombre del asistente">MODO LLAMADA</button>
                        <button className="hbtn" type="button" aria-expanded={showSet} aria-controls="settings" onClick={() => setShowSet(s => !s)}>AJUSTES</button>
                    </div>
                </header>

                <main className="grid">
                    <aside className="panel" aria-labelledby="h-today">
                        <h2 id="h-today">HOY</h2>
                        <p className="lead">{pend ? pend + (pend === 1 ? ' tarea pendiente' : ' tareas pendientes') + ' de ' + list.length : (list.length ? 'Todo hecho por hoy' : 'Sin tareas todavía')}</p>
                        {list.some(t => t.ex) && <span className="ex">TAREAS DE EJEMPLO: BÓRRALAS Y PON LAS TUYAS</span>}
                        <ul className="tasks" aria-label="Tareas">
                            {list.map(t => (
                                <li key={t.id} className={'task' + (t.done ? ' done' : '')}>
                                    <button type="button" className="tick" aria-pressed={t.done} aria-label={'Marcar como hecha: ' + t.text}
                                        onClick={() => mutate(l => l.map(x => x === t ? { ...x, done: !x.done } : x))}>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
                                    </button>
                                    <span className="t">{t.text}</span>
                                    <button type="button" className="del" aria-label={'Borrar: ' + t.text} onClick={() => mutate(l => l.filter(x => x !== t))}>×</button>
                                </li>
                            ))}
                        </ul>
                        <form className="add" onSubmit={e => { e.preventDefault(); if (addTask(newTask)) setNewTask('') }}>
                            <label className="sr" htmlFor="add-input">Nueva tarea</label>
                            <input id="add-input" type="text" autoComplete="off" placeholder="Nueva tarea" value={newTask} onChange={e => setNewTask(e.target.value)} />
                            <button className="mini" type="submit" aria-label="Añadir tarea">+</button>
                        </form>
                    </aside>

                    <section className="stage" aria-label="Conversación con el asistente">
                        <div className="core-wrap">
                            <Core state={status} />
                            <div className="core-label">{LABEL[status]}</div>
                        </div>
                        <div className="log" ref={logRef} role="log" aria-live="polite">
                            {msgs.map(m => (
                                <div key={m.id} className={'m ' + m.role}>
                                    <b>{m.role === 'user' ? 'TÚ' : m.role === 'agent' ? agentName() : 'SISTEMA'}</b>
                                    <div>
                                        {m.text}
                                        {m.sources && m.sources.filter(s => /^https:\/\//.test(s.url)).length > 0 && (
                                            <div className="src">
                                                {m.sources.filter(s => /^https:\/\//.test(s.url)).slice(0, 5).map(s => (
                                                    <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.title || s.url}</a>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                        <form className="cmd" onSubmit={e => { e.preventDefault(); boot(); ask(input) }}>
                            <label className="sr" htmlFor="cmd">Escribe una orden</label>
                            <input id="cmd" ref={cmdRef} type="text" autoComplete="off" placeholder="Escribe o pulsa el micrófono y habla" value={input} onChange={e => setInput(e.target.value)} />
                            <button className="mic" type="button" aria-pressed={micOn || wakeOn} aria-label="Hablar con el asistente" onClick={() => { boot(); micClick() }}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
                            </button>
                            <button className="send" type="submit">ENVIAR</button>
                        </form>
                        <p className="hints">Prueba: «¿Qué tengo pendiente?» · «Añade una tarea: llamar al banco» · «Busca novedades sobre pasarelas de pago»</p>
                    </section>

                    <aside className="panel" aria-label="Módulos y notas">
                        <h2>MÓDULOS</h2>
                        <div className="mods">
                            {MODS.map(m => (
                                <button key={m.label} className="mod" type="button" onClick={() => modClick(m)}><span>{m.label}</span><i>{m.kind}</i></button>
                            ))}
                        </div>
                        <h2>NOTAS</h2>
                        <label className="sr" htmlFor="notes">Notas rápidas</label>
                        <textarea id="notes" placeholder="Apunta aquí lo que quieras. El asistente puede leerlo." value={notes} onChange={e => setNotes(e.target.value)} />
                        <h2>SISTEMAS</h2>
                        <ul className="sys" aria-label="Estado de los sistemas">
                            {sys.map(r => (
                                <li key={r[0]}><span>{r[0]}</span><span className={r[1] ? 'on' : 'off'}>{r[1] ? r[2] : (r[3] || 'NO DISPONIBLE')}</span></li>
                            ))}
                        </ul>
                    </aside>
                </main>
            </div>

            {!booted && (
                <div className="boot" id="boot">
                    <div className="boot-card">
                        <h1>{agentName()}</h1>
                        <p>Asistente personal de The Bulliam. Por voz, por escrito y con tus tareas a mano.</p>
                        <button className="go" type="button" autoFocus onClick={boot}>DESPERTAR</button>
                        <small>El navegador exige un clic o una tecla para activar el sonido y el micrófono.</small>
                    </div>
                </div>
            )}

            {showSet && (
                <Settings settings={cfg} set={setSettings} voices={voices} onTestVoice={testVoice} onTestBrain={testBrain} onClose={() => setShowSet(false)} />
            )}
        </>
    )
}
