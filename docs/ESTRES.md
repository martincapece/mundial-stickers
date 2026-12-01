# Pruebas de estrés: la noche del Mundial

Objetivo: que aguante a los 14 votando a la vez, al admin manejando la noche y a todas las
pantallas mirando el bracket en vivo, sin que nadie tenga que estar en la compu.

Hay tres niveles de prueba. Los dos primeros corren solos en GitHub (CI) en cada push.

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

## 2. La noche completa con 14 navegadores (local)

`scripts/stress.ts`: un Chrome de verdad por persona, en tamaño celular, contra la app
compilada para producción (`next build` + `next start`) y un Postgres local.

- 14 votantes (13 amigos + el admin): entran, votan todos sus cruces, a veces cambian o quitan el voto.
- El admin, en otra pestaña: sentencia un cruce por ronda, decide empates, publica y lanza la siguiente.
- 14 pantallas sin usuario: 10 en el bracket y 4 en el inicio, con el bracket en vivo prendido.
- Edición con "en vivo", "resultados en tiempo real" y "votos públicos" (el caso más pesado).
- Pasa si se llega al campeón, no hay ningún error (5xx, errores de la página o mensajes de error
  inesperados) y **todas** las pantallas en vivo muestran al campeón sin recargar.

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

### Resultado (1/12/2026, después del arreglo)

| Medida | Valor |
| --- | --- |
| Rondas jugadas | Octavos → Final, 4 rondas, campeón a los 201 s |
| Votos / cambios de voto | 152 / 42 |
| Sentencias del admin, empates decididos | 4 / 1 |
| Votos que llegaron con el cruce ya cerrado | 42 (reciben "ya cerró", es lo esperado) |
| Errores | **0** |
| Pantallas en vivo que mostraron al campeón solas | **10/10** |
| Consultas en vivo fallidas | 0 de 832 |
| Voto (servidor + pantalla actualizada) | p50 1,4 s · p95 2,2 s · máx 3,1 s |
| Páginas | p50 0,8 s · p95 3,8 s |

Los tiempos son con 29 Chrome y el servidor en la misma PC, así que son pesimistas.

### Lo que encontró

1. **Bug arreglado:** al publicar la final la edición pasa a "Finalizada" y el modo en vivo se apaga solo;
   en ese mismo paso las pantallas dejaban de actualizarse y **la tele nunca mostraba al campeón**
   (0/10 en la primera corrida). Ahora el último cambio se muestra igual (10/10). Prueba: `shouldRefresh` en `src/lib/zoom.test.ts`.
2. **Comportamiento a saber:** mientras se guarda un voto (1 a 2 s), la pantalla ignora otro toque
   para no votar dos veces. Si alguien se arrepiente en ese instante, tiene que volver a tocar.
3. Al sentenciar o al cerrar una ronda, quien estaba por votar ese cruce recibe "Esta votación ya cerró". Es lo esperado.

## 3. Sólo lectura contra el sitio publicado (Vercel + Neon)

`scripts/stress-read.ts`: 30 pantallas consultando el bracket en vivo cada 2,5 s y navegando
el inicio, el bracket y la historia, durante 2 minutos. No entra con ningún usuario ni cambia nada.

```bash
npm run stress:read -- https://TU-SITIO.vercel.app 2026
```

Las versiones de prueba (Preview) de Vercel piden iniciar sesión en Vercel, así que esta
prueba se corre contra el sitio de producción, que es público.

### Resultado (1/12/2026, producción todavía sin datos)

`https://mundial-stickers-one.vercel.app`, 30 pantallas durante 2 minutos:

| Medida | Valor |
| --- | --- |
| Consultas del bracket en vivo | 1385 · p50 47 ms · p95 79 ms · máx 1,1 s |
| Páginas (inicio, historia, votar) | 348 · p50 100 ms · p95 140 ms · máx 0,5 s |
| Errores | **0** |

Conviene repetirla una vez cargada la edición real (`npm run stress:read -- https://mundial-stickers-one.vercel.app 2026`).
