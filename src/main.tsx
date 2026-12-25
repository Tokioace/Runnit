import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { cityMode } from './street/city/mode'
import { courseForeground } from './lib/courseForeground'
import { isNativeAuthRuntime } from './lib/authRedirect'
import { pruneRaceRecoveryStorage } from './lib/pendingDuelFinish'
import RouteScrollToTop from './components/ui/RouteScrollToTop'
import AppErrorBoundary from './components/ui/AppErrorBoundary'
import './index.css'
// Reference-ratio dashboard styles intentionally load after shared Tailwind.
import './styles/runnitMaster.css'
import './styles/arcadeMap.css'
import './styles/maplibreArcade.css'

// Scope native layout corrections to the bundled iOS runtime only.
if (isNativeAuthRuntime()) document.documentElement.dataset.runnitNative = 'ios'

// Track native suspension before a course or its GPS controls load.
courseForeground()

// Best-effort expiry cleanup once per document bootstrap, outside React StrictMode.
if (!cityMode) pruneRaceRecoveryStorage()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <BrowserRouter basename={cityMode ? '/city' : '/'}>
        <RouteScrollToTop />
        <App />
      </BrowserRouter>
    </AppErrorBoundary>
  </React.StrictMode>
)

