import Link from 'next/link';
import { BRIDGE_NETWORKS, getBridgeConnection, transferNotes, addressDescription, type BridgeNetwork, type BridgeToken } from '../lib/bridge-catalog';
import { SWAP_BRIDGE_FEE } from '../lib/lifi-config';

function tokenLink(network: BridgeNetwork, token: BridgeToken) {
  if (!network.explorer) return undefined;
  const base = network.explorer.replace(/\/$/, '');
  if (network.type === 'EVM' && token.address !== network.nativeAddress) return `${base}/token/${token.address}`;
  if (network.type === 'SVM') return `${base}/account/${token.address}`;
  return undefined;
}

function TokenDetail({ network, token }: { network: BridgeNetwork; token: BridgeToken }) {
  const href = tokenLink(network, token);
  const native = token.address === network.nativeAddress;
  return <div className="min-w-0">
    <p className="font-semibold text-white">{token.symbol} <span className="text-sm font-normal text-gray-400">on {network.name}</span></p>
    <p className="text-sm text-gray-400">{token.name}</p>
    {native ? <p className="text-xs text-gray-400 mt-2">Native asset identifier: <code className="break-all">{token.address}</code></p> :
      href ? <a href={href} target="_blank" rel="noopener noreferrer" className="mt-2 block break-all font-mono text-xs text-pink-300 hover:underline">{token.address}</a> :
      <code className="mt-2 block break-all text-xs text-gray-300">{token.address}</code>}
  </div>;
}

export default function BridgeRouteDetails({ pair }: { pair: string }) {
  const connection = getBridgeConnection(pair);
  if (!connection || connection.status !== 'listed') return <aside className="my-8 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-6 text-gray-300">
    <h2 className="text-lg font-bold text-white mb-2">Check availability before planning this transfer</h2>
    <p>This guide does not confirm a currently available transfer for this network pair. Open the bridge tool and check whether both networks and your exact tokens are offered. If no quote is returned, do not send funds to an assumed bridge address.</p>
    <Link href="/bridge" className="mt-3 inline-block text-pink-300 hover:underline">Browse routes with listed connections →</Link>
  </aside>;
  const from = BRIDGE_NETWORKS[connection.from];
  const to = BRIDGE_NETWORKS[connection.to];
  if (!from || !to) return null;
  return <section aria-label={`${from.name} to ${to.name} transfer details`} className="my-10 space-y-8 text-gray-300 leading-relaxed">
    <div className="rounded-2xl border border-pink-500/30 bg-pink-500/5 p-6">
      <h2 className="text-xl font-bold text-white mb-3">{from.name} → {to.name}: the details that matter</h2>
      <p>Start with assets held on {from.name}, reserve {from.gas} for source gas, and select the exact destination token on {to.name}. After arrival, keep {to.gas} available for transactions on {to.name}. Review the live quote before signing.</p>
    </div>
    <div>
      <h2 className="text-2xl font-bold text-white mb-4">Source and destination networks</h2>
      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-sm text-left">
          <thead className="bg-white/5 text-white"><tr><th scope="col" className="p-4">Check</th><th scope="col" className="p-4">Source: {from.name}</th><th scope="col" className="p-4">Destination: {to.name}</th></tr></thead>
          <tbody>
            <tr className="border-t border-white/10"><th scope="row" className="p-4 font-medium">Network identifier</th><td className="p-4 break-all">{from.chainId}</td><td className="p-4 break-all">{to.chainId}</td></tr>
            <tr className="border-t border-white/10"><th scope="row" className="p-4 font-medium">Native gas token</th><td className="p-4">{from.gas}</td><td className="p-4">{to.gas}</td></tr>
            <tr className="border-t border-white/10"><th scope="row" className="p-4 font-medium">Wallet and token format</th><td className="p-4">{addressDescription(from)}</td><td className="p-4">{addressDescription(to)}</td></tr>
            <tr className="border-t border-white/10"><th scope="row" className="p-4 font-medium">Check a transaction</th>{[from,to].map((network) => <td key={network.chainId} className="p-4">{network.explorer ? <a href={network.explorer} target="_blank" rel="noopener noreferrer" className="text-pink-300 hover:underline">{network.name} explorer ↗</a> : 'Use your wallet’s network explorer'}</td>)}</tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-gray-500">Network identifiers are those used by the route provider. Non-EVM identifiers are not instructions to add an EVM network to your wallet.</p>
    </div>
    <div><h2 className="text-2xl font-bold text-white mb-4">What changes on this route</h2><ul className="list-disc pl-5 space-y-4">{transferNotes(from,to).map((note) => <li key={note}>{note}</li>)}</ul></div>
    {connection.examples.length > 0 && <div>
      <h2 className="text-2xl font-bold text-white mb-3">Token connections to check</h2>
      <p className="mb-5">These examples were listed together in the provider’s connection catalogue when reviewed. They are not live quotes or a promise of liquidity for a particular amount. A transfer can combine a swap with a bridge.</p>
      <div className="space-y-4">{connection.examples.map((example) => <div key={`${example.from.address}-${example.to.address}`} className="grid gap-4 sm:grid-cols-2 rounded-2xl border border-white/10 p-5"><TokenDetail network={from} token={example.from}/><TokenDetail network={to} token={example.to}/></div>)}</div>
      <p className="mt-4 text-sm text-gray-400">Match the token address or coin type, not only the ticker. Different contracts can use the same symbol. Native asset identifiers shown above are not deposit addresses.</p>
    </div>}
    <div>
      <h2 className="text-2xl font-bold text-white mb-3">Costs for {from.name} to {to.name}</h2>
      <p>The bridge tool’s configured platform fee is {SWAP_BRIDGE_FEE * 100}%. Source gas in {from.gas}, provider fees, any swap price impact and destination costs can also affect the result. Compare the total spend with the minimum amount you will receive on {to.name}; do not add a displayed fee twice if it is already included in the quote.</p>
      <p className="mt-4">For a small balance, fixed {from.name} gas costs can outweigh the value moved. There is no universal minimum amount or fixed arrival time for this pair. Use the current quote’s estimate and leave enough gas for approvals and the transfer.</p>
    </div>
    <div>
      <h2 className="text-2xl font-bold text-white mb-3">If the token has not arrived</h2>
      <ol className="list-decimal pl-5 space-y-3"><li>Check the source transaction on {from.name} and the bridge’s transaction status.</li><li>Confirm that your wallet is showing {to.name}, the intended recipient and the exact destination token.</li><li>If a source transaction succeeded but the destination is pending, check the provider’s status before trying again. Repeating the transfer creates a separate transaction.</li></ol>
    </div>
    <p className="text-xs text-gray-500">Connection catalogue reviewed {new Date(connection.checkedAt).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'America/Sao_Paulo'})}. <a href="https://docs.li.fi/api-reference/returns-all-possible-connections-based-on-a-from-or-tochain" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-300">Source: LI.FI connection documentation</a>. Availability, assets and costs may change; the live quote is authoritative.</p>
  </section>;
}
