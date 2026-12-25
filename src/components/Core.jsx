import { useEffect, useRef } from 'react'

// Colores del núcleo según el estado del asistente
const COLORS = {
    idle: [90, 240, 255],
    listening: [255, 61, 240],
    thinking: [255, 179, 64],
    speaking: [191, 251, 255]
}

const N = 360
const POINTS = (() => {
    const pts = []
    for (let i = 0; i < N; i++) {
        const y = 1 - (i / (N - 1)) * 2
        const rr = Math.sqrt(1 - y * y)
        const th = i * 2.399963
        pts.push([Math.cos(th) * rr, y, Math.sin(th) * rr])
    }
    return pts
})()

function noise(i, t) {
    return 0.5 + 0.5 * Math.sin(i * 12.9898 + t * 0.006 * (1 + (i % 5) * 0.3)) * Math.cos(i * 4.1 + t * 0.004)
}

export default function Core({ state }) {
    const ref = useRef(null)
    const stateRef = useRef(state)
    const redraw = useRef(null)
    stateRef.current = state

    useEffect(() => {
        const cv = ref.current
        const g = cv.getContext('2d')
        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        let W = 0, H = 0, dpr = 1, amp = 0.12, raf = 0
        let col = COLORS[stateRef.current].slice()

        const rgba = a => 'rgba(' + Math.round(col[0]) + ',' + Math.round(col[1]) + ',' + Math.round(col[2]) + ',' + a + ')'

        function size() {
            const r = cv.getBoundingClientRect()
            dpr = Math.min(window.devicePixelRatio || 1, 2)
            W = r.width
            H = r.height
            cv.width = Math.max(1, Math.round(W * dpr))
            cv.height = Math.max(1, Math.round(H * dpr))
            if (reduce) draw(4200)
        }

        function draw(t) {
            const st = stateRef.current
            const tc = COLORS[st]
            const k = reduce ? 1 : 0.12
            col = col.map((c, i) => c + (tc[i] - c) * k)
            const target = st === 'speaking' ? 0.55 + 0.4 * noise(1, t)
                : st === 'listening' ? 0.4 + 0.25 * noise(2, t)
                : st === 'thinking' ? 0.5 + 0.2 * Math.sin(t * 0.008)
                : 0.12 + 0.05 * Math.sin(t * 0.002)
            amp += (target - amp) * 0.08
            g.setTransform(dpr, 0, 0, dpr, 0, 0)
            g.clearRect(0, 0, W, H)
            const cx = W / 2, cy = H * 0.45
            const R = Math.max(40, Math.min(W * 0.5, H * 0.52) * 0.5)
            const spin = st === 'thinking' ? 3.2 : 1

            // haz de luz y base
            const by = cy + R * 1.75
            const grd = g.createLinearGradient(0, by, 0, cy - R)
            grd.addColorStop(0, rgba(0.22)); grd.addColorStop(1, rgba(0))
            g.fillStyle = grd
            g.beginPath(); g.moveTo(cx - R * 0.95, by); g.lineTo(cx + R * 0.95, by); g.lineTo(cx + R * 0.35, cy); g.lineTo(cx - R * 0.35, cy); g.closePath(); g.fill()
            for (let q = 0; q < 4; q++) {
                g.strokeStyle = rgba(0.55 - q * 0.12); g.lineWidth = 1.2
                g.beginPath(); g.ellipse(cx, by, R * (0.9 + q * 0.28), R * (0.16 + q * 0.05), 0, 0, 6.2832); g.stroke()
            }
            // resplandor
            const gl = g.createRadialGradient(cx, cy, 0, cx, cy, R * 1.5)
            gl.addColorStop(0, rgba(0.28 + amp * 0.25)); gl.addColorStop(1, rgba(0))
            g.fillStyle = gl; g.fillRect(cx - R * 1.6, cy - R * 1.6, R * 3.2, R * 3.2)
            // anillos
            const rings = [[1.38, 0.0004, 0.7, [14, 10]], [1.66, -0.0003, 0.6, [60, 18]], [1.98, 0.0002, 0.5, [4, 12]]]
            rings.forEach(r => {
                g.setLineDash(r[3]); g.lineWidth = 1.6; g.strokeStyle = rgba(r[2]); g.beginPath()
                const a0 = t * r[1] * spin
                g.arc(cx, cy, R * r[0], a0, a0 + 4.6); g.stroke()
            })
            g.setLineDash([])
            // marcas
            for (let q = 0; q < 120; q++) {
                const a = q / 120 * 6.2832 + t * 0.00006
                const long = q % 10 === 0
                const r1 = R * 2.2
                const r2 = r1 + (long ? 12 : 5)
                g.strokeStyle = rgba(long ? 0.7 : 0.28); g.lineWidth = long ? 1.6 : 1
                g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); g.stroke()
            }
            // barras de voz
            for (let b = 0; b < 72; b++) {
                const ab = b / 72 * 6.2832 - 1.5708
                const len = 4 + (R * 0.34) * amp * noise(b, t)
                const r0 = R * 1.16
                g.strokeStyle = rgba(0.35 + 0.6 * amp); g.lineWidth = 2.4
                g.beginPath(); g.moveTo(cx + Math.cos(ab) * r0, cy + Math.sin(ab) * r0); g.lineTo(cx + Math.cos(ab) * (r0 + len), cy + Math.sin(ab) * (r0 + len)); g.stroke()
            }
            // esfera de puntos
            const rot = t * 0.00035 * spin * (1 + amp)
            const cr = Math.cos(rot), sr = Math.sin(rot)
            const tilt = 0.38, ct = Math.cos(tilt), sn = Math.sin(tilt)
            const pulse = 1 + amp * 0.07
            const draws = POINTS.map(P => {
                const x = P[0] * cr + P[2] * sr
                const z = -P[0] * sr + P[2] * cr
                return [x, P[1] * ct - z * sn, P[1] * sn + z * ct]
            })
            draws.sort((m, n) => m[2] - n[2])
            draws.forEach(D => {
                const f = (D[2] + 1) / 2
                g.fillStyle = rgba(0.18 + 0.82 * f)
                g.beginPath(); g.arc(cx + D[0] * R * pulse, cy + D[1] * R * pulse, 0.8 + f * 1.7, 0, 6.2832); g.fill()
            })
            // línea de escaneo
            const sy = cy - R * 1.3 + ((t / 2600) % 1) * R * 2.6
            g.strokeStyle = rgba(0.22); g.lineWidth = 1
            g.beginPath(); g.moveTo(cx - R * 1.5, sy); g.lineTo(cx + R * 1.5, sy); g.stroke()
        }

        function loop(t) {
            if (!document.hidden) draw(t)
            raf = requestAnimationFrame(loop)
        }

        redraw.current = () => { if (reduce) draw(4200) }
        size()
        let ro = null
        if ('ResizeObserver' in window) { ro = new ResizeObserver(size); ro.observe(cv) } else window.addEventListener('resize', size)
        if (!reduce) raf = requestAnimationFrame(loop)
        return () => {
            cancelAnimationFrame(raf)
            if (ro) ro.disconnect(); else window.removeEventListener('resize', size)
        }
    }, [])

    // con "reducir movimiento" se redibuja una vez al cambiar de estado
    useEffect(() => { if (redraw.current) redraw.current() }, [state])

    return <canvas id="core" ref={ref} aria-hidden="true" />
}
