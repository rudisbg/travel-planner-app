import '@fontsource/national-park/400.css'
import '@fontsource/national-park/600.css'
import '@fontsource/national-park/700.css'
import '@fontsource/national-park/800.css'
import './theme.css'
import './app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
