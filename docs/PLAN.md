# Mundial de Stickers PDM: análisis y plan

> **Versión 0.2.** Incorpora tus respuestas a la v0.1. Las dudas que quedan abiertas están en la sección 13.
> Repo: `github.com/martincapece/mundial-stickers`. Carpeta local: `D:\Code\Proyectos_Personales\mundial-stickers`.

Referencia visual: el bracket de la tercera edición en Canva ("Mundial stickers PDM III"): 32 cupos, dos mitades que se juntan en la final, de dieciseisavos al campeón.

---

## 0. Resumen

- **Qué es:** una web mobile-first donde el admin arma cada edición anual (stickers, bracket, rondas) y los 14 integrantes del grupo votan cada cruce desde el celular. **Cualquiera puede mirar** el torneo. **Para votar hay que estar logueado**, con una sesión que dura meses.
- **Stack:** el mismo de Rankeador (Next.js 16 + Drizzle + Postgres en Neon + Vercel), sumando **Vercel Blob** para las imágenes, **sharp** para procesarlas y **Vitest** para testear la lógica del torneo.
- **La clave de la arquitectura:** toda la lógica del torneo (armar el bracket, BYE, contar votos, quién avanza) vive en un módulo de dominio puro, sin base ni UI, cubierto por tests. Cada edición es un dato más, no código nuevo.
- **Plazo:** jugable a mediados de diciembre de 2026. El MVP (etapas 0 a 4 de la sección 10) es lo mínimo para jugar PDM III. La imagen exportable entra en el MVP.

### 0.1 Decisiones tomadas en esta versión

| Tema | Decisión |
|---|---|
| Repo | Nuevo, separado de Rankeador. |
| Votantes | 14, todos votan, incluido el admin (vos sos el único admin). |
| Visibilidad | La página se puede ver sin login. **Votar exige login.** Sesión por cookie de larga duración. |
| Cambiar el voto | Mientras el cruce está abierto, cada uno puede **cambiar** su voto o **quitarlo**. |
| Cierre de un cruce | Lo cierra el admin cuando quiere. **Excepción:** si votaron los 14 y hay un ganador claro, el cruce se cierra solo. |
| Sentenciar | En cualquier momento el admin puede **cerrar un cruce suelto** ("sentenciarlo"), voten cuantos voten: se congela el conteo y elige al ganador, aunque vaya perdiendo. También puede cambiar un ganador automático hasta publicar. El resto de la ronda sigue abierta. |
| Quién gana | Automático solo si votaron todos y no hay empate. Si el cruce se cerró **incompleto** o terminó **empatado**, queda **en espera** y el admin elige al ganador. No hay votación de desempate por ahora. |
| Resultados | Se muestra **solo el conteo** (por ejemplo 9-5), nunca quién votó a quién. Por defecto, el conteo se ve **recién al publicar la ronda**, incluso si un cruce se cerró solo. Cada edición tiene la opción **"Resultados en tiempo real"**: el conteo se ve mientras se vota. También tiene la opción **"Votos públicos"**: se ve quién votó a cada sticker, en los mismos momentos en que se ve el conteo. |
| Rondas | Se lanzan **de a una ronda entera**, solo cuando el admin lo decide y solo cuando la anterior está completa. Así ningún sector del bracket avanza de más. |
| 3.er puesto | Opcional. Al llegar a semis el admin decide si se juega. Si no se juega, no aparece en el gráfico. |
| Imagen del bracket | Se puede **exportar en todo momento** (no solo al final) para ir compartiendo el progreso en WhatsApp. |
| Ediciones anteriores | 2024 y 2025 se cargan **con la foto del bracket** (un screenshot del Canva) más campeón y subcampeón. También queda la opción de cargar los cruces uno por uno. |
| Stickers | Los sube el admin con su nombre. |

---

## 1. Análisis de requisitos

Lo pedido se ordena en cinco dominios:

| Dominio | Qué cubre |
|---|---|
| **Identidad** | Personas del grupo, login, rol (admin / votante), padrón de votantes por edición |
| **Catálogo** | Stickers permanentes, versiones de imagen |
| **Torneo** | Edición, inscripción de stickers, bracket, rondas, cruces, BYE, avance, 3.er puesto opcional |
| **Votación** | Votos por cruce, cambio o retiro del voto, cierre (manual o automático), conteo, decisión del admin, publicación |
| **Memoria** | Histórico (incluido el de foto), Hall of Fame, imagen exportable, estadísticas, auditoría |

---

## 2. Ambigüedades y faltantes (resueltos o propuestos)

### 2.1 Términos y reglas

| # | Tema | Resolución |
|---|---|---|
| A1 | "Participante" se usaba para stickers y para personas | **Sticker inscripto** para los stickers y **votante** o **integrante** para las personas. |
| A2 | Unidad de apertura | **La ronda entera.** No se abren cruces sueltos, salvo el 3.er puesto, que es su propia "ronda". |
| A3 | Cerrar, decidir y publicar | Tres pasos: **cerrar** (se bloquean los votos), **decidir** (automático o por el admin) y **publicar** (se ven el resultado y el avance). Ver 6.3. |
| A4 | Votos en el cierre incompleto | Si el admin cierra con votos faltantes, el sistema **propone al que va ganando**, pero el admin confirma o elige al otro. En empate no se propone nadie. |
| A5 | Cuándo se puede lanzar una ronda | Solo cuando **todos** los cruces de la ronda anterior están publicados, y siempre por acción del admin. |
| A6 | Formato de torneo | Solo eliminación directa, con 3.er puesto opcional. El campo queda en el modelo por si algún día hay otro formato. |
| A7 | Tamaños personalizados | Cualquier N entre 4 y 128. El bracket es la potencia de 2 siguiente, y los BYE se reparten según el seeding estándar (nunca BYE contra BYE). |
| A8 | Eliminar stickers | Si participó en alguna edición, se **archiva**. Si nunca participó, se borra. |
| A9 | Reemplazar imagen | Las imágenes son **versionadas**: cada edición guarda la versión con la que compitió el sticker. |
| A10 | ¿El admin ve parciales? | Mientras el cruce está abierto, el admin ve **quiénes votaron** (para apurar a los que faltan), pero **no por quién** ni el conteo. Esto es parte del juego limpio, porque vos también votás. |

### 2.2 Faltantes que se agregan

| # | Faltante | Resolución |
|---|---|---|
| F1 | Ediciones 2024 y 2025 | Modo **histórico rápido** (foto + podio) y **histórico detallado** (cruce por cruce). Ver 6.7. |
| F2 | Padrón por edición | Por defecto, los 14 integrantes activos. Es la base del "votaron todos" para el cierre automático. |
| F3 | No adelantar el resultado | Hasta que un cruce está publicado, su ganador no aparece en el cruce siguiente ni en la imagen exportada. |
| F4 | Cambio excepcional de un resultado ya publicado | Se permite con motivo. Si el cruce siguiente todavía no se abrió, se cambia sin más. Si ya se abrió o se votó, el sistema muestra qué cruces se afectan y hay que confirmar que se reinicien. Todo queda en la auditoría. |
| F5b | Contraseña olvidada | Además del link nuevo, el admin le puede poner una contraseña directamente desde Personas. Se cierran las sesiones abiertas de esa persona y queda en la auditoría (sin la contraseña). |
| F5 | Login | Sin registro: el admin crea a cada integrante y le genera un **link de invitación** para mandar por WhatsApp. El primer ingreso define la contraseña. La sesión dura **1 año** y se renueva sola con el uso. Si alguien pierde la sesión, entra con su usuario y contraseña. Si la olvida, el admin genera otro link. |
| F6 | Concurrencia | El voto número 14 que dispara el cierre automático, y un voto que llega justo cuando el admin cierra, se resuelven en una transacción con el cruce bloqueado. Ningún voto queda contado "a medias". |
| F7 | Indexación | El sitio es público, pero se marca para que no aparezca en buscadores (`noindex`). |

### 2.3 Cosas que simplifiqué

- **Armado manual y aleatorio editable** son una sola pantalla: se sortea y se ajusta tocando dos stickers para intercambiarlos (en el celular funciona mejor que arrastrar). El método usado queda guardado.
- **El desempate por votación** sale por ahora. Un empate queda en espera y decide el admin. El modelo permite agregarlo más adelante sin migraciones complicadas.
- **Votar sin confirmación extra:** como el voto se puede cambiar o quitar, alcanza con **un toque** para votar, un toque al otro para cambiar y un botón "Quitar mi voto".
- **Sin protagonistas ni "aportado por"** en el MVP: vos subís cada sticker con su nombre. Queda como mejora para las estadísticas (sección 3.3).

---

## 3. Mejoras e ideas

### 3.1 Esenciales (entran en el MVP)

- Todo lo de la spec y la tabla 0.1.
- **Imagen exportable del bracket**, disponible siempre, con el estado publicado al momento. En el celular, el botón **Compartir** la manda directo a WhatsApp con el menú nativo del teléfono. En la computadora, se descarga.
- **"Copiar mensaje para WhatsApp"** al lanzar o publicar una ronda ("🔥 Arrancaron los Octavos, votá acá: link").
- **Panel de participación:** quiénes faltan votar en cada cruce.

### 3.2 Mejoras recomendadas (después del MVP)

| Mejora | Valor | Complejidad |
|---|---|---|
| **Vista previa del link en WhatsApp** ("Mono Gorila 🆚 Titi Chad" con las dos imágenes). Ahora que el sitio es público, no tiene costo de privacidad. | Alto | Baja |
| **Página de cada sticker** con su historia en todas las ediciones | Medio | Baja |
| **Sorteo con semilla registrada** para que el sorteo sea reproducible ("¡arreglado!" no corre) | Medio | Baja |
| **Instalable como app** (PWA) | Medio | Baja |
| **Carga masiva de stickers** (soltar 30 archivos de una) | Alto | Media |

### 3.3 Opcionales o experimentales

| Idea | Nota |
|---|---|
| **Leer la foto del bracket con IA** para armar la edición histórica cruce por cruce automáticamente | Usa la API de Claude con visión. Requiere una API key y tiene un costo chico por uso. Ahorra el tipeo de 2024 y 2025. |
| **Modo revelación:** el admin publica los cruces de la ronda uno por uno, con animación, para verlos juntos | Es un front encima de "publicar". |
| **Protagonistas** del sticker (qué integrante aparece) | Habilita estadísticas como "el integrante más stickereado". |
| **Desempate por votación o "penales"** | Si algún día no querés decidir vos. |
| **Reacciones por cruce** (😂🔥💀), solo después de publicar | Le da vida al cruce. |

### 3.4 Futuras versiones

Prode del Mundial (predecir campeón y semifinalistas), premios del año (MVP, la sorpresa), ranking histórico de stickers, postulación de stickers por los integrantes con aprobación del admin, ceremonia de campeón, temporizadores opcionales.

---

## 4. Arquitectura

### 4.1 Stack y justificación

| Capa | Elección | Por qué |
|---|---|---|
| Framework | **Next.js 16** (App Router, Server Components, Server Actions, Route Handlers) | Front y back en un proyecto, render en el servidor (rápido en el celular). Ya lo usás. |
| Lenguaje | **TypeScript** estricto | Tipos compartidos entre dominio, base y UI. |
| Estilos | **Tailwind CSS 4** | Mobile first y rápido para iterar en lo visual. |
| Base | **Postgres en Neon** (+ PGlite en local) | El torneo es un árbol con restricciones fuertes (un voto por persona y cruce). Neon tiene plan gratuito y está integrado con Vercel. |
| ORM | **Drizzle** + migraciones SQL | Esquema tipado y migraciones versionadas. Ya lo conocés. |
| Imágenes | **Vercel Blob** + **sharp** | Servidas por CDN, sin cargar la base. sharp genera miniatura e imagen completa conservando la transparencia y la animación. |
| Imagen exportable | **`ImageResponse`** de Next (`next/og`) | Genera un PNG desde JSX en el servidor. Tiene límites (solo flexbox, 500 KB de bundle) que se validan con una prueba temprana en la etapa 2. Plan B: componer la imagen con sharp. |
| Auth | Cookie firmada (`jose`) + `bcryptjs` + link de invitación | Simple y sin proveedores externos. Las sesiones son largas pero invalidables. Reutiliza lo de Rankeador. |
| Validación | **Zod** | Mismos esquemas para formularios y servidor. |
| Tests | **Vitest** | La lógica del torneo es lo que no puede fallar. |
| Deploy | **Vercel**, conectado al repo de GitHub | Las migraciones corren en el build, como en Rankeador. |

### 4.2 Capas

```
src/
  domain/            ← lógica pura, sin I/O, 100 % testeada
    bracket.ts         tamaño, BYE, posiciones de seeding, árbol de cruces, layout en dos mitades
    rounds.ts          nombres de ronda según cuántos stickers quedan
    draw.ts            sorteo con semilla
    tally.ts           conteo → ganador | empate | incompleto
    lifecycle.ts       estados del torneo, la ronda y el cruce, y transiciones válidas
    standings.ts       podio y posiciones finales
    cascade.ts         qué cruces se afectan al cambiar un resultado
  server/
    services/        ← casos de uso: transacciones, permisos, auditoría
    queries/         ← lecturas para la UI (nunca devuelven lo no publicado)
    auth/            ← sesión, requireUser / requireAdmin
    storage/         ← subida y procesamiento de imágenes
    audit.ts
  db/                ← esquema Drizzle, cliente, migraciones
  app/               ← páginas y Server Actions finas (validan, llaman al servicio, revalidan)
  components/        ← bracket, tarjetas de sticker, pantalla de cruce, etc.
```

**Reglas:**
1. `domain/` no importa nada de Next, la base ni React.
2. Las Server Actions no tienen lógica de negocio.
3. Los conteos y ganadores no publicados **no salen del servidor**. La UI no esconde nada: el dato directamente no llega.
4. Los servicios que mutan registran la auditoría en la misma transacción.

### 4.3 Imágenes

1. El navegador sube el archivo al servidor (máximo 4 MB, ver sección 14). Si es una foto estática más grande, primero la achica.
2. El servidor valida el tipo real por los primeros bytes del archivo (PNG, JPEG, WebP o GIF), el peso máximo (8 MB) y las dimensiones.
3. sharp genera `thumb` (256 px) y `full` (768 px) en WebP, más una versión PNG chica para la imagen exportable.
4. Las URLs son públicas (el sitio es público) y no se pisa nunca una imagen: reemplazar crea una versión nueva.

---

## 5. Modelo de datos

```
people                      integrantes del grupo
  id, display_name, avatar_emoji, avatar_color,
  username UNIQUE NULL, password_hash NULL, role ('admin'|'voter'),
  invite_token_hash NULL, invite_expires_at NULL,
  session_version, active, created_at

stickers                    el sticker permanente
  id, name, description NULL, current_image_id → sticker_images,
  archived_at NULL, created_at, updated_at

sticker_images              versiones inmutables
  id, sticker_id, key_full, key_thumb, key_png_small,
  width, height, mime, animated, bytes, sha256, created_at

tournaments                 una edición
  id, slug UNIQUE ('2026'), name, edition_number, year, description NULL,
  banner_key NULL,
  kind ('played'|'historical_photo'|'historical_detailed'),
  poster_key NULL,                         -- la foto del bracket (ediciones históricas)
  entrant_count, bracket_size,
  draw_method ('random'|'manual'|'random_edited') NULL, draw_seed NULL,
  third_place ('undecided'|'played'|'skipped') DEFAULT 'undecided',
  status ('draft'|'ready'|'in_progress'|'finished'|'cancelled'),
  champion_sticker_id NULL, runner_up_sticker_id NULL, third_sticker_id NULL,
  created_at, confirmed_at, started_at, finished_at

tournament_voters           padrón
  tournament_id, person_id  PK compuesta

entries                     inscripción de un sticker en una edición
  id, tournament_id, sticker_id, image_id (la versión con la que compitió),
  display_name (snapshot), slot NULL, final_position NULL
  UNIQUE (tournament_id, sticker_id), UNIQUE (tournament_id, slot)

rounds
  id, tournament_id, number, name, is_third_place bool,
  status ('pending'|'open'|'closed'|'published'),
  opened_at NULL, closed_at NULL, published_at NULL

matches
  id, tournament_id, round_id, position,
  entry_a_id NULL, entry_b_id NULL,
  next_match_id NULL, next_slot ('a'|'b') NULL,
  status ('waiting'|'ready'|'open'|'pending_decision'|'decided'|'published'),
  is_bye bool,
  votes_a NULL, votes_b NULL,              -- congelados al cerrar
  closed_by ('auto'|'admin') NULL,
  winner_entry_id NULL,
  resolution ('votes'|'admin'|'bye'|'historical') NULL,
  decided_at NULL, published_at NULL

votes
  match_id, person_id, entry_id, created_at, updated_at
  PK (match_id, person_id)                 ← un voto por persona y cruce, garantizado por la base

audit_log
  id, actor_id, action, entity_type, entity_id, tournament_id NULL,
  before jsonb NULL, after jsonb NULL, reason NULL, created_at
```

**Decisiones del modelo:**
- **Sticker vs inscripción:** `stickers` es el catálogo y `entries` es la participación en un año. Las estadísticas históricas agrupan por `sticker_id`.
- **El árbol se genera completo al confirmar el bracket.** Avanzar es escribir el ganador en el slot del cruce siguiente.
- **El 3.er puesto se crea cuando el admin lo decide**, como una ronda con `is_third_place`, alimentada por los perdedores de las semis.
- **El podio vive en `tournaments`** apuntando a stickers del catálogo. Así las ediciones de foto también tienen campeón y subcampeón en el Hall of Fame sin necesitar cruces.
- **Quitar el voto es borrar la fila.** Cambiarlo es actualizarla. Ambos solo mientras el cruce está `open`.
- **Nada histórico se borra en cascada:** las personas se desactivan y los stickers se archivan.

---

## 6. Reglas de negocio

### 6.1 Edición

| Estado | Se puede | Pasa a |
|---|---|---|
| **Borrador** | Editar datos, inscribir stickers, padrón, sortear y ajustar el bracket | **Preparado** (al confirmar un bracket completo y válido) · Cancelado |
| **Preparado** | Renombrar rondas. Volver a Borrador si no se lanzó ninguna ronda. | **En curso** (al lanzar la primera ronda) · Cancelado |
| **En curso** | Lanzar, cerrar, decidir y publicar. Cambios excepcionales con motivo. | **Finalizado** (al publicar la final y, si se juega, el 3.er puesto) · Cancelado |
| **Finalizado** | Solo lectura. El admin puede hacer cambios excepcionales con motivo. | — |

Una sola edición puede estar En curso a la vez. Crear una edición nueva no toca las anteriores.

### 6.2 Bracket

- `bracket_size` = la potencia de 2 siguiente a N. `bracket_size − N` BYE, en las posiciones del seeding estándar.
- El sorteo usa Fisher-Yates con una semilla que se guarda.
- Ajustar: tocar dos slots los intercambia, y se valida que cada sticker esté exactamente una vez.
- Al confirmar, se genera el árbol completo y los BYE se publican solos ("Pasa directo").
- Nombres automáticos y editables: 2 → Final, 4 → Semifinal, 8 → Cuartos, 16 → Octavos, 32 → Dieciseisavos, 64 → Treintaidosavos, 128 → Ronda de 128.
- El gráfico es de **dos mitades** que se juntan en la final, como el póster de Canva.

### 6.3 Ciclo de vida del cruce

```
waiting ──(llegan los dos stickers)──► ready ──(el admin lanza la ronda)──► open

open ──(votaron los 14 y no hay empate)──► decided           [cierre automático]
open ──(votaron los 14 y hay empate)─────► pending_decision  [cierre automático, el admin decide]
open ──(el admin cierra)─────────────────► pending_decision  [el admin decide, con el líder sugerido]

pending_decision ──(el admin elige ganador)──► decided
decided ──(publicar)──► published  → el ganador pasa al cruce siguiente (que queda cerrado)
```

- **Lanzar la ronda** abre todos sus cruces a la vez. Solo se puede si todos están `ready`, es decir, si la ronda anterior está entera publicada.
- **Cerrar la ronda** cierra los cruces que siguen abiertos.
- **Publicar la ronda** exige que todos sus cruces estén decididos.
- Un cruce que se cerró solo por unanimidad de participación (14 votos, sin empate) queda decidido. Que se publique al instante o junto con la ronda está en la sección 13.
- **3.er puesto:** al publicar las semis, el admin ve "¿Jugar el 3.er puesto?". Si dice que sí, se crea y se lanza como una ronda más (puede ir junto con la final o antes). Si dice que no, queda `skipped` y no aparece.
- La edición se **finaliza** al publicar la final, y el 3.er puesto si se juega. Ahí se calcula el podio.

### 6.4 Votación

- Vota quien está logueado, está en el padrón y elige uno de los dos stickers de un cruce `open`. Todo se valida en el servidor.
- Un voto por persona y cruce (garantizado por la clave primaria de la tabla).
- Mientras el cruce está abierto, se puede **cambiar** el voto o **quitarlo**.
- Votar no es obligatorio.
- Si el voto completa los 14, en la misma transacción se cierra el cruce y se calcula el resultado.
- Un voto que llega a un cruce ya cerrado se rechaza con "Esta votación ya cerró".

### 6.5 Casos borde

| Caso | Qué pasa |
|---|---|
| Empate (por ejemplo 7-7) | `pending_decision`, sin sugerencia. Decide el admin. |
| Cierre con votos faltantes | `pending_decision`, con el líder sugerido. Decide el admin. |
| Cero votos | `pending_decision`, sin sugerencia. |
| Alguien quita su voto cuando faltaba uno solo | Nada especial: el cruce sigue abierto. |
| Un integrante se da de baja con un cruce abierto | Se lo quita del padrón y sus votos en cruces abiertos se descartan, con auditoría. Los cruces cerrados no cambian. |
| Cambiar un resultado publicado | Motivo obligatorio. Si hace falta, se ofrece la cascada con vista previa (F4). |
| Archivar un sticker inscripto en una edición en curso | No se permite hasta que la edición termine. |

### 6.6 Visibilidad

| Dato | Visitante (sin login) | Votante | Admin |
|---|---|---|---|
| Bracket, cruces, imágenes | ✅ | ✅ | ✅ |
| Resultado y conteo | Solo si está publicado | Solo si está publicado | Desde que se cierra |
| Mi voto, pendientes y votados | — | Solo lo propio | Solo lo propio |
| Quiénes votaron un cruce abierto | — | — | ✅ (nombres, sin decir por quién) |
| Quién votó a quién | Sólo con "votos públicos", donde se ve el conteo | Igual | Igual |
| Imagen exportable | ✅ (estado publicado) | ✅ | ✅ |

### 6.7 Ediciones históricas

**Rápida (foto):**
1. Crear la edición con año, nombre y la **foto del bracket** (el screenshot del Canva).
2. Elegir el **campeón** y el **subcampeón** (y el 3.º, si hubo) entre los stickers del catálogo, o crearlos en el momento con nombre e imagen.
3. Queda Finalizada. En el histórico se ve la foto, y el podio va al Hall of Fame.

**Detallada (opcional, en cualquier momento):** pasar una edición de foto a detallada: inscribir los stickers, armar el bracket tal cual fue y marcar el ganador de cada cruce (con conteo opcional). Se conserva la foto como referencia.

### 6.8 Auditoría

Se registra: confirmar o volver a borrador el bracket, sortear (con la semilla), lanzar, cerrar y publicar rondas, cada decisión del admin sobre un ganador, el 3.er puesto, los cambios excepcionales y su cascada, editar una edición finalizada, desactivar personas, archivar o borrar stickers y reemplazar imágenes.

---

## 7. Flujos principales

**Preparar la edición (admin).** Crear la edición → inscribir los stickers (del catálogo o nuevos) → revisar el padrón → sortear y ajustar el bracket → confirmar.

**Jugar una ronda (admin).**
1. **Lanzar la ronda** y "Copiar mensaje para WhatsApp".
2. Mirar la participación y apurar a los que faltan. Los cruces con los 14 votos se cierran solos.
3. **Cerrar la ronda** cuando te parezca. Decidir los cruces en espera.
4. **Publicar.** Compartir la imagen del bracket actualizada.
5. Cuando quieras, lanzar la siguiente.

**Votar (integrante).** Entra al link → la portada dice "Tenés 8 cruces para votar" → toca un cruce (desde la lista o el bracket) → toca un sticker y queda votado → puede tocar el otro para cambiar o "Quitar mi voto" → pasa al siguiente pendiente.

**Primer ingreso.** Link de invitación → elige su contraseña → queda logueado por un año.

**Cargar 2024 y 2025.** Ver 6.7.

---

## 8. Frontend

### 8.1 Pantallas públicas y de votante

| Ruta | Pantalla |
|---|---|
| `/` | **Portada:** edición en curso y ronda actual, botón grande "Votar (N pendientes)" (o "Entrá para votar"), últimos resultados, accesos al bracket y a la imagen. |
| `/votar` | **Mis cruces:** pestañas Pendientes y Votados. |
| `/cruce/[id]` | **Pantalla VS:** los dos stickers grandes, nombres, estado. Tocar para votar, cambiar o quitar. Si está publicado: conteo y ganador. |
| `/[año]` | **Bracket** de la edición, con el botón Compartir imagen. |
| `/historico` | Ediciones por año, con su podio. Las de foto muestran la foto. |
| `/hall-of-fame` | Campeones por año, con imagen. |
| `/entrar` · `/invitacion/[token]` · `/perfil` | Login, primer ingreso, perfil. |

### 8.2 El bracket en el celular

32 cruces no entran legibles en 375 px. Por eso hay dos vistas:

1. **Por ronda** (por defecto en el celular): pestañas deslizables con las rondas. Cada ronda es una lista de tarjetas de cruce grandes con imágenes y estado (🟢 abierta · ✅ votaste · ⏳ en espera · 🏁 publicada · ⏭️ BYE). Tocar un cruce abierto abre la pantalla VS.
2. **Completa (póster):** el diagrama de dos mitades con pellizcar para hacer zoom y arrastrar. Es la vista por defecto en la computadora y la misma composición de la imagen exportable.

### 8.3 Panel de administración

| Ruta | Pantalla |
|---|---|
| `/admin` | **Dashboard:** ronda actual, participación por cruce, alertas (cruces en espera, ronda lista para publicar, ronda siguiente lista para lanzar). |
| `/admin/ediciones` y `/admin/ediciones/[id]` | Alta y asistente: Datos → Stickers → Padrón → Bracket → Confirmar. Después: **control de rondas** (Lanzar · Cerrar · Decidir · Publicar · 3.er puesto). |
| `/admin/ediciones/nueva-historica` | Alta rápida con foto y podio. |
| `/admin/stickers` | Grilla con búsqueda y orden, alta (de a uno o varios), edición, reemplazo de imagen, archivar. |
| `/admin/personas` | Integrantes, links de invitación, activar o desactivar, cerrar sesiones. |
| `/admin/auditoria` | Log filtrable. |

### 8.4 Identidad visual

Estética de **Mundial de fútbol con humor**, tomando la base del póster de Canva: fondo oscuro con textura, acentos dorados de trofeo, tipografía condensada deportiva para títulos, tarjetas tipo **figurita** para los stickers, insignias de estado como carteles de estadio y animaciones cortas (confeti al coronar al campeón). Botones de al menos 48 px de alto. La base visual (colores, tipografías, tarjeta de sticker) se arma en la etapa 0 para no rehacer pantallas después.

---

## 9. Contratos de API

Las mutaciones son **Server Actions** validadas con Zod. Las lecturas son **queries** en Server Components. Los **Route Handlers** quedan para la subida de imágenes y la imagen exportable. Las acciones devuelven `{ ok: true, data } | { ok: false, error: { code, message } }`.

### 9.1 Autenticación y personas

| Acción | Quién | Errores |
|---|---|---|
| `login(username, password)` | Público, con límite de intentos | `INVALID_CREDENTIALS`, `RATE_LIMITED` |
| `logout()` | Usuario | — |
| `acceptInvite(token, password)` | Público | `INVITE_INVALID`, `INVITE_EXPIRED` |
| `createPerson` · `updatePerson` · `setPersonActive` · `revokeSessions` | Admin | `USERNAME_TAKEN` |
| `generateInviteLink(personId)` | Admin | — |
| `changePassword` · `updateProfile` | Usuario | `WRONG_PASSWORD` |

### 9.2 Stickers

| Acción | Quién |
|---|---|
| `POST /api/uploads/token` → token de subida directa a Blob | Admin |
| `createSticker(name, uploadKey, description?)` · `createStickersBulk([{ name, uploadKey }])` | Admin |
| `updateSticker` · `replaceStickerImage` · `archiveSticker` · `deleteSticker` | Admin (`STICKER_IN_USE`) |

### 9.3 Ediciones y bracket

| Acción | Quién | Errores |
|---|---|---|
| `createTournament` · `updateTournament` | Admin | — |
| `createHistoricalTournament(year, name, posterKey, championId, runnerUpId, thirdId?)` | Admin | — |
| `setEntries(tournamentId, stickerIds[])` · `setVoters(tournamentId, personIds[])` | Admin, en borrador | `SIZE_OUT_OF_RANGE` |
| `drawBracket(tournamentId, seed?)` · `swapSlots(tournamentId, a, b)` · `assignSlot(tournamentId, slot, entryId \| null)` | Admin, en borrador | `INVALID_SLOT`, `DUPLICATE_ENTRY` |
| `confirmBracket(tournamentId)` · `revertToDraft(tournamentId)` | Admin | `BRACKET_INCOMPLETE`, `VOTING_STARTED` |
| `renameRound(roundId, name)` · `cancelTournament(tournamentId, reason)` | Admin | — |

### 9.4 Rondas, votos y resultados

| Acción | Quién | Errores |
|---|---|---|
| `launchRound(roundId)` | Admin | `PREVIOUS_ROUND_NOT_PUBLISHED`, `ANOTHER_ROUND_OPEN` |
| `closeRound(roundId)` | Admin | — |
| `decideMatch(matchId, winnerEntryId)` | Admin, cruce en espera | `NOT_PENDING` |
| `publishRound(roundId)` | Admin | `UNDECIDED_MATCHES` |
| `setThirdPlace(tournamentId, play: boolean)` | Admin, con las semis publicadas | `SEMIS_NOT_PUBLISHED` |
| `castVote(matchId, entryId)` (votar o cambiar) | Votante del padrón | `LOGIN_REQUIRED`, `NOT_A_VOTER`, `MATCH_CLOSED`, `INVALID_ENTRY` |
| `removeVote(matchId)` | Votante | `MATCH_CLOSED` |
| `previewResultChange(matchId, winnerEntryId)` → cruces afectados | Admin | — |
| `changeResult(matchId, winnerEntryId, reason, confirmCascade)` | Admin | `CASCADE_NOT_CONFIRMED` |
| `recordHistoricalResult(matchId, winnerEntryId, votesA?, votesB?)` | Admin, edición histórica detallada | — |

### 9.5 Lecturas

`getCurrentTournament`, `getTournamentBySlug`, `getBracket(tournamentId, viewer?)` (filtra lo no publicado), `getMyMatches(viewer)`, `getMatch(id, viewer?)`, `getParticipation(matchId)` (admin), `getAdminTally(matchId)` (admin, solo con el cruce cerrado), `getHistory`, `getHallOfFame`, `getAuditLog(filtros)`.

### 9.6 Imagen exportable

`GET /[año]/bracket.png`: PNG del bracket con el estado publicado al momento. Es pública, usa caché y se invalida al publicar.

---

## 10. Desarrollo incremental

Hoy es 30 de noviembre de 2026. Objetivo: jugar PDM III a mediados de diciembre.

| Etapa | Contenido | Resultado |
|---|---|---|
| **0. Base** | Proyecto Next en el repo nuevo, base, login con link de invitación y sesión de 1 año, roles, layout mobile, **base visual**, deploy en Vercel + Neon + Blob. | Los 14 pueden entrar. |
| **1. Stickers** | Catálogo, subida a Blob, sharp, versiones, carga de a varios. | Cargás los stickers de PDM III. |
| **2. Edición y bracket** | Dominio del bracket con tests, edición, inscripción, padrón, sorteo y ajuste, confirmación, vista por ronda y vista póster, **imagen exportable** (con la prueba de `ImageResponse` al principio). | Ves el bracket de PDM III y lo compartís por WhatsApp. |
| **3. Votación** | Lanzar y cerrar rondas, pantalla VS (votar, cambiar, quitar), pendientes y votados, cierre automático con 14 votos, participación, mensaje para WhatsApp. | Se vota una ronda. |
| **4. Resultados** | Decisión del admin, publicación, avance, 3.er puesto opcional, podio, auditoría, cambio excepcional con cascada. | **Se juega el Mundial completo (MVP).** |
| **5. Memoria** | Histórico rápido (foto) y detallado, PDM I y II, Hall of Fame. | Los tres Mundiales en la app. |
| **6. Pulido y extras** | Animaciones, PWA, vista previa en WhatsApp, página de sticker, lo que elijas de la sección 3. | — |

La etapa 5 no bloquea jugar: se puede hacer mientras PDM III está en curso.

---

## 11. Criterios de aceptación

**Etapa 0**
- Un integrante abre su link de invitación desde el celular, elige su contraseña y queda logueado. Una semana después sigue logueado sin volver a entrar.
- Un visitante sin login ve la portada, pero no puede votar ni entrar a `/admin`.
- Un votante que intenta una acción de admin recibe un error y no ve datos.

**Etapa 1**
- Subir varias imágenes de una crea un sticker por imagen, con el nombre editable.
- Un WebP con transparencia se ve sin fondo. Uno animado se ve animado.
- Un archivo que no es imagen (aunque esté renombrado a `.png`) se rechaza.
- Reemplazar la imagen de un sticker no cambia cómo se ve en ediciones pasadas.

**Etapa 2**
- Con 32 stickers: 16 cruces y cinco rondas (Dieciseisavos → Final), sin BYE.
- Con 27 stickers: bracket de 32, 5 BYE repartidos entre las dos mitades y ningún BYE contra BYE.
- La misma semilla da el mismo bracket.
- No se puede confirmar con slots vacíos o con un sticker repetido.
- La imagen exportada muestra el bracket legible y se puede compartir a WhatsApp desde el celular.

**Etapa 3**
- Un votante solo vota cruces abiertos, y solo uno de los dos stickers del cruce.
- Puede cambiar el voto y quitarlo mientras el cruce está abierto, y no después.
- Dos pedidos simultáneos de la misma persona nunca generan dos votos.
- Cuando vota el número 14 y no hay empate, el cruce se cierra solo. Con 7-7 queda en espera.
- Ni el HTML ni las respuestas del servidor contienen conteos de cruces no publicados (se verifica inspeccionando la respuesta, no la UI).
- No se puede lanzar una ronda si la anterior no está entera publicada.

**Etapa 4**
- Al cerrar con votos faltantes, el admin ve el conteo con el líder sugerido y elige al ganador.
- No se puede publicar una ronda con cruces en espera.
- Antes de publicar, el cruce siguiente no muestra al ganador a nadie más que al admin.
- Con las semis publicadas, el admin elige jugar o no el 3.er puesto. Si no se juega, no aparece en el bracket ni en la imagen.
- Al publicar la final, la edición queda Finalizada con su podio.
- Cambiar un resultado cuyo cruce siguiente ya se votó exige confirmar la cascada y queda en la auditoría con el motivo.

**Etapa 5**
- Una edición cargada con foto aparece en `/historico` con la foto y su podio, y su campeón aparece en el Hall of Fame.
- Una edición finalizada es de solo lectura para los votantes.

---

## 12. Riesgos técnicos

| Riesgo | Mitigación |
|---|---|
| **Filtración de resultados** (en el payload, la caché, la imagen exportada o el bracket) | Las queries filtran en el servidor, el avance ocurre solo al publicar, la imagen se genera solo con datos publicados y hay tests que inspeccionan la respuesta. |
| **Votos duplicados o tardíos** | Clave primaria (cruce, persona) + transacción con el cruce bloqueado + test de concurrencia. |
| **Límite de tamaño en la subida** (unos 4,5 MB por pedido en Vercel) | Tope de 4 MB y achicado en el navegador de las fotos estáticas grandes. |
| **Límites de `ImageResponse`** (solo flexbox, 500 KB de bundle, formatos de imagen) | Prueba al principio de la etapa 2, miniaturas en PNG para la imagen, y plan B con sharp. |
| **Bracket ilegible en el celular** | Vista por ronda como principal, póster con zoom, pruebas con 32 y 64 stickers. |
| **Empates frecuentes** (14 votantes es número par) | Decisión del admin en un toque desde el dashboard. |
| **Sesión robada** | Solo permite votar como esa persona. El admin puede cerrar sus sesiones (`revokeSessions`). |
| **Cambios de Next.js 16** respecto a versiones anteriores | Leer las guías de `node_modules/next/dist/docs` antes de cada etapa. |
| **Plazo** (mediados de diciembre) | MVP acotado (etapas 0 a 4). El histórico se carga con el torneo en curso. |

---

## 13. Dudas resueltas en la v0.2

1. **Cruce cerrado solo por los 14 votos:** el resultado no se ve hasta que se publica la ronda. Además, cada edición tiene la opción "Resultados en tiempo real", que muestra el conteo mientras se vota.
2. **Ediciones de foto:** la imagen del sticker campeón (y del subcampeón) se sube aparte, al elegirlo o crearlo.

## 14. Cambios de implementación respecto del plan

- **Subida de imágenes:** pasan por el servidor (máximo 4 MB, por debajo del límite de Vercel) en lugar de ir directo a Blob. Los stickers pesan bastante menos que eso, y el navegador achica antes de subir las fotos estáticas grandes. Es más simple y funciona igual en local (las imágenes se guardan en disco si no hay `BLOB_READ_WRITE_TOKEN`).
- **Estado de la ronda:** se calcula a partir de sus cruces en vez de guardarse aparte. Así nunca queda desincronizado, incluso después de una cascada.
- **Ediciones anteriores cruce por cruce:** en lugar de "pasar una edición de foto a detallada", es un tipo de edición propio (`historical_detailed`). Se arma como una edición normal (sin padrón), el admin marca el ganador de cada cruce (conteo opcional) y se publica en el acto. No aparece en la portada ni en la historia hasta que se termina de cargar.
- **Dependencias:** se subieron Next.js (16.4.6), sharp (0.35.6) y @vercel/blob (2.9.0) a versiones sin avisos de seguridad conocidos, y se fuerza zod 4.6.7 en las dependencias internas. `npm audit --omit=dev` queda en 0.

## 15. Estado (30 de noviembre de 2026)

Etapas 0 a 5 implementadas: base y login, stickers, ediciones y bracket, imagen exportable, votación, resultados (decisión del admin, publicación, 3.er puesto, cascada), histórico (foto y cruce por cruce) y Hall of Fame. Quedan para la etapa 6 las ideas de la sección 3.2 en adelante (vista previa del link en WhatsApp, página de cada sticker, modo revelación, PWA con íconos PNG, etc.).

## 16. Torneo anticipado, visor del bracket y bracket en vivo

### Especificación

1. **Torneo cargado de antemano.** El admin arma y confirma toda la edición antes de que entren los integrantes. Con el bracket confirmado ("Por arrancar"), cualquiera ve el bracket y los cruces, pero nadie puede votar hasta que el admin lance la primera ronda.
2. **Visor del bracket para el celular.** El bracket completo se abre en pantalla completa: pellizcar con dos dedos para acercar o alejar, arrastrar para moverse, doble toque para acercar, botones +, − y "ver todo". Funciona en vertical y en horizontal. El botón "Cerrar" está siempre visible arriba a la derecha; también cierran el botón atrás del celular y Esc.
3. **El bracket se actualiza al publicar.** Cada publicación invalida la caché de lecturas: la próxima vez que alguien abre o recarga, ve la ronda nueva.
4. ~~**Bracket en vivo (opcional).**~~ **Se sacó el 2/12/2026** (no hacía falta y era lo que más carga generaba; ver docs/ESTRES.md). El admin lo prende y apaga por edición (apagado por defecto). Prendido, las pantallas abiertas del bracket y del inicio se actualizan solas con un margen de 2,5 s.

### Cuidado con la carga (punto 4)

- Cada pantalla pregunta a `/api/live/<edición>` si algo cambió. La respuesta es mínima (prendido/apagado y una huella) y pública, así que la CDN la guarda 2 s: con todos mirando, el servidor responde una vez cada 2 s.
- Esa ruta no lee la sesión ni pasa por la renovación de la cookie, para que la CDN la pueda cachear.
- Las pantallas solo recargan si la huella cambió. Sin cambios, no hay trabajo extra.
- Con el modo apagado, se pregunta cada 30 s (solo para enterarse si el admin lo prendió). Con la pantalla bloqueada o en otra pestaña, no se pregunta. Si falla, cada reintento espera el doble, hasta un minuto.
- La huella sale de la vista pública: no cambia si alguien cambia su voto mientras los resultados están ocultos, así no deja adivinar votos.

### Criterios de aceptación

| # | Criterio | Cómo se verifica |
|---|---|---|
| 1.1 | Con el bracket confirmado, la edición aparece en el inicio y en `/mundial/<año>` con todos los cruces de la primera ronda y sus dos stickers. | Test `torneo cargado de antemano…` y revisión en el navegador |
| 1.2 | Antes de lanzar la ronda, cualquier voto se rechaza ("Esta votación ya cerró") y "Votar" no muestra pendientes. | Test (rechazo en el servidor) |
| 1.3 | Al lanzar la ronda, se puede votar. | Test |
| 2.1 | "Bracket completo" muestra una vista previa entera, que se puede tocar, y un botón "Ver en pantalla completa". | Navegador |
| 2.2 | En pantalla completa: pellizcar acerca y aleja dejando quieto el punto entre los dedos; arrastrar mueve; nunca se pierde el bracket fuera de la pantalla. | Tests de `src/lib/zoom.test.ts` y navegador |
| 2.3 | Al girar el celular, el visor se reacomoda y el bracket entra entero en horizontal. | Test (ajuste en vertical y horizontal) y navegador apaisado |
| 2.4 | "Cerrar" siempre visible y grande; atrás del celular y Esc también cierran; tocar un cruce (sin arrastrar) abre ese cruce. | Navegador |
| 2.5 | Un arrastre o pellizco no abre un cruce por error. | Navegador |
| 3.1 | Después de publicar una ronda, al recargar, el bracket muestra ganadores y la ronda siguiente. | Test de la huella y navegador |
| 4.1 | El modo en vivo viene apagado; el admin lo prende y apaga desde la edición, y queda en la auditoría. | Test |
| 4.2 | Prendido, una pantalla abierta muestra "En vivo" y se actualiza en 2,5 a 5 s después de un voto o publicación, sin recargar. | Navegador (dos pestañas) |
| 4.3 | La huella no cambia sin cambios, cambia con votos y publicaciones, y no cambia si alguien solo cambia su voto con resultados ocultos. | Test |
| 4.4 | `/api/live/<edición>` responde con `Cache-Control: public, … s-maxage=2` y sin cookies. | Navegador (encabezados) |
| 4.5 | Los intervalos son 2,5 s en vivo, 30 s apagado y crecen hasta 1 minuto si hay errores. | Test |

### Resultado de la verificación (1 de diciembre de 2026)

- Tests automáticos: 56 en verde (1.1, 1.2, 1.3, 2.2, 2.3, 3.1, 4.1, 4.3, 4.5).
- Navegador, celular en vertical (375 × 812) y horizontal (812 × 375): el visor abre a pantalla completa con el bracket entero, "Cerrar" grande arriba a la derecha, el pellizco acerca de 0,19× a 0,95× y el arrastre mueve sin desvíos (2.1 a 2.4).
- `/api/live/2026`: responde `public, max-age=0, s-maxage=2, stale-while-revalidate=4`, sin cookies; prender el interruptor da `live: true` y un voto cambia la huella (4.4).
- 4.2 (la pantalla se actualiza sola) validado en la prueba de estrés con 10 pantallas en Chrome de verdad, incluida la publicación de la final (ver `docs/ESTRES.md`). Queda mirarlo una vez en un celular real.
