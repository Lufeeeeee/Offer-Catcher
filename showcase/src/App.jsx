import { Nav, Hero, Marquee, Features, Workflow, Proof, CTA, Footer } from './sections'

export default function App() {
  return (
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
  )
}
