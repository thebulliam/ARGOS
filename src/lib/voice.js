// Voz de salida (síntesis) y de entrada (reconocimiento) con las APIs del propio navegador.
// El reconocimiento funciona mejor en Chrome y Edge. Requiere https o localhost.

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window
const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition || null) : null
export const listenSupported = !!SR

export function listVoices() {
    if (!ttsSupported) return []
    const vs = window.speechSynthesis.getVoices().slice()
    const es = v => (/^es/i.test(v.lang) ? 1 : 0)
    return vs.sort((a, b) => es(b) - es(a) || a.name.localeCompare(b.name))
}

export function onVoicesChanged(fn) {
    if (!ttsSupported) return () => {}
    window.speechSynthesis.addEventListener('voiceschanged', fn)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', fn)
}

export function pickVoice(name) {
    const vs = ttsSupported ? window.speechSynthesis.getVoices() : []
    if (name) {
        const found = vs.find(v => v.name === name)
        if (found) return found
    }
    const es = vs.filter(v => /^es/i.test(v.lang))
    const male = es.find(v => /jorge|diego|pablo|enrique|alvaro|álvaro|raul|raúl|male|hombre/i.test(v.name))
    return male || es[0] || vs[0] || null
}

function clean(text) {
    return String(text).replace(/https?:\/\/\S+/g, '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim()
}

export function stopSpeaking() {
    if (ttsSupported) { try { window.speechSynthesis.cancel() } catch (e) { /* nada */ } }
}

// Habla por frases (Chrome corta los textos largos). onStart al empezar, onEnd al terminar la última.
export function speak(text, opts, hooks) {
    const h = hooks || {}
    const parts = clean(text).match(/[^.!?…]+[.!?…]*/g) || []
    if (!ttsSupported || !parts.length) { h.onEnd && h.onEnd(); return }
    stopSpeaking()
    const voice = pickVoice(opts.voice)
    let left = parts.length
    const done = () => { left = Math.max(0, left - 1); if (!left) h.onEnd && h.onEnd() }
    parts.forEach((p, i) => {
        const u = new window.SpeechSynthesisUtterance(p.trim())
        if (voice) { u.voice = voice; u.lang = voice.lang } else u.lang = 'es-ES'
        u.rate = opts.rate || 1
        u.pitch = opts.pitch || 0.85
        if (i === 0) u.onstart = () => h.onStart && h.onStart()
        u.onend = done
        u.onerror = done
        try { window.speechSynthesis.speak(u) } catch (e) { done() }
    })
}

// Crea un reconocedor. Devuelve null si el navegador no lo soporta.
export function makeListener(o) {
    if (!SR) return null
    const r = new SR()
    r.lang = o.lang || 'es-ES'
    r.continuous = !!o.continuous
    r.interimResults = !!o.interim
    r.onstart = () => o.onStart && o.onStart()
    r.onresult = e => {
        let interim = ''
        let final = ''
        for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i]
            if (res.isFinal) final += res[0].transcript
            else interim += res[0].transcript
        }
        if (interim && o.onPartial) o.onPartial(interim)
        if (final && o.onFinal) o.onFinal(final)
    }
    r.onerror = e => o.onError && o.onError(e.error)
    r.onend = () => o.onEnd && o.onEnd()
    return {
        start: () => { try { r.start() } catch (e) { o.onError && o.onError('start-failed') } },
        stop: () => { try { r.stop() } catch (e) { /* nada */ } },
        abort: () => { try { r.abort() } catch (e) { /* nada */ } }
    }
}
