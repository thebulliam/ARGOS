import { useState, useEffect } from 'react'

// Todo se guarda solo en este navegador (localStorage). Nada se envía a ningún servidor propio.
export function load(key, fallback) {
    try {
        const v = localStorage.getItem('argos.' + key)
        return v == null ? fallback : JSON.parse(v)
    } catch (e) {
        return fallback
    }
}

export function save(key, value) {
    try { localStorage.setItem('argos.' + key, JSON.stringify(value)) } catch (e) { /* sin almacenamiento: la app sigue funcionando */ }
}

export function useStored(key, fallback) {
    const [value, setValue] = useState(() => load(key, fallback))
    useEffect(() => { save(key, value) }, [key, value])
    return [value, setValue]
}
