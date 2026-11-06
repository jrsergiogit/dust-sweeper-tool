import Link from "next/link";
import type { Metadata } from "next";
import { chains } from "../learn/data";
import { INDEXABLE_BRIDGE_ROUTES, BRIDGE_NETWORKS } from "../lib/bridge-catalog";

export const metadata: Metadata = {
  title: "Crypto Bridge Routes | Dust Sweeper",
  description: "Explore cross-chain bridge route guides for supported Web3 networks.",
  alternates: { canonical: "https://dustsweepertool.com/bridge" },
};

export default function BridgeIndex() {
  const sources = chains.filter(([slug]) => INDEXABLE_BRIDGE_ROUTES.some((route) => route.from === slug));
  return <div className="bg-[#0B0C10] text-white min-h-screen py-20 px-6">
    <div className="max-w-6xl mx-auto">
      <header className="mb-12">
        <div className="text-pink-500 font-bold text-xs uppercase tracking-[0.3em] mb-4">Dust Sweeper • Bridge</div>
        <h1 className="text-4xl md:text-6xl font-black mb-5">Cross-Chain Bridge Routes</h1>
        <p className="text-xl text-gray-400 max-w-3xl">Browse route-specific guides for moving supported assets between Web3 networks.</p>
        <p className="mt-4 text-gray-400 max-w-3xl leading-relaxed">Start with the network where your funds are held. Each guide covers source and destination gas, network identifiers and token considerations. Always check the exact tokens and amount in a live quote before transferring.</p>
      </header>
      <nav aria-label="Choose a source network" className="mb-12 flex flex-wrap gap-2">{sources.map(([slug,name]) => <a key={slug} href={`#from-${slug}`} className="rounded-full border border-white/15 px-4 py-2 text-sm text-gray-300 hover:border-pink-400 hover:text-white">{name}</a>)}</nav>
      <div className="space-y-12">{sources.map(([slug,name]) => <section id={`from-${slug}`} key={slug} className="scroll-mt-24" aria-labelledby={`heading-${slug}`}>
        <h2 id={`heading-${slug}`} className="text-2xl font-bold mb-3">Bridge from {name}</h2>
        <p className="text-gray-400 mb-5">{BRIDGE_NETWORKS[slug] ? `Reserve ${BRIDGE_NETWORKS[slug].gas} on ${name} for source gas, then choose the destination network.` : `Choose a destination and verify the current quote before moving funds from ${name}.`}</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{INDEXABLE_BRIDGE_ROUTES.filter((p) => p.from === slug).map((p) => <Link key={p.slug} href={`/bridge/${p.slug}`} className="border border-white/5 bg-[#030303] rounded-2xl p-5 hover:border-white/20 transition-colors"><div className="text-lg font-bold">{p.fromName} → {p.toName}</div><div className="text-xs text-gray-500 mt-2 uppercase tracking-widest">Gas, tokens and transfer checks</div></Link>)}</div>
      </section>)}</div>
    </div>
  </div>;
}
