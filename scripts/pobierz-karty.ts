// Pobiera baze kart z limitlesstcg.com (od serii Scarlet & Violet) do public/dane/.
// Najwyzej jedno zapytanie na sekunde. Gdy wynik jest podejrzany, zostaje poprzednia wersja.
// Uzycie: npm run dane  [-- --tylko TWM,PRE]  [-- --z-katalogu <folder z zapisanymi stronami>]
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parse } from 'node-html-parser'
import { parsujListe, parsujSety, parsujTekst, sprawdzWynik, type KartaBazy, type SetBazy } from './parsowanie.ts'

const BAZA = 'https://limitlesstcg.com'
const DANE = fileURLToPath(new URL('../public/dane/', import.meta.url))
const argument = (n: string) => {
  const i = process.argv.indexOf(n)
  return i > 0 ? process.argv[i + 1] : undefined
}
const tylko = argument('--tylko')?.split(',')
const pamiec = argument('--z-katalogu')

const spij = (ms: number) => new Promise((r) => setTimeout(r, ms))
let ostatnie = 0

async function pobierz(sciezka: string): Promise<string> {
  const plik = pamiec ? `${pamiec}/${sciezka.replace(/[^\w]+/g, '_')}.html` : undefined
  if (plik && existsSync(plik)) return readFile(plik, 'utf8')
  for (let proba = 1; ; proba++) {
    await spij(Math.max(0, ostatnie + 1100 - Date.now()))
    ostatnie = Date.now()
    try {
      const r = await fetch(BAZA + sciezka, {
        headers: { 'User-Agent': 'PokeDeck-data/1.0 (hobby project)' },
        signal: AbortSignal.timeout(60_000),
      })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const tekst = await r.text()
      if (plik) {
        await mkdir(pamiec!, { recursive: true })
        await writeFile(plik, tekst)
      }
      return tekst
    } catch (e) {
      if (proba >= 3) throw new Error(`${sciezka}: ${(e as Error).message}`)
      await spij(5000 * proba)
    }
  }
}

const czytajJson = async <T>(nazwa: string, domyslnie: T): Promise<T> => {
  try {
    return JSON.parse((await readFile(DANE + nazwa, 'utf8')).replace(/^\uFEFF/, ''))
  } catch {
    return domyslnie
  }
}

const skrot = (s: string) => createHash('sha1').update(s).digest('base64url').slice(0, 10)

async function main() {
  const stareKarty = await czytajJson<KartaBazy[]>('karty.json', [])
  const stareSety = await czytajJson<SetBazy[]>('sety.json', [])
  const sety = parsujSety(parse(await pobierz('/cards')))
  if (sety.length < Math.max(20, stareSety.length)) {
    throw new Error(`Lista setow podejrzanie krotka: ${sety.length} (bylo ${stareSety.length})`)
  }

  const karty: KartaBazy[] = []
  const nieudane: string[] = []
  for (const s of sety) {
    const poprzednie = stareKarty.filter((k) => k.set === s.kod)
    if (tylko && !tylko.includes(s.kod)) {
      karty.push(...poprzednie)
      continue
    }
    try {
      const lista = parsujListe(parse(await pobierz(`/cards/${s.kod}?display=list`)), s.kod)
      const teksty = parsujTekst(parse(await pobierz(`/cards/${s.kod}?display=text&show=all`)))
      sprawdzWynik(s.kod, lista, teksty, poprzednie.length)
      for (const k of lista) {
        const tresc = teksty.get(k.numer)!
        // Trenerzy i energie: rowne po nazwie. Pokemony: nazwa i cala tresc.
        k.r = tresc.pokemon ? skrot(tresc.tresc) : `n:${k.nazwa.toLowerCase()}`
      }
      karty.push(...lista)
      console.log(`${s.kod}: ${lista.length} kart`)
    } catch (e) {
      nieudane.push(s.kod)
      console.error(`${s.kod}: ${(e as Error).message}. Zostaje poprzednia wersja.`)
      karty.push(...poprzednie)
    }
  }

  if (karty.length < stareKarty.length * 0.98) {
    throw new Error(`Za malo kart: ${karty.length} (bylo ${stareKarty.length}). Nic nie zapisuje.`)
  }

  // Liczbe po ukosniku widac po kartach: te ponad nia (Art Rare, Shiny Rare) zaczynaja sie zaraz za nia.
  const suma = (kod: string) => {
    const za = karty
      .filter((k) => k.set === kod && /^(Art Rare|Shiny Rare)$/.test(k.rzadkosc))
      .map((k) => parseInt(k.numer, 10))
      .filter(Boolean)
    return za.length ? Math.min(...za) - 1 : null
  }

  const nowe = sety.map((s) => ({
    kod: s.kod,
    nazwa: s.nazwa,
    data: s.data || stareSety.find((x) => x.kod === s.kod)?.data || '',
    kartWBazie: karty.filter((k) => k.set === s.kod).length,
    nadrukowanaSuma: suma(s.kod) ?? stareSety.find((x) => x.kod === s.kod)?.nadrukowanaSuma ?? null,
  }))
  // Gdy ktorys set sie nie pobral, czesc cen jest stara, wiec data cen zostaje poprzednia.
  const poprzedniaData = (await czytajJson<{ ceny?: string }>('meta.json', {})).ceny
  const dzis = new Date().toISOString().slice(0, 10)
  const dataCen = nieudane.length ? (poprzedniaData ?? dzis) : dzis
  await mkdir(DANE, { recursive: true })
  await writeFile(DANE + 'karty.json', '[\n' + karty.map((k) => JSON.stringify(k)).join(',\n') + '\n]\n')
  await writeFile(DANE + 'sety.json', JSON.stringify(nowe, null, 1) + '\n')
  await writeFile(DANE + 'meta.json', JSON.stringify({ karty: karty.length, ceny: dataCen, nieudaneSety: nieudane }) + '\n')
  console.log(`Razem ${karty.length} kart z ${sety.length} setow. Nieudane: ${nieudane.join(', ') || 'brak'}`)
  if (nieudane.length > sety.length / 2) process.exitCode = 1
}

main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
