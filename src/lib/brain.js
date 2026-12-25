// El "cerebro" del asistente. Dos opciones:
//  - Claude, con tu propia clave de API (la petición va directa de tu navegador a Anthropic).
//  - Ollama, un modelo que corre en tu propio ordenador (nada sale de tu máquina).

const API = 'https://api.anthropic.com/v1/messages'

// Tipo de la herramienta de búsqueda web de Anthropic. Si cambia, se edita aquí.
export const WEB_SEARCH_TOOL = { type: 'web_search_20250305', name: 'web_search', max_uses: 3 }

// La API exige que los mensajes empiecen por "user" y se alternen. Esto limpia el historial.
export function prepareMessages(history) {
    const out = []
    history.forEach(m => {
        if (!m.content) return
        const last = out[out.length - 1]
        if (last && last.role === m.role) last.content += '\n' + m.content
        else out.push({ role: m.role, content: m.content })
    })
    while (out.length && out[0].role !== 'user') out.shift()
    return out
}

function fail(message, extra) {
    return Object.assign(new Error(message), extra || {})
}

export async function askClaude({ apiKey, model, system, history, tools, runTool, search, signal }) {
    if (!apiKey) throw fail('Falta la clave de API', { code: 'no_key' })
    let msgs = prepareMessages(history)
    const defs = tools.map(t => ({ name: t.name, description: t.description, input_schema: t.input_schema }))
    if (search) defs.push(WEB_SEARCH_TOOL)
    const sources = []

    for (let turn = 0; turn < 6; turn++) {
        let res
        try {
            res = await fetch(API, {
                method: 'POST',
                signal,
                headers: {
                    'content-type': 'application/json',
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01',
                    'anthropic-dangerous-direct-browser-access': 'true'
                },
                body: JSON.stringify({ model, max_tokens: 800, system, messages: msgs, tools: defs })
            })
        } catch (e) {
            if (e.name === 'AbortError') throw e
            throw fail('No hay conexión con Anthropic', { code: 'network' })
        }
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
            const msg = (data && data.error && data.error.message) || ('Error ' + res.status)
            throw fail(msg, { code: res.status === 401 ? 'bad_key' : res.status === 429 ? 'rate_limited' : 'api', status: res.status })
        }
        const content = data.content || []
        content.forEach(b => {
            if (b.type === 'text' && Array.isArray(b.citations)) {
                b.citations.forEach(c => { if (c && typeof c.url === 'string') sources.push({ url: c.url, title: c.title }) })
            }
        })
        const uses = content.filter(b => b.type === 'tool_use')
        if (data.stop_reason === 'tool_use' && uses.length) {
            msgs = msgs.concat([{ role: 'assistant', content }])
            const results = []
            for (const u of uses) {
                let out
                try { out = await runTool(u.name, u.input || {}) } catch (e) { out = 'Error: ' + e.message }
                results.push({ type: 'tool_result', tool_use_id: u.id, content: String(out) })
            }
            msgs = msgs.concat([{ role: 'user', content: results }])
            continue
        }
        if (data.stop_reason === 'pause_turn') {
            msgs = msgs.concat([{ role: 'assistant', content }])
            continue
        }
        const text = content.filter(b => b.type === 'text').map(b => b.text).join('').trim()
        const seen = new Set()
        const unique = sources.filter(s => !seen.has(s.url) && seen.add(s.url))
        return { text: text || 'No tengo respuesta para eso.', sources: unique }
    }
    return { text: 'Me he liado con demasiados pasos. Repite la orden con otras palabras.', sources: [] }
}

export async function askOllama({ url, model, system, history, signal }) {
    const base = (url || 'http://localhost:11434').replace(/\/$/, '')
    let res
    try {
        res = await fetch(base + '/api/chat', {
            method: 'POST',
            signal,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ model, stream: false, messages: [{ role: 'system', content: system }].concat(prepareMessages(history)) })
        })
    } catch (e) {
        if (e.name === 'AbortError') throw e
        throw fail('No encuentro Ollama en ' + base, { code: 'network' })
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw fail((data && data.error) || ('Error ' + res.status), { code: 'api' })
    return { text: ((data.message && data.message.content) || '').trim() || 'No tengo respuesta para eso.', sources: [] }
}
