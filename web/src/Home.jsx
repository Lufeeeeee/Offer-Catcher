import { Nav, Hero, Marquee, Features, Workflow, Proof, CTA, Footer } from './showcase/sections'
import './showcase/showcase.css'
import { isNative } from './lib/native'

export default function Home({ standalone = false }) {
  const productLink = standalone
    ? { href: 'http://localhost:4173', target: '_blank', rel: 'noreferrer' }
    : { href: '#/app' }
  const icon = standalone ? './offer-catcher-icon.svg' : '/offer-catcher-icon.svg?v=2'
  const apk = !standalone && !isNative() ? '/OfferCatcher.apk' : null
  return (
    <div className="sc-root">
      <div className="page" id="top">
        <Nav productLink={productLink} icon={icon} apk={apk} />
        <main>
          <Hero productLink={productLink} apk={apk} />
          <Marquee />
          <Features />
          <Workflow />
          <Proof />
          <CTA productLink={productLink} apk={apk} />
        </main>
        <Footer productLink={productLink} icon={icon} />
      </div>
    </div>
  )
}