import Link from 'next/link';
import BridgeRouteDetails from './BridgeRouteDetails';
import JsonLd from './JsonLd';
import { INDEXABLE_BRIDGE_ROUTES, BRIDGE_REVIEW_DATE, BRIDGE_NETWORKS } from '../lib/bridge-catalog';
import { articleLd, breadcrumbLd, faqLd, type Faq } from '../lib/seo';

type Route = { slug: string; from: string; to: string; fromName: string; toName: string };
export default function BridgeGuide({ route }: { route: Route }) {
  const from = BRIDGE_NETWORKS[route.from];
  const to = BRIDGE_NETWORKS[route.to];
  const path = `/bridge/${route.slug}`;
  const reverse = INDEXABLE_BRIDGE_ROUTES.find((r) => r.from === route.to && r.to === route.from);
  const related = INDEXABLE_BRIDGE_ROUTES.filter((r) => r.slug !== route.slug && r.slug !== reverse?.slug && (r.from === route.from || r.to === route.to)).slice(0,6);
  const faqs: Faq[] = [
    [`Which gas token do I need to bridge ${route.fromName} to ${route.toName}?`, `Reserve ${from.gas} on ${route.fromName} for the source transaction and any approval. You may also need ${to.gas} on ${route.toName} to use the received assets afterward. Check whether the selected quote includes any destination gas.`],
    [`Can I move USDC or another token from ${route.fromName} to ${route.toName}?`, `Use the connection examples on this page to identify exact token contracts or coin types, then check the live tool. A listed connection does not guarantee a quote for every amount; the received token may have a different representation on ${route.toName}.`],
    [`Does a normal wallet transfer move funds from ${route.fromName} to ${route.toName}?`, `No. Sending a normal transaction on ${route.fromName} does not by itself change the network. Select ${route.toName} as the destination in a supported cross-chain route and verify the receiving address and token.`],
    [`Why is there no quote for ${route.fromName} to ${route.toName}?`, 'The exact asset, amount, available liquidity or provider availability may prevent a quote. Check both networks and token identifiers. If no route is offered, do not send funds manually to an address copied from an unrelated route.'],
  ];
  return <div className="bg-[#0B0C10] text-white min-h-screen py-20 px-6">
    <article className="max-w-3xl mx-auto border border-white/5 bg-[#030303] p-6 md:p-12 rounded-3xl shadow-2xl">
      <JsonLd data={[
        articleLd({title:`Bridge ${route.fromName} to ${route.toName}`,description:`Gas tokens, network identifiers and token connections for ${route.fromName} to ${route.toName}.`,path,modified:BRIDGE_REVIEW_DATE,type:'TechArticle'}),
        breadcrumbLd([{name:'Home',path:'/'},{name:'Bridge routes',path:'/bridge'},{name:`${route.fromName} to ${route.toName}`,path}]),
        faqLd(faqs),
      ]}/>
      <nav aria-label="Breadcrumb" className="text-xs text-gray-500 mb-8 flex flex-wrap gap-2"><Link href="/" className="hover:text-white">Home</Link><span>/</span><Link href="/bridge" className="hover:text-white">Bridge routes</Link></nav>
      <header><p className="text-pink-400 font-bold text-xs uppercase tracking-[0.25em] mb-4">Bridge route guide</p><h1 className="text-4xl md:text-5xl font-black leading-tight mb-5">Bridge {route.fromName} to {route.toName}</h1><p className="text-lg text-gray-400">Check the networks, gas and exact assets before moving a balance from {route.fromName} to {route.toName}.</p></header>
      <BridgeRouteDetails pair={route.slug}/>
      <section className="space-y-5 mt-10"><h2 className="text-2xl font-bold">Check a live quote</h2><p className="text-gray-300 leading-relaxed">Open the bridge tool, choose {route.fromName} as the source and {route.toName} as the destination, then select your tokens and amount. Compare the final received amount and estimated duration before signing.</p><Link href="/?tool=bridge#tools" className="inline-block rounded-xl px-8 py-4 text-sm font-bold bg-gradient-to-r from-pink-600 to-purple-700">OPEN BRIDGE TOOL</Link></section>
      <section className="mt-10 space-y-6"><h2 className="text-2xl font-bold">Frequently asked questions</h2>{faqs.map(([q,a]) => <div key={q}><h3 className="text-lg font-semibold mb-2">{q}</h3><p className="text-gray-400 leading-relaxed">{a}</p></div>)}</section>
      <nav aria-label="Related bridge routes" className="mt-10"><h2 className="text-2xl font-bold mb-5">Related routes</h2><div className="grid sm:grid-cols-2 gap-3">{[...(reverse?[reverse]:[]),...related].map((r) => <Link key={r.slug} href={`/bridge/${r.slug}`} className="border border-white/10 rounded-xl px-4 py-3 text-sm text-gray-300 hover:text-white">{r.fromName} → {r.toName}{r.slug===reverse?.slug?' (reverse)':''}</Link>)}</div></nav>
      <nav aria-label="Bridge learning guides" className="mt-10 space-y-3"><h2 className="text-2xl font-bold mb-4">Before you transfer</h2><Link className="block text-pink-300 hover:underline" href="/learn/bridge-vs-swap">Bridge vs swap: what changes →</Link><Link className="block text-pink-300 hover:underline" href="/learn/cross-chain-fees">How cross-chain fees work →</Link><Link className="block text-pink-300 hover:underline" href="/learn/safe-cross-chain-transfer">Cross-chain transfer checklist →</Link></nav>
    </article>
  </div>;
}
