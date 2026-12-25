import { useState } from 'react'

export default function Settings({ settings, set, voices, onTestVoice, onTestBrain, onClose }) {
    const [note, setNote] = useState(null)
    const [busy, setBusy] = useState(false)
    const up = (k, v) => set(prev => ({ ...prev, [k]: v }))

    async function test() {
        setBusy(true)
        setNote(null)
        try {
            const r = await onTestBrain()
            setNote({ ok: true, text: 'Conexión correcta. Respuesta: ' + r })
        } catch (e) {
            setNote({ ok: false, text: e.message || 'No se pudo conectar' })
        }
        setBusy(false)
    }

    return (
        <div className="settings" id="settings" role="region" aria-label="Ajustes"
            onKeyDown={e => { if (e.key === 'Escape') onClose() }}>
            <h2>AJUSTES</h2>
            <div className="field"><label htmlFor="set-user">TU NOMBRE</label>
                <input id="set-user" type="text" autoComplete="off" value={settings.user} onChange={e => up('user', e.target.value)} /></div>
            <div className="field"><label htmlFor="set-agent">NOMBRE DEL ASISTENTE</label>
                <input id="set-agent" type="text" autoComplete="off" value={settings.agent} onChange={e => up('agent', e.target.value)} /></div>
            <div className="field"><label htmlFor="set-voice">VOZ</label>
                <select id="set-voice" value={settings.voice} onChange={e => up('voice', e.target.value)}>
                    <option value="">Automática</option>
                    {voices.map(v => <option key={v.name + v.lang} value={v.name}>{v.name} ({v.lang})</option>)}
                </select></div>
            <div className="field"><label htmlFor="set-rate">VELOCIDAD</label>
                <input id="set-rate" type="range" min="0.7" max="1.3" step="0.05" value={settings.rate} onChange={e => up('rate', parseFloat(e.target.value))} /></div>
            <div className="field"><label htmlFor="set-pitch">TONO (MÁS GRAVE ← → MÁS AGUDO)</label>
                <input id="set-pitch" type="range" min="0.5" max="1.4" step="0.05" value={settings.pitch} onChange={e => up('pitch', parseFloat(e.target.value))} /></div>
            <div className="field chk"><input id="set-mute" type="checkbox" checked={settings.mute} onChange={e => up('mute', e.target.checked)} />
                <label htmlFor="set-mute">SILENCIAR LAS RESPUESTAS</label></div>
            <button className="mini" type="button" onClick={onTestVoice}>PROBAR LA VOZ</button>

            <hr />
            <h3>CEREBRO</h3>
            <div className="field"><label htmlFor="set-provider">MOTOR</label>
                <select id="set-provider" value={settings.provider} onChange={e => up('provider', e.target.value)}>
                    <option value="claude">Claude (necesita clave de API)</option>
                    <option value="ollama">Ollama (modelo local, sin internet)</option>
                </select></div>

            {settings.provider === 'claude' ? (
                <>
                    <div className="field"><label htmlFor="set-key">CLAVE DE API DE ANTHROPIC</label>
                        <input id="set-key" type="password" autoComplete="off" spellCheck="false" placeholder="sk-ant-..." value={settings.apiKey} onChange={e => up('apiKey', e.target.value.trim())} /></div>
                    <div className="field"><label htmlFor="set-model">MODELO</label>
                        <input id="set-model" type="text" autoComplete="off" spellCheck="false" value={settings.model} onChange={e => up('model', e.target.value.trim())} /></div>
                    <div className="field chk"><input id="set-search" type="checkbox" checked={settings.search} onChange={e => up('search', e.target.checked)} />
                        <label htmlFor="set-search">PERMITIR BÚSQUEDA WEB</label></div>
                    <p className="note">La clave se guarda solo en este navegador y viaja únicamente a Anthropic. Cualquiera con acceso a este navegador podría verla, así que usa una clave con límite de gasto y no la pongas en un ordenador compartido.</p>
                </>
            ) : (
                <>
                    <div className="field"><label htmlFor="set-ourl">DIRECCIÓN DE OLLAMA</label>
                        <input id="set-ourl" type="text" autoComplete="off" spellCheck="false" value={settings.ollamaUrl} onChange={e => up('ollamaUrl', e.target.value.trim())} /></div>
                    <div className="field"><label htmlFor="set-omodel">MODELO</label>
                        <input id="set-omodel" type="text" autoComplete="off" spellCheck="false" value={settings.ollamaModel} onChange={e => up('ollamaModel', e.target.value.trim())} /></div>
                    <p className="note">Con Ollama no hay búsqueda web ni gestión de tareas por voz inteligente, pero nada sale de tu ordenador.</p>
                </>
            )}
            <button className="mini" type="button" onClick={test} disabled={busy}>{busy ? 'PROBANDO…' : 'PROBAR CONEXIÓN'}</button>
            {note && <p className={'note ' + (note.ok ? 'ok' : 'err')} role="status">{note.text}</p>}

            <hr />
            <p className="note">Nombres, tareas, notas y ajustes se guardan solo en este navegador.</p>
            <button className="mini" type="button" onClick={onClose}>CERRAR</button>
        </div>
    )
}
