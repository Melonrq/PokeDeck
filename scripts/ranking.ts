// Ranking popularnych deckow: turnieje Standard z 14 dni z co najmniej 50 graczami (API Limitless).
// Limit API to 50 zapytan na 5 minut; skrypt czyta naglowek RateLimit i czeka.
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const API = 'https://play.limitlesstcg.com/api'
const DANE = fileURLToPath(new URL('../public/dane/', import.meta.url))
const DNI = 14
const MIN_GRACZY = 50
const LIST_NA_TYP = 8
const TYPOW = 40

type Turniej = { id: string; name: string; date: string; players: number }
type KartaListy = { count: number; set: string; number: string; name: string }
type Wynik = {
  placing: number | null
  record?: { wins: number; losses: number; ties: number }
  deck?: { id?: string; name?: string; icons?: string[] }
  decklist?: { pokemon?: KartaListy[]; trainer?: KartaListy[]; energy?: KartaListy[] }
}
type Lista = { miejsce: number | null; bilans: string; turniej: string; data: string; graczy: number; lista: string }

const spij = (s: number) => new Promise((r) => setTimeout(r, s * 1000))
let poczekaj = 0

async function api<T>(sciezka: string): Promise<T> {
  for (let proba = 1; ; proba++) {
    if (poczekaj) {
      console.log(`limit API, czekam ${poczekaj} s`)
      await spij(poczekaj)
      poczekaj = 0
    }
    await spij(1)
    const r = await fetch(API + sciezka, {
      headers: { 'User-Agent': 'PokeDeck-data/1.0 (hobby project)' },
      signal: AbortSignal.timeout(60_000),
    })
    const limit = r.headers.get('ratelimit') ?? ''
    const zostalo = Number(limit.match(/\br=(\d+)/)?.[1] ?? 1e9)
    const reset = Number(limit.match(/\bt=(\d+)/)?.[1] ?? 300)
    if (zostalo <= 1) poczekaj = reset + 2
    if (r.ok) return (await r.json()) as T
    if (r.status === 429) poczekaj = reset + 2
    else if (proba >= 3) throw new Error(`${sciezka}: HTTP ${r.status}`)
    else await spij(5 * proba)
    if (proba >= 6) throw new Error(`${sciezka}: HTTP ${r.status}`)
  }
}

async function main() {
  const od = Date.now() - DNI * 86_400_000
  const turnieje: Turniej[] = []
  for (let strona = 1; strona <= 10; strona++) {
    const t = await api<Turniej[]>(`/tournaments?game=PTCG&format=STANDARD&limit=100&page=${strona}`)
    const nowe = t.filter((x) => !turnieje.some((y) => y.id === x.id))
    turnieje.push(...nowe)
    if (!nowe.length || new Date(t[t.length - 1].date).getTime() < od) break
  }
  const wybrane = turnieje.filter((t) => t.players >= MIN_GRACZY && new Date(t.date).getTime() >= od)
  console.log(`turnieje: ${wybrane.length}`)
  if (wybrane.length < 3) throw new Error('Za malo turniejow, zostaje poprzedni ranking')

  const typy = new Map<string, { id: string; nazwa: string; ikony: string[]; liczba: number; listy: Lista[] }>()
  let graczy = 0
  let bledy = 0
  for (const t of wybrane) {
    let wyniki: Wynik[]
    try {
      wyniki = await api<Wynik[]>(`/tournaments/${t.id}/standings`)
    } catch (e) {
      bledy++
      console.error((e as Error).message)
      continue
    }
    for (const w of wyniki) {
      const id = w.deck?.id
      if (!id) continue
      graczy++
      if (id === 'other') continue
      let typ = typy.get(id)
      if (!typ) typy.set(id, (typ = { id, nazwa: w.deck!.name ?? id, ikony: w.deck!.icons ?? [], liczba: 0, listy: [] }))
      typ.liczba++
      const d = w.decklist
      const karty = d ? [...(d.pokemon ?? []), ...(d.trainer ?? []), ...(d.energy ?? [])] : []
      if (!karty.length) continue
      typ.listy.push({
        miejsce: w.placing,
        bilans: w.record ? `${w.record.wins}-${w.record.losses}-${w.record.ties}` : '',
        turniej: t.name,
        data: t.date.slice(0, 10),
        graczy: t.players,
        lista: karty.map((k) => `${k.count} ${k.name} ${k.set} ${k.number}`).join('\n'),
      })
    }
  }
  if (bledy > wybrane.length / 4) throw new Error('Zbyt wiele bledow, zostaje poprzedni ranking')

  const wynik = [...typy.values()]
    .sort((a, b) => b.liczba - a.liczba)
    .slice(0, TYPOW)
    .map((t) => ({
      ...t,
      udzial: Math.round((1000 * t.liczba) / graczy) / 10,
      listy: t.listy
        .sort((a, b) => (a.miejsce ?? 9999) - (b.miejsce ?? 9999) || b.graczy - a.graczy || b.data.localeCompare(a.data))
        .slice(0, LIST_NA_TYP),
    }))
    .filter((t) => t.listy.length)

  await mkdir(DANE, { recursive: true })
  await writeFile(
    DANE + 'decki.json',
    JSON.stringify({ zaktualizowano: new Date().toISOString().slice(0, 10), dni: DNI, minGraczy: MIN_GRACZY, turniejow: wybrane.length - bledy, graczy, typy: wynik }) + '\n',
  )
  console.log(`zapisano ${wynik.length} typow, ${graczy} graczy`)
}

main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
