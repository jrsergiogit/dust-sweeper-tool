import snapshot from './bridge-catalog-data.json';
import { bridgePairs, PRIORITY_BRIDGE_SLUGS } from '../learn/data';

export type BridgeToken = { address: string; symbol: string; decimals?: number; name?: string };
export type BridgeNetwork = { chainId: number; name: string; type: string; gas: string; nativeAddress: string; explorer: string };
export type BridgeConnection = {
  slug: string; from: string; to: string; fromChainId: number; toChainId: number;
  checkedAt: string; sourceUrl: string; status: string; fromTokenCount?: number; toTokenCount?: number;
  examples: { from: BridgeToken; to: BridgeToken }[];
};

// Build-time evidence only. These pages do not call or configure the transaction widget.
export const BRIDGE_REVIEW_DATE = snapshot.reviewDate;
export const BRIDGE_NETWORKS = snapshot.chains as Record<string, BridgeNetwork>;
export const BRIDGE_CONNECTIONS = snapshot.routes as Record<string, BridgeConnection>;
const existing = new Set<string>(PRIORITY_BRIDGE_SLUGS);
export const VERIFIED_BRIDGE_ROUTES = bridgePairs.filter((route) => BRIDGE_CONNECTIONS[route.slug]?.status === 'listed');
export const INDEXABLE_BRIDGE_ROUTES = bridgePairs.filter((route) => existing.has(route.slug) || BRIDGE_CONNECTIONS[route.slug]?.status === 'listed');
const indexable = new Set(INDEXABLE_BRIDGE_ROUTES.map((route) => route.slug));
export const isIndexableBridgeRoute = (slug: string) => indexable.has(slug);
export const wasIndexableBridgeRoute = (slug: string) => existing.has(slug);
export const getBridgeConnection = (slug: string) => BRIDGE_CONNECTIONS[slug];

export function addressDescription(network: BridgeNetwork) {
  if (network.type === 'SVM') return 'Solana wallet address and SPL token mint';
  if (network.type === 'MVM') return 'Sui wallet address and coin type';
  return 'EVM wallet address and network-specific token contract';
}

export function transferNotes(from: BridgeNetwork, to: BridgeNetwork): string[] {
  const notes: string[] = [];
  if (from.type === 'EVM' && to.type === 'EVM') {
    notes.push(`${from.name} and ${to.name} both use EVM addresses. The same 0x address can hold separate balances on each chain; a normal transfer on ${from.name} does not move assets to ${to.name}.`);
  } else {
    notes.push(`${from.name} uses ${addressDescription(from)}, while ${to.name} uses ${addressDescription(to)}. Check the destination wallet format separately instead of copying an address from a different network.`);
  }
  if (from.gas === to.gas) {
    notes.push(`Both networks use ${from.gas} for native gas, but those balances are separate. ${from.gas} held on ${to.name} does not automatically pay for a transaction on ${from.name}.`);
  } else {
    notes.push(`The native gas token changes from ${from.gas} on ${from.name} to ${to.gas} on ${to.name}. Receiving a stablecoin or wrapped token does not necessarily provide ${to.gas} for your next transaction.`);
  }
  notes.push(`Check the source transaction on the ${from.name} explorer and the destination receipt on the ${to.name} explorer. A source confirmation alone is not proof that the destination transfer has completed.`);
  return notes;
}
