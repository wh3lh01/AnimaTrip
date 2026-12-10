// Linha do tempo por dias para animar várias rotas juntas.
// A data de cada parada é o dia de CHEGADA: o trecho que chega nela anda nesse dia.
// Trechos que chegam no mesmo dia dividem o dia. Dias sem nenhum movimento passam mais rápido.

export interface DayRoute {
  /** datas das paradas (yyyy-mm-dd) — paradas sem data são interpoladas */
  dates: (string | undefined)[];
}

export interface DayLeg {
  /** segundos de início e fim do movimento */
  start: number;
  end: number;
}

export interface Dayline {
  /** duração total (s) */
  total: number;
  /** dia (inteiro, 0 = primeiro dia) mostrado no segundo t */
  dayAt: (t: number) => number;
  /** data (yyyy-mm-dd) do dia d, quando há datas */
  dateOf: (d: number) => string | undefined;
  days: number;
  /** por rota: janela de cada trecho (s) */
  legs: DayLeg[][];
  /** por rota: segundo em que ela entra (início do dia da primeira parada) */
  starts: number[];
}

const DAY = 864e5;
const toDay = (d: string) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY);
const fromDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/** Dia (absoluto) de chegada de cada parada; sem datas → um dia por parada a partir de `base`. */
export function arrivalDays(dates: (string | undefined)[], base: number): number[] {
  const known = dates.map((d) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? toDay(d) : null));
  if (known.every((k) => k == null)) return dates.map((_, i) => base + i);
  const out = [...known] as (number | null)[];
  const idx = out.flatMap((k, i) => (k == null ? [] : [i]));
  for (let i = 0; i < out.length; i++) {
    if (out[i] != null) continue;
    const prev = [...idx].reverse().find((j) => j < i);
    const next = idx.find((j) => j > i);
    if (prev != null && next != null) {
      out[i] = Math.round(out[prev]! + ((out[next]! - out[prev]!) * (i - prev)) / (next - prev));
    } else if (prev != null) out[i] = out[prev]! + (i - prev);
    else out[i] = out[next!]! - (next! - i);
  }
  // nunca volta no tempo
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i]!, out[i - 1]!);
  return out as number[];
}

/**
 * @param routes rotas vinculadas
 * @param seconds duração-alvo do trajeto (s)
 * @param idleWeight peso de um dia sem movimento em relação a um dia com viagem
 */
export function buildDayline(routes: DayRoute[], seconds: number, idleWeight = 0.3): Dayline {
  const allKnown = routes.flatMap((r) => r.dates).filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d));
  const base = allKnown.length ? Math.min(...allKnown.map(toDay)) : 0;
  const arr = routes.map((r) => arrivalDays(r.dates, base).map((d) => d - base));
  const days = Math.max(1, ...arr.map((a) => (a.length ? a[a.length - 1] + 1 : 1)));

  // dias com movimento
  const busy = new Array(days).fill(false);
  arr.forEach((a) => a.slice(1).forEach((d) => (busy[d] = true)));
  const w = busy.map((b) => (b ? 1 : idleWeight));
  const sumW = w.reduce((s, x) => s + x, 0);
  const dayStart: number[] = [];
  let acc = 0;
  for (let d = 0; d < days; d++) {
    dayStart.push((acc / sumW) * seconds);
    acc += w[d];
  }
  dayStart.push(seconds);
  const dayLen = (d: number) => dayStart[d + 1] - dayStart[d];

  const legs = arr.map((a) => {
    const out: DayLeg[] = [];
    for (let i = 1; i < a.length; i++) {
      const d = a[i];
      // trechos desta rota que chegam no mesmo dia dividem o dia
      const same = a.slice(1).map((x, k) => [x, k + 1] as const).filter(([x]) => x === d).map(([, k]) => k);
      const slot = same.indexOf(i);
      const n = same.length;
      const t0 = dayStart[d] + dayLen(d) * 0.08;
      const span = dayLen(d) * 0.84;
      out.push({ start: t0 + (span * slot) / n, end: t0 + (span * (slot + 1)) / n - (n > 1 ? span * 0.04 : 0) });
    }
    return out;
  });

  return {
    total: seconds,
    days,
    legs,
    starts: arr.map((a) => dayStart[a[0] ?? 0]),
    dayAt: (t) => {
      let d = 0;
      while (d < days - 1 && t >= dayStart[d + 1]) d++;
      return d;
    },
    dateOf: (d) => (allKnown.length ? fromDay(base + d) : undefined),
  };
}
