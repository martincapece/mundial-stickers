import { Check } from "lucide-react";
import { groupLetter, ordinal } from "@/domain/groups";
import type { EntryView, GroupsView } from "@/server/queries";
import { StickerImg } from "./ui";

/**
 * Tablas de la fase de grupos: una tarjeta por grupo con PJ, G, E, P, diferencia de votos y puntos.
 * La franja de la izquierda marca a los que pasan (y, si hay, la zona de los mejores terceros).
 */
export function GroupTables({ groups, entries }: { groups: GroupsView; entries: EntryView[] }) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const qualified = new Set(groups.qualified.map((q) => q.entryId));
  const advance = groups.config.advance;
  const best = groups.plan && groups.plan.bestOf > 0 ? groups.plan.bestPosition : null;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {groups.standings.map((g) => (
          <section key={g.group} className="card overflow-hidden" aria-label={`Grupo ${groupLetter(g.group)}`}>
            <div className="flex items-baseline justify-between px-3 pt-3 pb-1.5">
              <h3 className="display text-lg">Grupo {groupLetter(g.group)}</h3>
              <span className="text-[11px] text-faint">PJ · Dif · Pts</span>
            </div>
            <table className="w-full text-sm">
              <thead className="sr-only">
                <tr>
                  <th>Puesto</th>
                  <th>Sticker</th>
                  <th>Jugados</th>
                  <th>Ganados</th>
                  <th>Empatados</th>
                  <th>Perdidos</th>
                  <th>Diferencia de votos</th>
                  <th>Puntos</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => {
                  const e = byId.get(r.entryId);
                  const zone = r.position <= advance ? "in" : best !== null && r.position === best ? "maybe" : "out";
                  const done = groups.finished && qualified.has(r.entryId);
                  return (
                    <tr key={r.entryId} className="border-t border-line">
                      <td className="w-8 py-1.5 pl-3">
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold ${
                            zone === "in" ? "bg-accent/15 text-accent" : zone === "maybe" ? "bg-sun/20 text-warning" : "text-faint"
                          }`}
                          title={zone === "in" ? "Clasifica" : zone === "maybe" ? `Puede pasar como uno de los mejores ${ordinal(best!)}s` : undefined}
                        >
                          {r.position}
                        </span>
                      </td>
                      <td className="py-1.5 pr-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <StickerImg src={e?.thumb} name={e?.name ?? ""} size={28} cut />
                          <span className="truncate font-medium">{e?.name ?? "—"}</span>
                          {done && <Check className="h-3.5 w-3.5 shrink-0 text-accent" aria-label="Clasificado" />}
                          {r.unresolvedTie && <span className="shrink-0 rounded-full bg-warning/15 px-1.5 text-[10px] font-bold text-warning">empate</span>}
                        </span>
                      </td>
                      <td className="score w-8 text-center text-xs text-muted">{r.played}</td>
                      <td className="hidden w-14 text-center text-[11px] text-faint md:table-cell">
                        {r.won}-{r.drawn}-{r.lost}
                      </td>
                      <td className="score w-9 text-center text-xs text-muted">{r.diff > 0 ? `+${r.diff}` : r.diff}</td>
                      <td className="score w-10 pr-3 text-right text-base">{r.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
      </div>
      <p className="text-xs text-muted">
        Ganar suma 3 puntos y empatar, 1. Desempatan la diferencia de votos, los votos a favor y el cruce entre ellos.{" "}
        Pasan los {advance} primeros de cada grupo
        {best !== null && groups.plan ? ` y los ${groups.plan.bestOf} mejores ${ordinal(best)}s` : ""}.
      </p>
    </div>
  );
}
