# Pruebas de estrés: la noche del Mundial

Objetivo: que aguante a los 14 votando a la vez, al admin manejando la noche y a la gente
mirando el bracket, sin que nadie tenga que estar en la compu.

Hay cuatro niveles de prueba. Los dos primeros corren solos en GitHub (CI) en cada push.

> El "bracket en vivo" (pantallas que se actualizaban solas cada 2,5 s) se sacó el 2/12/2026:
> no hacía falta y era lo que más carga le metía al servidor. El bracket se ve al día al entrar o recargar.

## 1. Concurrencia en la base (CI, en cada push)

`src/server/concurrency.pg.test.ts`, contra un **Postgres de verdad** (PGlite hace una cosa
por vez y no sirve para esto):

| Caso | Qué se comprueba |
| --- | --- |
| Los 14 votan en el mismo instante | Se guardan los 14 votos y el cruce se cierra una sola vez (9-5) |
| Empate 7-7 votando juntos | Queda en espera para el admin, sin ganador |
| 13 personas votando, cambiando y quitando a la vez (×3) | Nunca hay dos votos de la misma persona; al votar los 14 se cierra con 14 |
| El admin sentencia mientras llegan 13 votos | El conteo queda con los votos reales; los tardíos reciben "ya cerró"; una sola sentencia |
| Doble clic del admin en "Sentenciar" | Se aplica uno solo |
| 42 votos en 3 cruces + 60 pantallas leyendo a la vez | Ningún error; todo cerrado con 14 votos |
| Cerrar la ronda mientras votan | Los tardíos reciben "ya cerró"; conteos = votos guardados |

En local: `TEST_DATABASE_URL=postgres://postgres:pg@localhost:55432/mundial npm run test:pg`
(con Docker: `docker run -d --name mundial-pg -e POSTGRES_PASSWORD=pg -e POSTGRES_DB=mundial -p 55432:5432 postgres:17-alpine`).
Borra la base que se le pase: se niega a correr contra Neon.

## 2. La noche completa con 14 navegadores (local, datos de ejemplo)

`scripts/stress.ts`: un Chrome de verdad por persona, en tamaño celular, contra la app
compilada para producción (`next build` + `next start`) y un Postgres local.

- 14 votantes (13 amigos + el admin): entran, votan todos sus cruces, a veces cambian o quitan el voto.
- El admin, en otra pestaña: sentencia un cruce por ronda, decide empates, publica y lanza la siguiente.
- 14 pantallas sin usuario (10 en el bracket y 4 en el inicio) que recargan cada 15 a 30 s.
- Edición con "resultados en tiempo real" y "votos públicos" (el caso más pesado).
- Pasa si se llega al campeón, no hay ningún error (5xx, errores de la página o mensajes de error
  inesperados) y **todas** las pantallas del bracket muestran al campeón al recargar.

```bash
# Base descartable (una vez)
docker exec mundial-pg psql -U postgres -c "create database mundial_stress"
export DATABASE_URL=postgres://postgres:pg@localhost:55432/mundial_stress
export STRESS_ADMIN_PASSWORD=una-clave-de-prueba SESSION_SECRET=un-secreto-de-prueba-largo
rm -rf .next/cache/fetch-cache      # que no quede caché de una corrida anterior
npm run stress:setup                # borra la base y carga los datos de ejemplo
npm run build && npx next start -p 3200 &
STRESS_TOURNAMENT_ID=3 npm run stress
```

Resultado del 1/12/2026 (todavía con el bracket en vivo): octavos → final en 201 s, 152 votos,
**0 errores**, voto p50 1,4 s · p95 2,2 s. Encontró un bug (la tele no mostraba al campeón), ya arreglado.

## 3. La noche completa con los datos reales (copia de la base en Neon)

La misma simulación, pero sobre una **rama de Neon** (copia exacta de producción, aislada):
la edición real con sus 69 stickers, la ronda previa y el bracket de 128.

1. En Neon: *Branches → Create branch* desde `main`, con datos. Copiar la *connection string*
   de **esa rama** a `.env.estres` como `ESTRES_DATABASE_URL=...` (git lo ignora).
2. En la copia, y sólo ahí: contraseña de prueba para todos (verificando antes `neon.branch_id`).
3. `next start` contra la rama y `scripts/stress.ts` con `STRESS_USERS`, `STRESS_USER_PASSWORD`,
   `STRESS_ADMIN_USER`, `STRESS_TOURNAMENT_ID` y `STRESS_SLUG`.
4. Al terminar, borrar la rama.

### Resultado (2/12/2026, sin bracket en vivo)

| Medida | Valor |
| --- | --- |
| Rondas jugadas | Previa (5 cruces) → 32avos → … → Final: 7 rondas, 68 cruces, campeón a los 24 min |
| Votos / cambios de voto | 636 / 200 (más 192 que llegaron con el cruce ya cerrado: "ya cerró") |
| Errores del servidor (5xx), errores de la página, mensajes de error | **0 / 0 / 0** |
| Datos en la base al final | 0 votos duplicados, 0 cruces con más de 14 votos, **0 conteos que no coincidan** |
| Pantallas del bracket con el campeón al recargar | **10/10** |
| Voto (servidor + pantalla) | p50 3,2 s · p95 5,8 s |
| Páginas | p50 3,6 s · p95 14 s (sin carga: 10 a 70 ms) |
| Toques que no recibieron respuesta en 30 s | 71 (el voto se guardó igual) |

**Cómo leer los tiempos.** Son muy pesimistas a propósito: los 29 navegadores y el servidor corren
en una sola PC, con un solo proceso de Next y 5 conexiones a la base, y cada consulta viaja de la PC
a Neon (São Paulo): ~43 ms. En producción, Vercel corre en São Paulo (`gru1`, al lado de Neon: 1 a 2 ms
por consulta) y levanta más instancias a medida que llega gente; los celulares son de cada uno.
La prueba demuestra que **la lógica aguanta la noche entera sin errores ni datos rotos**;
la velocidad real la mide la prueba 4.

## 4. Sólo lectura contra el sitio publicado (Vercel + Neon)

`scripts/stress-read.ts`: 30 personas navegando el inicio, el bracket y la historia y recargando
cada 3 a 6 s, durante 2 minutos. No entra con ningún usuario ni cambia nada.

```bash
npm run stress:read -- https://mundial-stickers-one.vercel.app 2026
```

Las versiones de prueba (Preview) de Vercel piden iniciar sesión en Vercel, así que esta
prueba se corre contra el sitio de producción, que es público.

Resultado del 1/12/2026 (producción todavía sin datos): páginas p50 100 ms · p95 140 ms, **0 errores**.
Conviene repetirla con la edición real cargada.
