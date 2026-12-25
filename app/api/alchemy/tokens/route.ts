import { NextRequest, NextResponse } from 'next/server';

import { hasAllowedOrigin, rateAllowed, readSmallJson } from '../../../lib/server/request-guard';

export const runtime = 'nodejs';

const NETWORKS = [
  'eth-mainnet',
  'bnb-mainnet',
  'polygon-mainnet',
  'arb-mainnet',
  'base-mainnet',
  'opt-mainnet',
  'avax-mainnet'
] as const;

const NETWORK_CHAIN_IDS: Record<string, number> = {
  'eth-mainnet': 1,
  'bnb-mainnet': 56,
  'polygon-mainnet': 137,
  'matic-mainnet': 137,
  'arb-mainnet': 42161,
  'base-mainnet': 8453,
  'opt-mainnet': 10,
  'avax-mainnet': 43114,
};

function isValidAddress(address: string) {
  return /^0x[a-fA-F0-9]{40}$/.test(address.trim());
}

function rawToNumber(raw: string, decimals: number) {
  try {
    const value = raw?.startsWith('0x')
      ? BigInt(raw)
      : BigInt(raw || '0');

    const d = Math.max(0, Math.min(36, Number(decimals) || 0));
    const base = 10n ** BigInt(d);

    const whole = value / base;
    const fraction = value % base;

    if (fraction === 0n) return Number(whole);

    const text = fraction
      .toString()
      .padStart(d, '0')
      .replace(/0+$/, '');

    const n = Number(`${whole.toString()}.${text}`);

    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export async function POST(request: NextRequest) {
  if (!hasAllowedOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  if (!await rateAllowed(request, 'scan', 30, 3600)) {
    return NextResponse.json(
      {
        error:
          "You've reached the hourly scan limit. Please try again later."
      },
      {
        status: 429,
        headers: { 'Retry-After': '3600' }
      }
    );
  }

  const apiKey = process.env.ALCHEMY_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: 'Wallet scanning is temporarily unavailable.', category: 'service_unavailable' },
      { status: 500 }
    );
  }

  let body: { address?: string };

  try {
    body = await readSmallJson(request, 1500) as { address?: string };
    if (!body || typeof body !== "object") throw new Error("Invalid body");
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body' },
      { status: 400 }
    );
  }

  const address =
    typeof body.address === 'string'
      ? body.address.trim()
      : '';

  if (!isValidAddress(address)) {
    return NextResponse.json(
      { error: 'Invalid wallet address' },
      { status: 400 }
    );
  }

  // Keep the provider cursor server-side. All pages share the original deadline.
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20000)]);
  const seen = new Set<string>();
  const failed = new Set<string>();
  const balances = new Map<string, any>();
  let pageKey = '';
  let moreResults = true;
  while (!signal.aborted) {
    try {
      const response = await fetch(
        `https://api.g.alchemy.com/data/v1/${apiKey}/assets/tokens/by-address`,
        {
          method: 'POST', headers: { 'content-type': 'application/json' },
          cache: 'no-store', signal,
          body: JSON.stringify({
            addresses: [{ address, networks: [...NETWORKS] }],
            withMetadata: true, withPrices: true, includeNativeTokens: true,
            includeErc20Tokens: true, ...(pageKey ? {pageKey} : {}),
          }),
        }
      );
      if (!response.ok) {
        if (pageKey) break;
        const limited = response.status === 429;
        return NextResponse.json({
          error: limited ? 'The wallet service is busy. Please try again shortly.' : 'Unable to load wallet data right now. Please try again.',
          category: limited ? 'rate_limited' : 'provider_error',
        }, { status: limited ? 429 : 502, headers: { 'Cache-Control': 'no-store' } });
      }
      const data = await response.json();
      if (!Array.isArray(data?.data?.tokens)) throw new Error('Invalid page');
      if (Array.isArray(data?.error?.partialErrors)) {
        for (const error of data.error.partialErrors) failed.add(String(error?.network || 'unknown'));
      }
      for (const token of data.data.tokens) {
        if (!token?.network) { failed.add('unknown'); continue; }
        const chain = NETWORK_CHAIN_IDS[token.network] ?? token.network;
        const key = String(chain) + ':' + String(token.tokenAddress || 'native').toLowerCase();
        balances.set(key, token);
      }
      const next = data.data.pageKey;
      if (next == null || next === '') { moreResults = false; break; }
      if (typeof next !== 'string' || seen.has(next)) break;
      seen.add(next);
      pageKey = next;
    } catch {
      if (pageKey) break;
      return NextResponse.json({
        error: signal.aborted ? 'The wallet service did not respond in time. Please try again.' : 'The wallet service returned an incomplete response. Please try again.',
        category: signal.aborted ? 'timeout' : 'provider_error',
      }, {status: signal.aborted ? 504 : 502, headers: {'Cache-Control':'no-store'}});
    }
  }
  const failedNetworks = [...failed];
  const source = [...balances.values()];

  // IMPORTANT:
  // Every token with a positive wallet balance is returned.
  // Dust Sweeper does not decide what "dust" means.
  const tokens = source
    .map((token: any) => {
      const meta = token?.tokenMetadata || {};

      const decimals = Number(meta.decimals ?? 18);

      const balance = rawToNumber(
        token?.tokenBalance || '0x0',
        decimals
      );

      const priceUsd = Number(
        token?.tokenPrices?.find(
          (p: any) =>
            String(p?.currency).toLowerCase() === 'usd'
        )?.value ?? 0
      );

      const safePriceUsd =
        Number.isFinite(priceUsd) && priceUsd > 0
          ? priceUsd
          : 0;

      const valueUsd = balance * safePriceUsd;

      return {
        network: token?.network || 'unknown',
        chainId:
          NETWORK_CHAIN_IDS[token?.network] ?? null,
        tokenAddress: token?.tokenAddress || null,
        symbol:
          meta.symbol ||
          (token?.tokenAddress ? 'TOKEN' : 'NATIVE'),
        name:
          meta.name ||
          meta.symbol ||
          'Unknown token',
        logo: meta.logo || null,
        decimals,
        rawBalance: String(
          token?.tokenBalance || '0x0'
        ),
        balance,
        priceUsd: safePriceUsd,
        priceAvailable: safePriceUsd > 0,
        valueUsd:
          Number.isFinite(valueUsd) ? valueUsd : 0
      };
    })
    .filter((token: any) => token.balance > 0)
    .sort(
      (a: any, b: any) =>
        b.valueUsd - a.valueUsd
    );

  // Value only includes assets for which Alchemy returned
  // a usable USD price.
  const pricedTokens = tokens.filter(
    (token: any) =>
      token.priceAvailable && token.valueUsd > 0
  );

  const unpricedTokens = tokens.filter(
    (token: any) => !token.priceAvailable
  );

  const pricedValue = pricedTokens.reduce(
    (sum: number, token: any) =>
      sum + Number(token.valueUsd || 0),
    0
  );

  return NextResponse.json({
    address,
    tokens,

    // Kept for compatibility with the existing frontend.
    totalValue: pricedValue,

    // Explicit name for the value we can actually price.
    pricedValue,

    // Tokens with balance > 0 but no reliable USD price.
    unpricedTokens: unpricedTokens.length,

    networks: NETWORKS,
    failedNetworks,
    partial: failedNetworks.length > 0 || moreResults,
    moreResults,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
