import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@atlaskit/css-reset'
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme'
import './index.css'
import App from './App.tsx'

// Mounts the ADS theme CSS (design tokens); installing @atlaskit/tokens alone does not.
void setGlobalTheme({ colorMode: 'light' })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
