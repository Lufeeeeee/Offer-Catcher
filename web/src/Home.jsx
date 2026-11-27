import { Nav, Hero, Marquee, Features, Workflow, Proof, CTA, Footer } from './showcase/sections'
import './showcase/showcase.css'

export default function Home() {
  return (
    <div className="sc-root">
      <div className="page" id="top">
        <Nav />
        <main>
          <Hero />
          <Marquee />
          <Features />
          <Workflow />
          <Proof />
          <CTA />
        </main>
        <Footer />
      </div>
    </div>
  )
}