import { createRoot } from 'react-dom/client'

createRoot(document.getElementById('root')!).render(
  <main style={{ fontFamily: 'system-ui', padding: 20 }}>
    <h1>PokeDeck</h1>
    <p>Aplikacja w budowie.</p>
    <p>
      <a href={`${import.meta.env.BASE_URL}diagnostyka.html`}>Diagnostyka aparatu</a>
    </p>
  </main>,
)
