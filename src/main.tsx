import './style.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'

const host = document.getElementById('root')
if (!host) throw Error('Missing application root')
const root = createRoot(host)
root.render(
  <StrictMode>
    <App />
  </StrictMode>,
)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
