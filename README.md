# ARGOS · asistente personal por voz (The Bulliam)

Asistente holográfico para el ordenador: te saluda al abrirlo, escucha tu voz, responde hablando, gestiona tus tareas y busca información. React (CRA), solo frontend, sin base de datos y sin recursos externos (las fuentes van incluidas).

## Probarlo en tu ordenador (con micrófono)
Hace falta Node.js. En la carpeta del proyecto:

    npm install
    npm start

Se abre en http://localhost:3000. El micrófono solo funciona en localhost o https, nunca abriendo el archivo con doble clic.

## Conectar el cerebro
Abre AJUSTES y elige:
- **Claude**: pega tu clave de API de Anthropic (console.anthropic.com). Crea una clave con límite de gasto. Se guarda solo en este navegador y viaja directa a Anthropic.
- **Ollama**: modelo local en tu PC (ollama.com), sin internet y sin clave. No tiene búsqueda web ni herramientas de tareas.
Pulsa PROBAR CONEXIÓN para comprobarlo.

Sin cerebro, ARGOS ya responde a: la hora, la fecha, «añade una tarea: …», «qué tengo pendiente», «silencio».

## Uso
- Pulsa DESPERTAR o cualquier tecla: el navegador lo exige para activar el sonido. Entonces te saluda.
- Micrófono: pulsa, habla, y envía solo al terminar de oírte.
- MODO LLAMADA: escucha continua; solo actúa si dices el nombre («ARGOS, qué tengo pendiente»). Funciona con la pestaña abierta, en Chrome o Edge.
- Voz: en AJUSTES eliges la voz, velocidad y tono. Se usan las voces del sistema.

## Publicarlo en Netlify
    npm run build
Arrastra la carpeta `build` a Netlify (o conecta el repositorio). `netlify.toml` ya incluye las cabeceras de seguridad y permite conectar con api.anthropic.com. Para el modo Ollama desde Netlify, el navegador debe poder llegar a http://localhost:11434 (Ollama necesita OLLAMA_ORIGINS con tu dominio).

## Que se abra al encender el PC
Instálalo como app (Chrome/Edge: icono de instalar en la barra de direcciones) y añade esa app a Inicio de Windows. El sonido seguirá pidiendo una tecla o clic al abrir.

## Pendiente de verificar
- No está probado contra la API real de Anthropic (solo con una simulación).
- La búsqueda web usa el tipo `web_search_20250305` (src/lib/brain.js). Si la API lo rechaza, desactiva «Permitir búsqueda web» o corrige esa línea con el tipo vigente de la documentación.
- Las voces dependen del sistema operativo; no se puede replicar la voz de ningún actor.
