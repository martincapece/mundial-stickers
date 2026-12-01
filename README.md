# 🏆 Mundial de Stickers PDM

El torneo anual de stickers del grupo PDM: el admin arma cada edición (stickers, bracket, rondas) y los integrantes votan cada cruce desde el celular.

## Qué tiene

- **Cualquiera puede mirar** el torneo. **Para votar hay que entrar**, y la sesión dura un año (se renueva sola).
- **Login sin registro:** el admin crea a cada integrante y le manda por WhatsApp un **link de invitación** para que elija su contraseña. Si alguien se la olvida, el admin le genera otro link o le pone una contraseña nueva directamente.
- **Stickers:** catálogo permanente con carga de varios a la vez. Se conservan la **transparencia y la animación** (WebP/GIF). Las imágenes son versionadas: cambiar una no altera ediciones pasadas.
- **Ediciones** de 4 a 128 stickers, con **BYE** automáticos repartidos entre las dos mitades. El bracket se **sortea** (con semilla registrada) y se ajusta tocando dos lugares para intercambiarlos, o se arma a mano.
- **Rondas:** el admin las **lanza enteras**, y sólo cuando la anterior está publicada.
- **Votos:** uno por persona y cruce. Mientras está abierto se puede **cambiar o quitar**.
  - Si **votan todos** y no hay empate, el cruce **se cierra solo**.
  - Si el admin cierra con votos faltantes o hay **empate**, el cruce queda **en espera** y el admin elige al ganador (con el que iba ganando sugerido).
  - El admin siempre tiene la última palabra: puede **sentenciar** cualquier cruce abierto cuando quiera (se cierra con los votos que tenga y elige al ganador) y cambiar un ganador automático hasta publicar.
- **Resultados ocultos** hasta que el admin publica la ronda. Opciones por edición: **resultados en tiempo real** (el conteo se ve mientras se vota) y **votos públicos** (se ve quién votó a cada sticker, donde ya se ve el conteo).
- **3.er puesto opcional:** el admin decide si se juega. Si no, no aparece.
- **Bracket** por ronda (ideal en el celular) y **completo**, en dos mitades como el póster de Canva. El completo se abre en **pantalla completa**: pellizcar para hacer zoom, arrastrar, doble toque, y "Cerrar" siempre visible; funciona en vertical y horizontal.
- **Bracket en vivo** (opcional, apagado por defecto): el admin lo prende y las pantallas abiertas se actualizan solas cada 2,5 s, con una consulta mínima cacheada en la CDN para no cargar el servidor.
- **Imagen del bracket** para compartir por WhatsApp en cualquier momento (botón Compartir).
- **Mensajes listos** para copiar al grupo al lanzar una ronda y al publicar resultados.
- **Ediciones anteriores:** con la **foto del bracket** + podio, o **cruce por cruce** (sin votación).
- **Historia**, **Hall of Fame** con ranking histórico, **auditoría** de las acciones del admin y **cambio excepcional de resultados** (con reinicio de los cruces afectados y motivo obligatorio).

## Stack

Next.js 16 (App Router, Server Actions) · Tailwind CSS 4 · Drizzle ORM · Postgres en **Neon** · **Vercel Blob** para las imágenes · sharp · sesiones con cookie firmada (`jose`) · Vitest.

Para desarrollar no hace falta nada externo: con `DATABASE_URL="pglite:./.pglite"` usa un Postgres embebido, y sin Vercel Blob las imágenes se guardan en la carpeta `.uploads`.

## Correr en local

```bash
npm install
cp .env.example .env        # y cambiá ADMIN_PASSWORD / SESSION_SECRET
npm run db:setup            # crea las tablas y tu usuario admin
npm run dev
```

Entrá en http://localhost:3000 con `ADMIN_USERNAME` / `ADMIN_PASSWORD`.

¿Datos de prueba? `npm run db:seed -- --demo` carga 13 integrantes (contraseña `demo`), 27 stickers y tres ediciones: 2024 con foto, 2025 cargada cruce por cruce y 2026 en juego (dieciseisavos publicados y octavos abiertos para votar). Funciona sólo en la base local.

En las **versiones de prueba de Vercel** (Preview) esos mismos datos se cargan solos en el deploy, si la base de prueba está vacía y Blob está conectado a Preview. En producción no se cargan nunca.

> Para empezar de cero en local: borrá las carpetas `.pglite` y `.uploads` y corré `npm run db:setup`.

## Deploy en Vercel

1. En [vercel.com](https://vercel.com) → **Add New → Project** → importá el repo `mundial-stickers`.
2. En el proyecto → pestaña **Storage**:
   - **Create Database → Neon** (marcá Production y Preview). Agrega `DATABASE_URL` y `DATABASE_URL_UNPOOLED`.
   - **Create → Blob** (público) y conectalo al proyecto en Production y Preview. Agrega `BLOB_STORE_ID` (o `BLOB_READ_WRITE_TOKEN` en proyectos más viejos).
3. En **Settings → Environment Variables** agregá:
   - `SESSION_SECRET`: un string largo y aleatorio (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`).
   - `ADMIN_USERNAME`, `ADMIN_NAME`, `ADMIN_PASSWORD`: tu usuario admin.
4. **Deploy** (o Redeploy). El build corre `vercel-build`, que aplica las migraciones y crea el admin si todavía no existe.

Después del primer deploy podés borrar `ADMIN_PASSWORD` de Vercel y cambiar la contraseña desde tu perfil.

## Cómo se juega (admin)

1. **Personas:** cargá a los integrantes y mandales su link de invitación.
2. **Stickers:** subí los stickers con su nombre.
3. **Ediciones → Nueva edición:** inscribí los stickers, revisá el padrón, sorteá el bracket y confirmá.
4. **Lanzá la primera ronda** y copiá el mensaje para el grupo.
5. Cuando quieras, **cerrá la votación**, elegí al ganador de los cruces en espera y **publicá**. Compartí la imagen del bracket.
6. Repetí hasta la final. Al llegar a semis, decidí si se juega el 3.er puesto.

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm test` | Tests (lógica del torneo + un torneo completo contra una base en memoria) |
| `npm run typecheck` · `npm run lint` | Tipos y lint |
| `npm run db:generate` | Genera una migración después de cambiar `src/db/schema.ts` |
| `npm run db:migrate` · `npm run db:seed` · `npm run db:setup` | Migraciones, admin inicial, ambas |

## Estructura

```
src/
  domain/      lógica pura del torneo (bracket, BYE, sorteo, conteo, estados, podio, cascada) + tests
  server/      casos de uso con transacciones y auditoría, lecturas que nunca filtran resultados, imágenes
  app/         páginas, Server Actions y la ruta de la imagen del bracket
  components/  bracket (póster compartido entre la web y la imagen), tarjetas, UI
  db/          esquema Drizzle y cliente (Neon o PGlite)
docs/PLAN.md   análisis y plan del proyecto
```
