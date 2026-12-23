import { useState } from 'react'
import { Outlet, ScrollRestoration } from 'react-router-dom'
import { Footer } from '../components/Footer'
import { Nav } from '../components/Nav'
import { SiteChromeContext } from './siteChrome'

export function Layout() {
  const [hidden, setHidden] = useState(false)
  return (
    <SiteChromeContext value={setHidden}>
      {!hidden && <Nav />}
      <main>
        <Outlet />
      </main>
      {!hidden && <Footer />}
      <ScrollRestoration />
    </SiteChromeContext>
  )
}
