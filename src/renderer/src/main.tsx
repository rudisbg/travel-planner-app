import '@fontsource/national-park/400.css'
import '@fontsource/national-park/600.css'
import '@fontsource/national-park/700.css'
import '@fontsource/national-park/800.css'
import '@fontsource/figtree/400.css'
import '@fontsource/figtree/600.css'
import '@fontsource/figtree/700.css'
import '@fontsource/figtree/800.css'
import './theme.css'
import './app.css'
import './map-look.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { wear } from './look'

const start = new URLSearchParams(location.search)
wear(start.get('look') ?? 'classic', start.get('colour') ?? 'original')

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
