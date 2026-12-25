'use client';

import React, { useMemo, useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import WidgetMonitor from './components/WidgetMonitor';
import FinderIntro from './components/FinderIntro';
import { visibleAssets, displayAssetAmount } from './lib/finder-ux';
import { failureCategory, simulationText, type WidgetFeature, type WidgetState } from './lib/widget-tracker';
import { type PreflightState, checkInitialQuote } from './lib/preflight';
import { recoveryAmounts, scanBuckets } from './lib/recovery-math';
import { COMMISSION_WALLET, DENIED_EXCHANGES, NATIVE_ADDRESS, RECOVERY_FEE, RECOVERY_INTEGRATOR, RECOVERY_SLIPPAGE, RECOVERY_MAX_PRICE_IMPACT } from './lib/lifi-config';
import { getBrowserLanguage, trackDustEvent } from './lib/dust-analytics';
import WalletWaitSheet from './components/WalletWaitSheet';
import { HANDOFF_ASSET_RE, assetHandoffKey, buildWalletConfig, walletHandoffUrl } from './lib/wallet-env';

const WALLET_CONFIG = buildWalletConfig();

const LiFiWidget = dynamic(() => import('@lifi/widget').then((module) => module.LiFiWidget), { ssr: false, loading: () => <div role="status" className="p-8 text-center text-sm text-gray-300">Loading recovery tools...<p className="mt-2 text-gray-400">Your wallet is not connected automatically.</p></div> });

/** Matching inline SVGs: no icon package, external request or extra dependency. */
function ToolIcon({ name }: { name: string }) {
  const icons: Record<string, React.ReactNode> = {
    finder: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5M10.5 7.5v6M7.5 10.5h6" /></>,
    alchemy: <><rect x="3" y="5" width="18" height="15" rx="3" /><path d="M3 8h18M21 12h-5a2 2 0 0 0 0 4h5M6 5V3h12v2" /><circle cx="16.5" cy="14" r=".65" fill="currentColor" stroke="none" /></>,
    bridge: <><path d="M2 17h20M5 7v14M19 7v14M5 9c4 5 10 5 14 0M9 12v5M15 12v5M2 10l3-1M19 9l3 1" /></>,
    swap: <><path d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4" /></>,
    safety: <><path d="m12 3 8 3v6c0 4.5-3.5 7.5-8 9-4.5-1.5-8-4.5-8-9V6l8-3Z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  };
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className="h-[26px] w-[26px]">
      {icons[name] ?? icons.finder}
    </svg>
  );
}

// --- SUA CARTEIRA PARA RECEBIMENTO DE COMISSÕES / PAGAMENTO ---
const MY_WALLET = COMMISSION_WALLET;

// Polygon USDC (6 decimals)
const POLYGON_USDC = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174';

type NativeTokenInfo = { name: string; symbol: string };

const NATIVE_BY_CHAIN_ID: Record<string, NativeTokenInfo> = {
  '1': { name: 'Ethereum', symbol: 'ETH' },
  '10': { name: 'Ethereum', symbol: 'ETH' },
  '25': { name: 'Cronos', symbol: 'CRO' },
  '56': { name: 'BNB', symbol: 'BNB' },
  '100': { name: 'Gnosis', symbol: 'xDAI' },
  '137': { name: 'Polygon', symbol: 'POL' },
  '250': { name: 'Fantom', symbol: 'FTM' },
  '324': { name: 'Ethereum', symbol: 'ETH' },
  '1088': { name: 'Metis', symbol: 'METIS' },
  '1101': { name: 'Polygon zkEVM', symbol: 'ETH' },
  '1284': { name: 'Moonbeam', symbol: 'GLMR' },
  '1285': { name: 'Moonriver', symbol: 'MOVR' },
  '42161': { name: 'Ethereum', symbol: 'ETH' },
  '42220': { name: 'Celo', symbol: 'CELO' },
  '43114': { name: 'Avalanche', symbol: 'AVAX' },
  '59144': { name: 'Ethereum', symbol: 'ETH' },
  '81457': { name: 'Blast', symbol: 'ETH' },
  '8453': { name: 'Ethereum', symbol: 'ETH' },
  '11155111': { name: 'Ethereum', symbol: 'ETH' },
  '534352': { name: 'Ethereum', symbol: 'ETH' },
  '7777777': { name: 'Zora', symbol: 'ETH' },
};

const NATIVE_BY_NETWORK: Record<string, NativeTokenInfo> = {
  ethereum: { name: 'Ethereum', symbol: 'ETH' },
  eth: { name: 'Ethereum', symbol: 'ETH' },
  mainnet: { name: 'Ethereum', symbol: 'ETH' },

  bsc: { name: 'BNB', symbol: 'BNB' },
  bnb: { name: 'BNB', symbol: 'BNB' },
  bnbchain: { name: 'BNB', symbol: 'BNB' },
  bnbsmartchain: { name: 'BNB', symbol: 'BNB' },
  bnbmainnet: { name: 'BNB', symbol: 'BNB' },
  binancesmartchainmainnet: { name: 'BNB', symbol: 'BNB' },
  binance: { name: 'BNB', symbol: 'BNB' },
  binancesmartchain: { name: 'BNB', symbol: 'BNB' },

  polygon: { name: 'Polygon', symbol: 'POL' },
  maticmainnet: { name: 'Polygon', symbol: 'POL' },
  matic: { name: 'Polygon', symbol: 'POL' },
  polygonpos: { name: 'Polygon', symbol: 'POL' },
  polygonmainnet: { name: 'Polygon', symbol: 'POL' },
  polygonposmainnet: { name: 'Polygon', symbol: 'POL' },

  arbitrum: { name: 'Ethereum', symbol: 'ETH' },
  arbitrumone: { name: 'Ethereum', symbol: 'ETH' },
  optimism: { name: 'Ethereum', symbol: 'ETH' },
  op: { name: 'Ethereum', symbol: 'ETH' },
  base: { name: 'Ethereum', symbol: 'ETH' },
  zksync: { name: 'Ethereum', symbol: 'ETH' },
  zksyncera: { name: 'Ethereum', symbol: 'ETH' },
  scroll: { name: 'Ethereum', symbol: 'ETH' },
  linea: { name: 'Ethereum', symbol: 'ETH' },
  blast: { name: 'Blast', symbol: 'ETH' },
  zora: { name: 'Zora', symbol: 'ETH' },

  avalanche: { name: 'Avalanche', symbol: 'AVAX' },
  avalanchecchain: { name: 'Avalanche', symbol: 'AVAX' },
  fantom: { name: 'Fantom', symbol: 'FTM' },
  cronos: { name: 'Cronos', symbol: 'CRO' },
  celo: { name: 'Celo', symbol: 'CELO' },
  gnosis: { name: 'Gnosis', symbol: 'xDAI' },
  xdai: { name: 'Gnosis', symbol: 'xDAI' },
  metis: { name: 'Metis', symbol: 'METIS' },
  moonbeam: { name: 'Moonbeam', symbol: 'GLMR' },
  moonriver: { name: 'Moonriver', symbol: 'MOVR' },
};

function normalizeNetworkKey(value: unknown) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function getTokenDisplay(token: any): NativeTokenInfo {
  const rawSymbol = String(
    token?.symbol ?? token?.tokenSymbol ?? token?.metadata?.symbol ?? ''
  ).trim();

  const rawName = String(
    token?.name ?? token?.tokenName ?? token?.metadata?.name ?? ''
  ).trim();

  const isUnknownName =
    !rawName ||
    rawName.toLowerCase() === 'unknown token' ||
    rawName.toLowerCase() === 'unknown' ||
    rawName.toUpperCase() === 'NATIVE';

  const rawAddress = String(token?.tokenAddress ?? token?.contractAddress ?? token?.address ?? '').trim();
  const normalizedAddress = rawAddress.toLowerCase();
  const isZeroAddress = !rawAddress || normalizedAddress === '0x0000000000000000000000000000000000000000' || normalizedAddress === '0x0000000000000000000000000000000000001010';
  const chainIdForDisplay = getTokenChainId(token);
  const isPolygonNativeMatic = chainIdForDisplay === '137' && rawSymbol.toUpperCase() === 'MATIC' && isZeroAddress;

  const isNative = isZeroAddress && (rawSymbol.toUpperCase() === 'NATIVE' || isPolygonNativeMatic || !rawSymbol);

  if (isNative) {
    const chainCandidates = [
      token?.chainId,
      token?.chain_id,
      token?.networkId,
      token?.network_id,
      token?.chain?.id,
      token?.network?.id,
      token?.network?.chainId,
      token?.metadata?.chainId,
    ]
      .filter((value) => value !== undefined && value !== null && String(value) !== '')
      .map((value) => String(value));

    for (const chainId of chainCandidates) {
      if (NATIVE_BY_CHAIN_ID[chainId]) return NATIVE_BY_CHAIN_ID[chainId];
    }

    const networkCandidates = [
      token?.network,
      token?.networkName,
      token?.chainName,
      token?.chain,
      token?.network?.name,
      token?.chain?.name,
      token?.metadata?.network,
    ];

    for (const candidate of networkCandidates) {
      if (typeof candidate !== 'string') continue;
      const networkKey = normalizeNetworkKey(candidate);
      if (NATIVE_BY_NETWORK[networkKey]) return NATIVE_BY_NETWORK[networkKey];
    }

    return {
      name: 'Native token',
      symbol: 'NATIVE',
    };
  }

  return {
    symbol: rawSymbol || 'UNKNOWN',
    name: isUnknownName ? (rawSymbol || 'Unknown token') : rawName,
  };
}

function getTokenChainId(token: any): string {
  const directCandidates = [
    token?.chainId,
    token?.chain_id,
    token?.networkId,
    token?.network_id,
    token?.chain?.id,
    token?.network?.id,
    token?.network?.chainId,
    token?.metadata?.chainId,
  ];

  for (const candidate of directCandidates) {
    if (candidate !== undefined && candidate !== null && String(candidate) !== '') return String(candidate);
  }

  const networkCandidates = [
    token?.network,
    token?.networkName,
    token?.chainName,
    token?.chain,
    token?.network?.name,
    token?.chain?.name,
    token?.metadata?.network,
  ];

  for (const candidate of networkCandidates) {
    if (typeof candidate !== 'string') continue;
    const key = normalizeNetworkKey(candidate);
    const mapping: Record<string, string> = {
      ethereum: '1', eth: '1', mainnet: '1',
      bsc: '56', bnb: '56', bnbchain: '56', bnbsmartchain: '56', bnbmainnet: '56', binance: '56', binancesmartchain: '56', binancesmartchainmainnet: '56',
      polygon: '137', matic: '137', maticmainnet: '137', polygonpos: '137', polygonmainnet: '137', polygonposmainnet: '137',
      arbitrum: '42161', arbitrumone: '42161',
      optimism: '10', op: '10',
      base: '8453',
      avalanche: '43114', avalanchecchain: '43114',
      fantom: '250', cronos: '25', celo: '42220', gnosis: '100', xdai: '100',
      metis: '1088', moonbeam: '1284', moonriver: '1285',
      zksync: '324', zksyncera: '324', scroll: '534352', linea: '59144', blast: '81457', zora: '7777777',
    };
    if (mapping[key]) return mapping[key];
  }

  return '';
}

function getTokenAddress(token: any): string {
  const raw = String(token?.tokenAddress ?? token?.contractAddress ?? token?.address ?? '').trim();
  // Contract addresses, not user-controlled token symbols, determine native currency.
  return isNativeTokenAddress(raw) ? NATIVE_ADDRESS : raw;
}

function getTokenBalanceNumber(token: any): number {
  const candidates = [
    token?.balance,
    token?.tokenBalance,
    token?.amount,
    token?.quantity,
    token?.balanceFormatted,
  ];

  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null || candidate === '') continue;
    const value = Number(candidate);
    if (Number.isFinite(value)) return value;
  }

  return 0;
}

function hasPositiveWalletBalance(token: any): boolean {
  return getTokenBalanceNumber(token) > 0;
}

function isNativeTokenAddress(address: string): boolean {
  const a = String(address || '').toLowerCase();
  return !a ||
    a === '0x0000000000000000000000000000000000000000' ||
    a === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' ||
    a === '0x0000000000000000000000000000000000001010';
}

function getNetworkDisplay(token: any): string {
  const chainId = getTokenChainId(token);
  const byId: Record<string, string> = {
    '1': 'Ethereum', '10': 'Optimism', '25': 'Cronos', '56': 'BNB Chain', '100': 'Gnosis',
    '137': 'Polygon', '250': 'Fantom', '324': 'zkSync Era', '1088': 'Metis', '1101': 'Polygon zkEVM',
    '1284': 'Moonbeam', '1285': 'Moonriver', '42161': 'Arbitrum', '42220': 'Celo', '43114': 'Avalanche',
    '59144': 'Linea', '81457': 'Blast', '8453': 'Base', '534352': 'Scroll', '7777777': 'Zora',
  };
  if (byId[chainId]) return byId[chainId];
  if (typeof token?.network === 'string') return token.network;
  return token?.network?.name || token?.chainName || (chainId ? `Chain ${chainId}` : 'Unknown network');
}

function isValidAddress(addr: string) {
  return /^0x[a-fA-F0-9]{40}$/.test(addr.trim());
}

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function getPricedAssetsValue(tokens: any[]): number {
  return tokens.reduce((sum: number, token: any) => {
    const price = Number(token?.priceUsd || 0);
    const value = Number(token?.valueUsd || 0);
    return sum + (Number.isFinite(price) && price > 0 && Number.isFinite(value) ? value : 0);
  }, 0);
}

function getUnpricedAssetsCount(tokens: any[]): number {
  return tokens.filter((token: any) => Number(token?.priceUsd || 0) <= 0).length;
}

function formatUsd(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return '0.00';
  const abs = Math.abs(n);
  const decimals = abs >= 1 ? 2 : abs >= 0.01 ? 4 : abs >= 0.0001 ? 6 : 12;
  const fixed = n.toFixed(decimals);
  const trimmed = fixed.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1');
  const [whole, fraction] = trimmed.split('.');
  const normalizedFraction = fraction ? fraction.padEnd(2, '0') : '00';
  return `${whole}.${normalizedFraction}`;
}


// Display aliases only. Routing still receives the original token and chain ID.
function finderNetwork(token: any) {
  const name = getNetworkDisplay(token);
  const aliases: Record<string, string> = {
    'bnb chain': 'BNB Smart Chain', 'bnb-mainnet': 'BNB Smart Chain',
    'matic-mainnet': 'Polygon', 'eth-mainnet': 'Ethereum', 'base-mainnet': 'Base',
    'arb-mainnet': 'Arbitrum', 'opt-mainnet': 'Optimism', 'avax-mainnet': 'Avalanche',
  };
  return aliases[String(name).toLowerCase()] || String(name);
}

function summaryUsd(value: number) {
  return value > 0 && value < 0.01 ? '<$0.01' :
    value.toLocaleString('en-US', {style:'currency', currency:'USD'});
}

function NetworkMark({name}: {name:string}) {
  const marks: Record<string, [string, React.ReactNode]> = {
    'BNB Smart Chain': ['#f6b60b', <path key="bnb" d="M16 4l7 7-3 3-4-4-4 4-3-3zM4 16l3-3 3 3-3 3zm18 0 3-3 3 3-3 3zm-9 0 3-3 3 3-3 3zm-4 5 3-3 4 4 4-4 3 3-7 7z"/>],
    Polygon: ['#8247ed', <path key="pol" d="M15 14l-5-3-5 3v6l5 3 12-7 M17 20l5 3 5-3v-6l-5-3-12 7" transform="translate(0 -1)" fill="none" stroke="white" strokeWidth="2.3" strokeLinejoin="round"/>],
    Base: ['#185aff', <path key="base" d="M5 15a11 11 0 1 1 0 2h13v-2z"/>],
    Ethereum: ['#627eea', <path key="eth" d="M16 3l8 13-8 4-8-4zm0 19 8-4-8 11-8-11z"/>],
    Avalanche: ['#e84142', <path key="avax" d="M5 24 16 5l3 6-7 13zm11 0 5-9 6 9z"/>],
    Optimism: ['#ff0420','OP'], Arbitrum: ['#23578c','ARB'],
  };
  const [color,mark] = marks[name] ?? ['#584082',name.slice(0,2).toUpperCase()];
  return <svg aria-hidden="true" viewBox="0 0 32 32" className="size-8 shrink-0" fill="white">
    <circle cx="16" cy="16" r="16" fill={color}/>
    {typeof mark === 'string' ? <text x="16" y="20" fontSize="11" textAnchor="middle">{mark}</text> : mark}
  </svg>;
}

function ValueWave() {
  return <svg aria-hidden="true" viewBox="0 0 180 84" preserveAspectRatio="none" className="h-20 min-w-0 flex-1 text-fuchsia-300 [mask-image:linear-gradient(90deg,transparent,#000_55%,transparent)]">
    {Array.from({length:11}, (_,i) => <path key={i} d={`M0 ${5+i*7} C80 ${10+i*6} 90 ${73-i*6} 180 42`} fill="none" stroke="currentColor" opacity={0.3+i*.06} strokeDasharray="1 4" strokeLinecap="round"/>)}
  </svg>;
}

function AnimatedAmount({value}: {value:number}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || value < .01 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = performance.now();
    let frame = 0;
    function draw(now:number) {
      const t = Math.max(0,Math.min(1,(now-start)/550));
      if (el) el.textContent = summaryUsd(value * (1-(1-t)**3));
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <><span className="sr-only">{summaryUsd(value)}</span><span aria-hidden="true" ref={ref}>{summaryUsd(value)}</span></>;
}

function riskReason(token: any, result: any): string {
  if (isNativeTokenAddress(getTokenAddress(token))) return '';
  const yes = (v: unknown) => /^(1|true|yes)$/i.test(String(v).trim());
  if (yes(result?.isHoneypot)) return 'Possible honeypot';
  if (yes(result?.isBlacklisted)) return 'Blacklist functionality reported';
  if (yes(result?.hiddenOwner)) return 'Hidden owner reported';
  if (Number(result?.buyTax) >= 20 || Number(result?.sellTax) >= 20) return 'High token tax reported';
  const {name,symbol} = getTokenDisplay(token);
  if (/(?:https?:\/\/|www\.|t\.me\/|telegram\s*@|\b[\w-]+\.(?:cfd|click|claim|top|xyz|site|vip|website)\b)/i.test(name+' '+symbol)) {
    return 'Possible spam. Do not follow links in token names.';
  }
  return '';
}

const EMPTY_WIDGET_STATE: WidgetState = { status: 'idle', message: '', busy: false };

export default function AppPortal() {
  const [activeTab, setActiveTab] = useState('finder');

  // Finder
  const [scanStep, setScanStep] = useState<'initial' | 'scanning' | 'result'>('initial');
  const [userAddressInput, setUserAddressInput] = useState('');
  const [foundBalance, setFoundBalance] = useState('0.00');
  const [foundTokens, setFoundTokens] = useState<any[]>([]);
  const [refreshingFinderBalances, setRefreshingFinderBalances] = useState(false);
  const [tokenRiskChecks, setTokenRiskChecks] = useState<Record<string, { status: 'loading' | 'success' | 'empty' | 'error'; result?: any }>>({});
  const tokenRiskKey = (token: any) => `${String(getTokenChainId(token) || '')}:${String(getTokenAddress(token) || '').toLowerCase()}`;

  const [portfolioTokens, setPortfolioTokens] = useState<any[]>([]);
  const [portfolioTotal, setPortfolioTotal] = useState('0.00');
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [portfolioAddress, setPortfolioAddress] = useState('');
  const [portfolioResultAddress, setPortfolioResultAddress] = useState('');
  const [portfolioError, setPortfolioError] = useState('');
  const [selectedRecoveryToken, setSelectedRecoveryToken] = useState<any | null>(null);
  const [isWalletBrowser, setIsWalletBrowser] = useState(false);
  const walletHandoffScanStarted = useRef(false);
  const pendingHandoffAsset = useRef('');
  const [relayerOverride, setRelayerOverride] = useState<boolean | null>(null);
  // Mobile uses standard approval routes for wallet-signing compatibility; desktop keeps relayer routes.
  // The explicit override remains available and takes precedence on either device.
  const isMobileDevice = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  const relayerOn = relayerOverride ?? !isMobileDevice;
  const recoverySectionRef = useRef<HTMLDivElement | null>(null);
  const [routePreflight, setRoutePreflight] = useState<PreflightState>({ status: 'idle' });
  const [recoveryWidgetNonce, setRecoveryWidgetNonce] = useState(0);
  const [finderAddress, setFinderAddress] = useState('');
  const [scanError, setScanError] = useState('');
  const [scanWarning, setScanWarning] = useState('');
  const [portfolioWarning, setPortfolioWarning] = useState('');
  const [portfolioScanned, setPortfolioScanned] = useState(false);
  const [widgetEdited, setWidgetEdited] = useState(false);
  const [assetSearch, setAssetSearch] = useState('');
  const [assetNetwork, setAssetNetwork] = useState('all');
  const [assetFilter, setAssetFilter] = useState<'all' | 'priced' | 'unpriced'>('all');
  const [shareMessage, setShareMessage] = useState('');
  const [toolReady, setToolReady] = useState(false);
  const [safetyAcknowledged, setSafetyAcknowledged] = useState(false);
  const [widgetStates, setWidgetStates] = useState<Record<WidgetFeature, WidgetState>>({
    finder: EMPTY_WIDGET_STATE, swap: EMPTY_WIDGET_STATE, bridge: EMPTY_WIDGET_STATE, safety: EMPTY_WIDGET_STATE,
  });
  const scanInFlight = useRef(false);
  const lastOpened = useRef('');
  const assetListRef = useRef<HTMLDivElement | null>(null);
  const analyticsBuckets = useMemo(() => scanBuckets(foundTokens), [foundTokens]);
  const executionBusy = Object.values(widgetStates).some(state => state.busy);
  const currentFeature: WidgetFeature = activeTab === 'swap' || activeTab === 'bridge' || activeTab === 'safety' ? activeTab : 'finder';
  const recoveryState = widgetStates.finder;
  const filteredAssets = useMemo(() => visibleAssets(foundTokens, {
    price: assetFilter, search: assetSearch, network: assetNetwork,
  }, finderNetwork, getTokenDisplay), [foundTokens, assetFilter, assetSearch, assetNetwork]);
  const [coverage, setCoverage] = useState<{networks:string[],failed:string[],partial:boolean}>({networks:[],failed:[],partial:false});
  function recordCoverage(result: any) {
    const names = (list: unknown) => Array.isArray(list) ? list.map(network => finderNetwork({network})) : [];
    setCoverage({networks:names(result.networks), failed:names(result.failedNetworks), partial:Boolean(result.moreResults)});
  }
  const [availability, setAvailability] = useState<Map<any,PreflightState['status']>>(() => new Map());
  // Availability is user-initiated. Opening a tab never requests a quote.
  const [lastCheck, setLastCheck] = useState<{token:any; message:string; target:'recover'|'unavailable'}|null>(null);
  useEffect(()=>{
    if (!lastCheck) return;
    const timer = window.setTimeout(()=>setLastCheck(null),8000);
    return ()=>window.clearTimeout(timer);
  },[lastCheck]);
  const requestRef = useRef<AbortController|null>(null);
  const nextCheck = useRef(0);
  const [waitSeconds, setWaitSeconds] = useState(0);
  useEffect(()=>{
    if (!waitSeconds) return;
    const timer = window.setTimeout(()=>setWaitSeconds(Math.max(0, Math.ceil((nextCheck.current-Date.now())/1000))),1000);
    return ()=>window.clearTimeout(timer);
  },[waitSeconds]);
  useEffect(()=>()=>{requestRef.current?.abort();requestRef.current=null;},[foundTokens]);
  async function checkAvailability(token:any) {
    if (requestRef.current || Date.now()<nextCheck.current || refreshingFinderBalances || executionBusy) return;
    if (riskReason(token,tokenRiskChecks[tokenRiskKey(token)]?.result)) return;
    const controller = new AbortController();
    requestRef.current = controller;
    const delay = (seconds:number) => {
      nextCheck.current = Date.now()+seconds*1000;
      setWaitSeconds(seconds);
    };
    delay(3);
    setLastCheck(null);
    setAvailability(prev=>new Map(prev).set(token,'checking'));
    try {
      const result:PreflightState = await checkInitialQuote({
        fromToken:getTokenAddress(token), chainId:getTokenChainId(token),
        fromAmount:recoveryAmounts(token).baseUnits, fromAddress:finderAddress,
      },AbortSignal.any([AbortSignal.timeout(18000),controller.signal])).catch(()=>({status:'error' as const}));
      if (controller.signal.aborted) return;
      const limited = result.category==='rate_limited';
      if (limited) delay(60);
      const found = result.status==='unchecked'||result.status==='quote';
      const target = found ? 'recover' : 'unavailable';
      const message = found ? 'Initial quote found.' : result.status==='no-route'
        ? 'No route found for this amount.' : limited ? 'Quote limit reached.' : 'Route could not be verified.';
      setLastCheck({token,target,message});
      // Keep the clicked row in place while its button shows the destination.
      await new Promise(resolve=>setTimeout(resolve,1600));
      if (!controller.signal.aborted) setAvailability(prev=>new Map(prev).set(token,result.status));
    } finally {
      if (requestRef.current===controller) requestRef.current=null;
    }
  }

  function unavailableStatus(status?:PreflightState['status']) {
    return status==='simulation-failed' || status==='no-route' || status==='error' || status==='incomplete';
  }
  function quoteFound(token:any) {
    const status=availability.get(token);
    return status==='unchecked' || status==='quote';
  }
  const finderWidget = useRef<HTMLDivElement|null>(null);
  // Some failures expose the detailed server message only in LI.FI's rendered
  // step. Inspect this widget alone, only after a generic execution failure.
  useEffect(()=>{
    const shell=finderWidget.current;
    if (!shell || activeTab!=='finder' || !selectedRecoveryToken ||
        recoveryState.status!=='failed' || !recoveryState.verifyWidgetError ||
        recoveryState.partial || !recoveryState.source) return;
    let finished=false;
    const inspect=()=>{
      if (finished) return;
      const text=shell.innerText || '';
      if (!/\[ServerError\][\s\S]{0,120}\b422\b/i.test(text) || !simulationText(text)) return;
      const detail=text.slice(text.search(/\[ServerError\]/i)).slice(0,500);
      if (failureCategory({message:detail})!=='simulation_failed') return;
      finished=true;
      handleWidgetState('finder',{...recoveryState,verifyWidgetError:false,simulationFailed:true,
        message:'LI.FI could not simulate this route. Review any existing approvals before retrying.'});
    };
    const observer=new MutationObserver(inspect);
    observer.observe(shell,{subtree:true,childList:true,characterData:true});
    inspect();
    return ()=>{finished=true; observer.disconnect();};
    // The listener is scoped to this specific failure and selected wallet asset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[activeTab,recoveryState,selectedRecoveryToken,finderAddress,foundTokens]);

  function handleWidgetState(feature:WidgetFeature, state:WidgetState) {
    const source=state.source;
    let display=state;
    // Only a failure reported during execution qualifies. The optional
    // browser preflight can fail for unrelated RPC or wallet reasons.
    if (feature==='finder' && selectedRecoveryToken && source && !state.partial &&
        (state.simulationFailed || state.status==='completed') &&
        (!source.wallet || source.wallet===finderAddress.toLowerCase()) &&
        /^0x[a-f0-9]{40}$/.test(source.token) && source.chainId) {
      const address=isNativeTokenAddress(source.token) ? NATIVE_ADDRESS : source.token;
      const affected=foundTokens.find(token=>tokenRiskKey(token)===source.chainId+':'+address.toLowerCase());
      if (affected) {
        setAvailability(previous=>{
          if (!state.simulationFailed && previous.get(affected)!=='simulation-failed') return previous;
          const next=new Map(previous);
          if (state.simulationFailed) next.set(affected,'simulation-failed');
          else next.delete(affected);
          return next;
        });
        if (state.simulationFailed) display={...state,message:state.message+
          ' '+getTokenDisplay(affected).symbol+' moved to Unavailable for this scan. Choose another asset to return to the list.'};
      }
    }
    setWidgetStates(current=>({...current,[feature]:display}));
  }
  const groups: Record<'recover'|'check'|'unavailable'|'flagged',any[]> = { recover:[],check:[],unavailable:[],flagged:[] };
  for (const token of filteredAssets) {
    if (riskReason(token,tokenRiskChecks[tokenRiskKey(token)]?.result)) groups.flagged.push(token);
    else if (!getTokenChainId(token) || unavailableStatus(availability.get(token))) groups.unavailable.push(token);
    else if (quoteFound(token) || Number(token.priceUsd)>0 || isNativeTokenAddress(getTokenAddress(token))) groups.recover.push(token);
    else groups.check.push(token);
  }
  // Preserve the value ordering within each tier. A displayed price is not a route.
  groups.unavailable.sort((a,b)=>Number(availability.get(b)==='simulation-failed')-Number(availability.get(a)==='simulation-failed'));
  groups.recover.sort((a,b)=>Number(quoteFound(b))-Number(quoteFound(a)));
  const categories = [
    ['recover','Recover','text-emerald-300 border-emerald-400/45 hover:bg-emerald-400/15','bg-emerald-400 border-emerald-200'],
    ['check','Check availability','text-orange-300 border-orange-400/45 hover:bg-orange-400/15','bg-orange-400 border-orange-200'],
    ['unavailable','Unavailable','text-gray-200 border-gray-400/45 hover:bg-gray-400/15','bg-gray-300 border-gray-100'],
    ['flagged','Suspicious','text-red-300 border-red-400/45 hover:bg-red-400/15','bg-red-400 border-red-200'],
  ] as const;
  const [category,setCategory] = useState<keyof typeof groups|null>(null);
  const currentCategory = category ?? categories.find(([key])=>groups[key].length)?.[0] ?? 'recover';
  const visibleFinderAssets = groups[currentCategory];
  const assetFilterKey = `${currentCategory}|${assetFilter}|${assetSearch}|${assetNetwork}`;
  const [assetLimitState, setAssetLimitState] = useState({ key: '', count: 8 });
  const assetLimit = assetLimitState.key === assetFilterKey ? assetLimitState.count : 8;
  const checking = [...availability.values()].some(status=>status==='checking');
  const pauseChecks = checking || waitSeconds>0 || refreshingFinderBalances || executionBusy;
  const finderNetworks = useMemo(() => [...new Set(foundTokens.map(finderNetwork))].sort(), [foundTokens]);
  const otherNetworks = coverage.networks.filter(name => !finderNetworks.includes(name));
  const [panel, setPanel] = useState<'closed'|'network'|'all'>('closed');
  const summary = useMemo(() => {
    const groups = new Map<string, {name:string; total:number; priced:number}>();
    let dust = 0, other = 0, priced = 0;
    for (const token of foundTokens) {
      const name = finderNetwork(token);
      const group = groups.get(name) ?? {name, total:0, priced:0};
      groups.set(name, group);
      const value = Number(token.valueUsd);
      if (!(Number(token.priceUsd)>0) || !Number.isFinite(value) || token.valueUsd == null) continue;
      group.total += value;
      group.priced++;
      priced++;
      if (value < 5) dust += value;
      else other += value;
    }
    return {dust, other, priced, networks: [...groups.values()].sort((a,b)=>b.total-a.total)};
  }, [foundTokens]);
  const unpricedCount = getUnpricedAssetsCount(foundTokens);
  const inlineNetwork = panel === 'network' && finderNetworks.includes(assetNetwork);
  function showAssets(network = 'all') {
    setLastCheck(null); setCategory(null);
    setAssetSearch('');
    setAssetFilter('all');
    setAssetNetwork(network);
    setPanel(network === 'all' ? 'all' : 'network');
    if (network === 'all') requestAnimationFrame(() => {
      assetListRef.current?.focus({preventScroll:true});
      assetListRef.current?.scrollIntoView({block:'start', behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto':'smooth'});
    });
  }

  // Detect wallet in-app browsers so mobile users see launch buttons in Chrome,
  // but see the LI.FI widget after the same site opens inside their wallet.
  useEffect(() => {
    const userAgent = navigator.userAgent || '';
    const provider = (window as any).ethereum;
    const providers = Array.isArray(provider?.providers) ? provider.providers : [provider];
    const walletUserAgent = /MetaMask|TrustWallet|CoinbaseWallet|Coinbase Wallet|Rainbow|UniswapWallet|OKX/i.test(userAgent);
    const injectedWallet = providers.some((item: any) => Boolean(
      item?.isMetaMask || item?.isTrust || item?.isCoinbaseWallet || item?.isRainbow || item?.isOkxWallet
    ));
    setIsWalletBrowser(walletUserAgent || injectedWallet);
  }, []);

  // Check security indicators per contract independently of token pricing.
  useEffect(() => {
    let cancelled = false;
    const checkTokens = async () => {
      const candidates = foundTokens.filter((token: any) => {
        const address = String(getTokenAddress(token) || '');
        const chainId = String(getTokenChainId(token) || '');
        return !isNativeTokenAddress(address) && /^0x[a-fA-F0-9]{40}$/.test(address) && Boolean(chainId);
      });
      for (const token of candidates) {
        if (cancelled) return;
        const key = tokenRiskKey(token);
        if (tokenRiskChecks[key] && tokenRiskChecks[key].status !== 'loading') continue;
        const address = String(getTokenAddress(token));
        const chainId = String(getTokenChainId(token));
        setTokenRiskChecks((prev) => ({ ...prev, [key]: { status: 'loading' } }));
        try {
          const response = await fetch(`/api/token-security?chainId=${encodeURIComponent(chainId)}&address=${encodeURIComponent(address)}`, { cache: 'no-store' });
          if (!response.ok) throw new Error('Security lookup unavailable');
          const payload = await response.json();
          if (cancelled) return;
          setTokenRiskChecks((prev) => ({
            ...prev,
            [key]: payload?.status === 'success' && payload?.result
              ? { status: 'success', result: payload.result }
              : { status: 'empty' },
          }));
        } catch {
          if (!cancelled) setTokenRiskChecks((prev) => ({ ...prev, [key]: { status: 'error' } }));
        }
      }
    };
    if (foundTokens.length) void checkTokens();
    return () => { cancelled = true; };
  // tokenRiskChecks intentionally omitted: do not restart the scan when a check result updates.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foundTokens]);


  // Scam Detector
  const [tokenToScan, setTokenToScan] = useState('');
  const [safetyStep, setSafetyStep] = useState<'initial' | 'scanning' | 'result'>('initial');
  const [safetyResult, setSafetyResult] = useState<any>(null);
  const [safetyError, setSafetyError] = useState('');

  useEffect(() => {
    const readTool = () => {
      const tool = new URLSearchParams(window.location.search).get('tool');
      const allowed: Record<string, string> = { finder: 'finder', wallet: 'alchemy', alchemy: 'alchemy', bridge: 'bridge', swap: 'swap', safety: 'safety', 'scam-scan': 'safety' };
      if (tool && allowed[tool]) setActiveTab(allowed[tool]);
    };
    readTool(); setToolReady(true);
  }, []);

  useEffect(() => {
    if (!toolReady || lastOpened.current === activeTab) return;
    lastOpened.current = activeTab;
    const event = ({ finder: 'finder_opened', alchemy: 'wallet_opened', bridge: 'bridge_opened', swap: 'swap_opened', safety: 'scam_scan_opened' } as Record<string, string>)[activeTab];
    trackDustEvent(event, { feature: activeTab === 'alchemy' ? 'wallet' : activeTab, language: getBrowserLanguage() });
  }, [activeTab, toolReady]);

  useEffect(() => {
    if (!executionBusy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [executionBusy]);

  const selectTool = (tab: string) => {
    if (executionBusy) return;
    if (tab !== 'finder') setLastCheck(null);
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set('tool', tab === 'alchemy' ? 'wallet' : tab);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  };

  // --- GOPLUS TOKEN DATA (MULTICHAIN) ---
  const checkTokenSafety = async (contract: string) => {
    const normalizedContract = contract.trim().toLowerCase();
    const chainsToCheck = [
      { id: '56', name: 'BNB Chain' },
      { id: '137', name: 'Polygon' },
      { id: '1', name: 'Ethereum' },
      { id: '42161', name: 'Arbitrum' },
      { id: '10', name: 'Optimism' },
      { id: '8453', name: 'Base' },
    ];

    const responses = await Promise.all(
      chainsToCheck.map(async (chain) => {
        try {
          const response = await fetch(
            `https://api.gopluslabs.io/api/v1/token_security/${chain.id}?contract_addresses=${normalizedContract}`,
            { cache: 'no-store', signal: AbortSignal.timeout(12000) }
          );

          if (!response.ok) {
            return { chain, status: 'error' as const };
          }

          const data = await response.json().catch(() => null);
          const securityData = data?.result?.[normalizedContract];

          if (!securityData || typeof securityData !== 'object') {
            return { chain, status: 'empty' as const };
          }

          return { chain, status: 'success' as const, securityData };
        } catch {
          return { chain, status: 'error' as const };
        }
      })
    );

    const matches = responses.filter((item) => item.status === 'success') as Array<{
      chain: { id: string; name: string };
      status: 'success';
      securityData: Record<string, any>;
    }>;

    const failedNetworks = responses
      .filter((item) => item.status === 'error')
      .map((item) => item.chain.name);

    if (!matches.length) {
      if (failedNetworks.length > 0) {
        return {
          status: 'error',
          failedNetworks,
          checkedNetworks: chainsToCheck.map((chain) => chain.name),
        };
      }

      return {
        status: 'empty',
        failedNetworks: [],
        checkedNetworks: chainsToCheck.map((chain) => chain.name),
      };
    }

    const primary = matches[0];
    const securityData = primary.securityData;
    const networksFound = matches.map((item) => item.chain);

    return {
      status: 'success',
      isHoneypot: securityData.is_honeypot,
      buyTax: securityData.buy_tax,
      sellTax: securityData.sell_tax,
      isMintable: securityData.is_mintable,
      isProxy: securityData.is_proxy,
      isOpenSource: securityData.is_open_source,
      isBlacklisted: securityData.is_blacklisted,
      canTakeBackOwnership: securityData.can_take_back_ownership,
      hiddenOwner: securityData.hidden_owner,
      transferPausable: securityData.transfer_pausable,
      tradingCooldown: securityData.trading_cooldown,
      selfDestruct: securityData.selfdestruct,
      holderCount: securityData.holder_count,
      tokenName: securityData.token_name,
      tokenSymbol: securityData.token_symbol,
      detectedChain: primary.chain.id,
      detectedNetwork: primary.chain.name,
      networksFound,
      failedNetworks,
    };
  };

  const handleSafetyScan = async () => {
    const normalized = tokenToScan.trim();

    if (!isValidAddress(normalized)) {
      setSafetyError('Enter a valid 0x contract address.');
      setSafetyResult(null);
      setSafetyStep('initial');
      return;
    }

    setSafetyError('');
    setSafetyAcknowledged(false);
    trackDustEvent('scam_scan_started', { feature: 'safety', language: getBrowserLanguage() });
    setSafetyResult(null);
    setSafetyStep('scanning');

    const result = await checkTokenSafety(normalized);

    if (result?.status === 'error') {
      trackDustEvent('scam_scan_failed', { feature: 'safety', error_category: 'provider_error' });
      setSafetyError(
        `GoPlus could not verify this contract right now. Some network requests failed: ${result.failedNetworks.join(', ')}. Please try again later.`
      );
      setSafetyStep('initial');
      return;
    }

    if (result?.status === 'empty') {
      trackDustEvent('scam_scan_completed', { feature: 'safety', result: 'no_data' });
      setSafetyError(
        'No GoPlus data was returned for this address on the checked networks. This does not mean the token is safe or unsafe.'
      );
      setSafetyStep('initial');
      return;
    }

    trackDustEvent('scam_scan_completed', { feature: 'safety', result: 'data_returned', chain_id: String(result.detectedChain || '') });
    setSafetyResult(result);
    setSafetyStep('result');
  };

  const fetchRealBalances = async (address: string) => {
    try {
      const response = await fetch('/api/alchemy/tokens', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address }), signal: AbortSignal.timeout(25000),
      });
      const data = await response.json();
      if (!response.ok) return { error: data?.error || 'Unable to scan the wallet right now.', category: data?.category || (response.status === 429 ? 'rate_limited' : 'provider_error') };
      return data;
    } catch (error) {
      return { error: 'The scan could not finish. Please check your connection and try again.', category: error instanceof Error && /timeout|abort/i.test(error.name) ? 'timeout' : 'network_error' };
    }
  };

  const scanWarningText = (result: any) => {
    const failed = Array.isArray(result?.failedNetworks) ? result.failedNetworks : [];
    if (failed.length) return `Some networks could not be checked (${failed.join(', ')}). The results below are incomplete; scan again later.`;
    if (result?.moreResults) return 'The provider returned a partial set of assets. These results may not include all balances.';
    return '';
  };

  const handleScan = async (addressOverride?: string) => {
    if (scanInFlight.current || executionBusy) return;
    const address = (addressOverride ?? userAddressInput).trim();
    if (!isValidAddress(address)) { setScanError('Enter a valid public EVM wallet address starting with 0x.'); return; }
    scanInFlight.current = true;
    setScanError(''); setScanWarning(''); setScanStep('scanning');
    trackDustEvent('wallet_scan_started', { feature: 'finder', language: getBrowserLanguage() });
    // Existing Google Ads conversion is unchanged: this is a scan start, not revenue.
    const gtag = (window as any).gtag;
    if (typeof gtag === 'function') gtag('event', 'conversion', { send_to: 'AW-10796225601/yRUoCOahioodEMGohZwo' });
    try {
      const result = await fetchRealBalances(address);
      if (result?.error) {
        trackDustEvent('wallet_scan_failed', { feature: 'finder', error_category: result.category || 'provider_error' });
        setScanError(result.error); setScanStep('initial'); return;
      }
      const assets = Array.isArray(result.tokens) ? result.tokens.filter(hasPositiveWalletBalance) : [];
      const buckets = scanBuckets(assets);
      trackDustEvent('wallet_scan_completed', { feature: 'finder', language: getBrowserLanguage(), ...buckets,
        result: assets.length ? 'assets_found' : 'no_assets', partial_results: Boolean(result.partial),
        failed_network_count: result.failedNetworks?.length || 0,
      });
      if (assets.length) trackDustEvent('wallet_assets_found', { feature: 'finder', ...buckets });
      recordCoverage(result); setAvailability(new Map()); setFoundTokens(assets); setFoundBalance(formatUsd(getPricedAssetsValue(assets)));
      setLastCheck(null); setCategory(null); setPanel('closed'); setFinderAddress(address); setAssetFilter('all'); setAssetSearch(''); setAssetNetwork('all'); setScanWarning(scanWarningText(result));
      setSelectedRecoveryToken(null); setWidgetEdited(false); setScanStep('result');
    } finally { scanInFlight.current = false; }
  };

  // Restore the public wallet address from the wallet deep link and scan
  // automatically inside the wallet browser, so the user does not need to
  // manually repeat the scan performed in Chrome.
  useEffect(() => {
    if (!isWalletBrowser || walletHandoffScanStarted.current) return;
    const params = new URLSearchParams(window.location.search);
    const handoffAddress = params.get('wallet');
    if (!handoffAddress || !isValidAddress(handoffAddress)) return;
    walletHandoffScanStarted.current = true;
    setUserAddressInput(handoffAddress);
    params.delete('wallet');
    const handoffAsset = (params.get('asset') || '').toLowerCase();
    if (HANDOFF_ASSET_RE.test(handoffAsset)) pendingHandoffAsset.current = handoffAsset;
    params.delete('asset');
    const remainingQuery = params.toString();
    const cleanUrl = window.location.pathname + (remainingQuery ? `?${remainingQuery}` : '') + window.location.hash;
    window.history.replaceState({}, '', cleanUrl);
    void handleScan(handoffAddress);
  }, [isWalletBrowser]);

  const canLeaveRecovery = () => {
    if (executionBusy) return false;
    return !recoveryState.partial || window.confirm('Some transfer steps may already have completed. Review their status in LI.FI first. Leave these transaction details and choose a new operation?');
  };
  const handleResetScan = () => {
    if (!canLeaveRecovery()) return;
    setScanStep('initial'); setUserAddressInput(''); setFinderAddress(''); setFoundBalance('0.00'); setFoundTokens([]);
    setSelectedRecoveryToken(null); setRoutePreflight({ status: 'idle' }); setWidgetEdited(false);
    setLastCheck(null); setScanError(''); setScanWarning(''); setShareMessage('');
    setWidgetStates(current => ({ ...current, finder: EMPTY_WIDGET_STATE }));
  };
  const chooseAnotherAsset = async () => {
    if (!canLeaveRecovery()) return;
    setLastCheck(null);
    setCategory('recover');
    setPanel('all'); setAssetNetwork('all'); setAssetSearch(''); setAssetFilter('all');
    setSelectedRecoveryToken(null); setWidgetEdited(false); setRoutePreflight({ status: 'idle' });
    setWidgetStates(current => ({ ...current, finder: EMPTY_WIDGET_STATE }));
    setRefreshingFinderBalances(true);
    setScanWarning('');
    try {
      const result = await fetchRealBalances(finderAddress);
      if (result?.error) {
        setScanWarning(`Could not refresh wallet balances. Showing the previous scan results. ${result.error}`);
      } else {
        const hasIncompleteNetworks = Array.isArray(result?.failedNetworks) && result.failedNetworks.length > 0;
        const incomplete = hasIncompleteNetworks || Boolean(result?.moreResults) || Boolean(result?.partial);
        if (incomplete) {
          setScanWarning('Wallet balances could not be fully refreshed. Showing the previous scan results; try a new scan shortly.');
        } else {
          const freshAssets = Array.isArray(result?.tokens) ? result.tokens.filter(hasPositiveWalletBalance) : [];
          recordCoverage(result);
          // Keep advisory checks only for unchanged balances within this wallet scan.
          setAvailability(previous => {
            const saved = new Map<string,PreflightState['status']>();
            const balanceKey = (token:any) => tokenRiskKey(token)+':'+recoveryAmounts(token).baseUnits;
            for (const [token,status] of previous) {
              if (['quote','unchecked'].includes(status) || unavailableStatus(status)) saved.set(balanceKey(token),status);
            }
            const next = new Map<any,PreflightState['status']>();
            for (const token of freshAssets) {
              const status = saved.get(balanceKey(token));
              if (status!=='simulation-failed' && (Number(token.priceUsd)>0 || isNativeTokenAddress(getTokenAddress(token)))) continue;
              if (status) next.set(token,status);
            }
            return next;
          });
          setFoundTokens(freshAssets);
          setFoundBalance(formatUsd(getPricedAssetsValue(freshAssets)));
          setScanWarning('');
        }
      }
    } catch {
      setScanWarning('Could not refresh wallet balances. Showing the previous scan results.');
    } finally {
      setRefreshingFinderBalances(false);
      window.setTimeout(() => assetListRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 0);
    }
  };
  const selectRecoveryToken = (token: any) => {
    if (!canLeaveRecovery()) return;
    setLastCheck(null);
    trackDustEvent('recovery_asset_selected', { feature: 'finder', language: getBrowserLanguage(), chain_id: getTokenChainId(token), ...analyticsBuckets });
    setWidgetEdited(false); setRoutePreflight({ status: 'idle' }); setShareMessage('');
    setWidgetStates(current => ({ ...current, finder: EMPTY_WIDGET_STATE }));
    setRecoveryWidgetNonce(n => n + 1); setSelectedRecoveryToken(token);
    window.setTimeout(() => recoverySectionRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 80);
  };
  const tokenHandoffKey = (token: any) => assetHandoffKey(String(getTokenChainId(token) || ''), String(getTokenAddress(token) || ''), isNativeTokenAddress(getTokenAddress(token)));
  // Chegou pelo link da carteira com o ativo ja escolhido: pula direto para o passo 3.
  useEffect(() => {
    if (!pendingHandoffAsset.current || scanStep !== 'result' || foundTokens.length === 0) return;
    const wanted = pendingHandoffAsset.current;
    pendingHandoffAsset.current = '';
    const match = foundTokens.find((token: any) => tokenHandoffKey(token) === wanted);
    if (match) selectRecoveryToken(match);
  }, [scanStep, foundTokens]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleRelayerMode = () => {
    trackDustEvent('wallet_prompt_mode_switched', { feature: 'finder', mode: relayerOn ? 'standard' : 'signature' });
    setWidgetStates(current => ({ ...current, finder: EMPTY_WIDGET_STATE }));
    setRelayerOverride(!relayerOn);
    setRecoveryWidgetNonce(n => n + 1);
  };
  const shareRecovery = async () => {
    const text = 'I completed a crypto operation with Dust Sweeper. Explore your wallet at https://dustsweepertool.com';
    try {
      if (navigator.share) await navigator.share({ title: 'Dust Sweeper', text, url: 'https://dustsweepertool.com' });
      else { await navigator.clipboard.writeText(text); setShareMessage('Link copied.'); }
    } catch { setShareMessage('Sharing was cancelled or unavailable.'); }
  };

  const loadPortfolio = async () => {
    if (portfolioLoading) return;
    if (!isValidAddress(portfolioAddress)) { setPortfolioError('Enter a valid 0x wallet address.'); return; }
    const scannedAddress = portfolioAddress.trim();
    setPortfolioLoading(true); setPortfolioError(''); setPortfolioWarning('');
    trackDustEvent('portfolio_scan_started', { feature: 'wallet', language: getBrowserLanguage() });
    const result = await fetchRealBalances(scannedAddress);
    setPortfolioLoading(false);
    if (result?.error) {
      trackDustEvent('portfolio_scan_failed', { feature: 'wallet', error_category: result.category || 'provider_error' });
      setPortfolioError(result.error); return;
    }
    const assets = Array.isArray(result.tokens) ? result.tokens.filter(hasPositiveWalletBalance) : [];
    setPortfolioTokens(assets); setPortfolioTotal(formatUsd(getPricedAssetsValue(assets)));
    setPortfolioResultAddress(scannedAddress);
    setPortfolioScanned(true); setPortfolioWarning(scanWarningText(result));
    trackDustEvent('portfolio_scan_completed', { feature: 'wallet', result: assets.length ? 'assets_found' : 'no_assets', ...scanBuckets(assets) });
    // A Wallet scan must not overwrite the Finder's address or results.
  };

  useEffect(() => {
    if (!selectedRecoveryToken || widgetEdited || isNativeTokenAddress(getTokenAddress(selectedRecoveryToken))) {
      setRoutePreflight({ status: 'idle' }); return;
    }
    const controller = new AbortController();
    const input = {
      chainId: getTokenChainId(selectedRecoveryToken), fromToken: getTokenAddress(selectedRecoveryToken),
      fromAddress: finderAddress, fromAmount: recoveryAmounts(selectedRecoveryToken).baseUnits,
    };
    const timer = window.setTimeout(async () => {
      setRoutePreflight({ status: 'checking', message: 'Checking an initial quote. The final options are shown inside LI.FI.' });
      try {
        const state = await checkInitialQuote(input, controller.signal, (window as any).ethereum);
        if (controller.signal.aborted) return;
        setRoutePreflight(state);
        trackDustEvent(['no-route', 'error', 'incomplete'].includes(state.status) ? 'recovery_quote_failed' : 'recovery_quote_available', {
          feature: 'finder', ...analyticsBuckets, chain_id: input.chainId, quote_status: state.status,
          error_category: state.category, route_tool: state.tool,
        });
      } catch { /* An obsolete request is intentionally discarded. */ }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [selectedRecoveryToken, finderAddress, widgetEdited, analyticsBuckets]);

  // Configuracoes LiFi (mantidas iguais, adaptadas apenas nas cores do theme se necessário)
  const finderConfig = useMemo(() => {
    const chainId = selectedRecoveryToken ? getTokenChainId(selectedRecoveryToken) : '';
    const tokenAddress = selectedRecoveryToken ? getTokenAddress(selectedRecoveryToken) : '';
    const native = isNativeTokenAddress(tokenAddress);
    const amount = selectedRecoveryToken ? recoveryAmounts(selectedRecoveryToken) : { human: '0', baseUnits: '0' };
    return {
      integrator: RECOVERY_INTEGRATOR, fee: RECOVERY_FEE, referrer: MY_WALLET,
      exchanges: { deny: [...DENIED_EXCHANGES] },
      ...(chainId ? { fromChain: Number(chainId), toChain: Number(chainId) } : {}),
      ...(tokenAddress ? { fromToken: tokenAddress } : {}),
      // Native coins need an explicit destination choice, not ETH->ETH/BNB->BNB.
      toToken: native ? '' : NATIVE_ADDRESS,
      ...(amount.baseUnits !== '0' ? { fromAmount: amount.human } : {}),
      useRelayerRoutes: relayerOn, slippage: RECOVERY_SLIPPAGE, maxPriceImpact: RECOVERY_MAX_PRICE_IMPACT,
      routePriority: 'RECOMMENDED' as const,
      formUpdateKey: `${chainId}-${tokenAddress}-${amount.human}-${recoveryWidgetNonce}-${relayerOn ? 'r' : 's'}`,
      walletConfig: WALLET_CONFIG,
      appearance: 'dark' as const, variant: 'compact' as const,
      theme: {
        palette: { primary: { main: '#8B5CF6' }, background: { paper: '#121215', default: '#09090b' } },
        container: { display: 'flex', height: 'auto', maxHeight: 'none', overflow: 'visible', backgroundColor: '#09090b' },
      },
      hiddenUI: ['appearance', 'poweredBy'],
    };
  }, [selectedRecoveryToken, recoveryWidgetNonce, relayerOn]);
  const safetyBuyConfig = useMemo(() => ({ walletConfig: WALLET_CONFIG, integrator: 'DustSweeper', fee: 0.05, referrer: MY_WALLET, exchanges: { deny: ['nordstern'] }, toChain: safetyResult?.detectedChain ? parseInt(safetyResult.detectedChain) : 56, toToken: tokenToScan, appearance: 'dark' as const, variant: 'compact' as const, theme: { palette: { primary: { main: '#8B5CF6' }, background: { paper: '#121215', default: '#09090b' } }, container: { display: 'flex', height: 'auto', maxHeight: 'none', overflow: 'visible', backgroundColor: '#09090b' } } }), [tokenToScan, safetyResult]);
  const swapConfig = useMemo(() => ({ integrator: 'DustSweeper', referrer: MY_WALLET, fee: 0.01, exchanges: { deny: ['nordstern'] }, appearance: 'dark' as const, variant: 'compact' as const, fromChain: 56, toChain: 56, fromToken: '0x0000000000000000000000000000000000000000', toToken: '0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', fromAmount: 0.01, slippage: 0.03, routePriority: 'CHEAPEST' as const, theme: { palette: { primary: { main: '#8B5CF6' }, background: { paper: '#121215', default: '#09090b' } }, container: { display: 'flex', height: 'auto', maxHeight: 'none', overflow: 'visible', backgroundColor: '#09090b' } }, hiddenUI: ['appearance', 'poweredBy'], walletConfig: WALLET_CONFIG }), []);
  const bridgeConfig = useMemo(() => ({ integrator: 'DustSweeper_Bridge', fee: 0.01, referrer: MY_WALLET, exchanges: { deny: ['nordstern'] }, appearance: 'dark' as const, variant: 'compact' as const, theme: { palette: { primary: { main: '#8B5CF6' }, background: { paper: '#121215', default: '#09090b' } }, container: { display: 'flex', height: 'auto', maxHeight: 'none', overflow: 'visible', backgroundColor: '#09090b' } }, hiddenUI: ['appearance', 'poweredBy'], walletConfig: WALLET_CONFIG }), []);

  const tabs = [
    { id: 'finder', label: 'Dust Finder', description: 'Find your assets' },
    { id: 'alchemy', label: 'Wallet', description: 'View balances' },
    { id: 'bridge', label: 'Bridge', description: 'Move across networks' },
    { id: 'swap', label: 'Swap', description: 'Exchange tokens' },
    { id: 'safety', label: 'Scam Scan', description: 'Check token risks' }
  ];

  const notice = lastCheck && filteredAssets.includes(lastCheck.token) &&
    !riskReason(lastCheck.token,tokenRiskChecks[tokenRiskKey(lastCheck.token)]?.result) ? lastCheck : null;
  const noticePending = notice && availability.get(notice.token)==='checking';
  const destination = notice?.target==='recover' ? 'Recover' : 'Unavailable';
  const renderAssets = () => (
    <div ref={assetListRef} tabIndex={-1} className="mt-3 scroll-mt-24 rounded-[24px] border border-white/[0.08] bg-gradient-to-b from-white/[0.035] to-white/[0.018] p-2 shadow-[0_22px_60px_rgba(0,0,0,0.26)] sm:p-6">
      {notice && <div className={`fixed inset-x-3 bottom-5 z-[100] mx-auto flex max-w-md items-center gap-3 rounded-2xl border bg-[#151421] p-4 text-sm shadow-2xl ${notice.target==='recover'?'border-emerald-400 text-emerald-300':'border-gray-400 text-gray-100'}`}>
        <div role="status" aria-atomic="true" className="min-w-0 flex-1">
          <p className="truncate font-semibold text-white"><bdi>{getTokenDisplay(notice.token).symbol}</bdi> · {finderNetwork(notice.token)}</p>
          <p className="text-xs text-gray-300">{notice.message}</p>
          <p className="mt-1 font-bold">→ {destination}</p>
        </div>
        <button type="button" aria-label="Dismiss notification" className="min-h-11 px-2 text-xl text-gray-300" onClick={()=>setLastCheck(null)}>×</button>
      </div>}
      {!inlineNetwork && <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl font-bold text-white">Choose one asset</h3>
        <span className="shrink-0 self-start rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-gray-300 sm:self-auto">{filteredAssets.length} matching assets</span>
      </div>
      <section aria-label="Search and filters" className="mb-4 rounded-2xl border border-white/10 bg-black/15 p-3 sm:p-4">
        <p className="mb-3 text-sm font-semibold text-gray-200">Find an asset</p>
        <div>
      <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_190px]">
        <input aria-label="Search assets" value={assetSearch} onChange={e => {setLastCheck(null);setCategory(null);setAssetSearch(e.target.value);}} placeholder="Search token name or symbol" className="min-h-11 min-w-0 rounded-xl border border-white/15 bg-black/30 px-3 text-base text-white placeholder:text-gray-400" />
        <select aria-label="Filter by network" value={assetNetwork} onChange={e => { setLastCheck(null);setCategory(null);setPanel('all'); setAssetNetwork(e.target.value); }} className="min-h-11 min-w-0 rounded-xl border border-white/15 bg-[#11131b] px-3 text-sm text-gray-200">
          <option value="all">All networks</option>
          {finderNetworks.map(network => <option key={network} value={network}>{network}</option>)}
        </select>
      </div>
      <div aria-label="Filter assets" className="flex flex-wrap gap-2">
        {(['all', 'priced', 'unpriced'] as const).map(filter => <button key={filter} aria-pressed={assetFilter === filter} onClick={() => {setLastCheck(null);setCategory(null);setAssetFilter(filter);}} className={`min-h-11 rounded-xl border px-3 text-sm ${assetFilter === filter ? 'border-purple-400/40 bg-purple-500/15 text-white' : 'border-white/10 text-gray-300'}`}>{filter === 'all' ? 'All assets' : filter === 'priced' ? 'With price' : 'Without price'}</button>)}
      </div>
      {foundTokens.length > 0 && filteredAssets.length === 0 && <div className="mb-3 rounded-xl border border-white/10 p-4 text-sm text-gray-300"><p>No assets match these filters.</p><button onClick={() => showAssets()} className="mt-2 min-h-11 rounded-lg border border-white/20 px-4">Clear filters</button></div>}
        </div>
      </section>
      </>}
      {filteredAssets.length>0 && <>
        <div className="@container mb-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 text-purple-300" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none"><path d="M3 5h18M6 12h12M10 19h4"/></svg>
            Select a status to filter assets
          </p>
          <div className="grid grid-cols-2 gap-2 @[760px]:grid-cols-4" role="group" aria-label="Recovery status">
            {categories.map(([key,title,idle,active])=>{
              const selected = currentCategory===key;
              return (
                <button key={key} type="button" aria-pressed={selected} onClick={()=>{setLastCheck(null);setCategory(key);}}
                  className={`group flex min-h-16 min-w-0 cursor-pointer flex-col justify-center gap-1 rounded-xl border p-2.5 text-left shadow-md transition hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 @[400px]:p-3 ${selected ? active+' text-gray-950' : idle+' bg-[#1a1925]'}`}>
                  <span className="flex w-full items-center justify-between gap-1">
                    <span className="text-xl font-bold leading-6 tabular-nums">{groups[key].length}</span>
                    <span className={`grid size-6 shrink-0 place-items-center rounded-full ${selected?'bg-black/15':'bg-white/10 group-hover:bg-white/20'}`}>
                      <svg aria-hidden="true" className="size-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d={selected?'M4 10l4 4 8-9':'M4 10h12m-5-5 5 5-5 5'}/>
                      </svg>
                    </span>
                  </span>
                  <span className="text-xs font-semibold leading-5 @[400px]:text-sm">{title}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mb-4 space-y-2 text-sm leading-6 text-gray-300">
          {currentCategory==='recover' && <p>Initial quotes appear first, followed by assets with a price or native balance. Review the live route and fees in LI.FI before confirming.</p>}
          {currentCategory==='check' && <p>No USD price was reported. Choose a token to check for a route. Only that token is checked. No transaction is sent.</p>}
          {currentCategory==='unavailable' && <p>See each asset for details. A failed simulation applies to the attempted route. A new scan resets this list.</p>}
          {currentCategory==='flagged' && <p>Possible spam or contract warnings. Recovery is disabled here. Priced balances still count toward the estimate.</p>}
          {waitSeconds>0 && !checking && (currentCategory==='check'||currentCategory==='unavailable') &&
            <p className="text-xs text-orange-200">Next check in {waitSeconds}s</p>}
          {visibleFinderAssets.length===0 && <p>No assets in this category. Select another status above.</p>}
        </div>
      </>}
      <div className="space-y-2">
        {foundTokens.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 py-10 text-center">
            <p className="text-sm font-semibold text-gray-400">No assets with a positive balance found</p>
            <p className="mt-2 text-sm leading-6 text-gray-400">The wallet scan did not return any positive token balances.</p>
          </div>
        ) : (
          visibleFinderAssets.slice(0, assetLimit).map((token, i) => {
            const displayToken = getTokenDisplay(token);
            const networkName = finderNetwork(token);
            if (currentCategory==='flagged') return (
              <div key={tokenRiskKey(token)} className="rounded-2xl border border-red-400/25 bg-red-500/5 p-4 text-sm text-red-100">
                <div className="flex flex-wrap justify-between gap-2"><strong className="break-all"><bdi>{displayToken.symbol}</bdi> · {networkName}</strong><span className="text-red-300">Risk detected</span></div>
                <p className="break-all text-xs">{displayAssetAmount(getTokenBalanceNumber(token))} · {Number(token.priceUsd)>0?summaryUsd(Number(token.valueUsd)):'No price'}</p>
                <p className="mt-1 text-xs">{riskReason(token,tokenRiskChecks[tokenRiskKey(token)]?.result)}</p>
              </div>
            );
            const isSelected = selectedRecoveryToken === token;
            const tokenAmount = getTokenBalanceNumber(token);
            const canRoute = Boolean(getTokenChainId(token)) && tokenAmount > 0;
            const state = availability.get(token);
            const needsCheck = !isNativeTokenAddress(getTokenAddress(token)) && !(Number(token.priceUsd)>0);
            const ready = !unavailableStatus(state) && (!needsCheck || state === 'unchecked' || state === 'quote');
            const moving = noticePending && notice?.token===token;
            const label = moving ? '→ '+destination : !canRoute ? 'Unavailable' : ready ? 'Recover' :
              state==='checking' ? 'Checking…' : unavailableStatus(state) ? 'Unavailable' : 'Check availability';

            return (
              <div
                key={`${token.network}-${token.tokenAddress || token.contractAddress || 'native'}-${i}`}
                className={`rounded-2xl border p-4 transition-all duration-300 ${isSelected ? 'border-purple-400/35 bg-purple-500/[0.10] shadow-[0_10px_30px_rgba(124,58,237,0.12)]' : 'border-white/[0.06] bg-white/[0.025] hover:border-white/10 hover:bg-white/[0.045]'}`}
              >
                <div className="@container">
                  <div className="grid grid-cols-2 items-center gap-3 @[600px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                    <div className="col-span-2 min-w-0 @[600px]:col-span-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <bdi className="max-w-full truncate text-lg font-bold text-white" title={displayToken.symbol}>{displayToken.symbol}</bdi>
                        {![displayToken.symbol,networkName,'unknown','unknown token','native token'].some(text=>text.trim().toLowerCase()===displayToken.name.trim().toLowerCase()) &&
                          <bdi className="max-w-full truncate text-sm text-gray-400" title={displayToken.name}>{displayToken.name}</bdi>}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-gray-300 [&_svg]:size-4">
                        <NetworkMark name={networkName}/>{networkName}
                      </div>
                    </div>
                    <div className="min-w-0 @[600px]:text-right">
                      <p className="text-xs text-gray-400">Balance</p>
                      <p className="mt-1 break-all font-medium text-white tabular-nums">{displayAssetAmount(tokenAmount)}</p>
                    </div>
                    <div className="min-w-0 text-right @[600px]:pr-3">
                      <p className="text-xs text-gray-400">Est. value</p>
                      {Number(token?.priceUsd || 0)>0 ?
                        <p className="mt-1 break-all font-semibold text-white tabular-nums">${formatUsd(token.valueUsd)}</p> :
                        <p className="mt-1 text-sm text-gray-400">No price</p>}
                    </div>
                    <div className="col-span-2 @[600px]:col-span-1">
                    <button
                      aria-label={`${label} ${displayToken.symbol} on ${networkName}`}
                      onClick={() => ready ? selectRecoveryToken(token) : void checkAvailability(token)}
                      disabled={!canRoute || executionBusy || (!ready && pauseChecks) || state==='checking' || unavailableStatus(state)}
                      className={`min-h-12 w-full rounded-xl px-4 py-3 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300 @[600px]:min-w-28 ${moving ? (notice?.target==='recover'?'bg-emerald-400 text-gray-950 disabled:opacity-100!':'bg-gray-300 text-gray-950 disabled:opacity-100!') : !canRoute || unavailableStatus(state) || state==='checking' ? 'bg-gray-700 text-white' : ready ? 'bg-emerald-400 text-gray-950 hover:bg-emerald-300' : 'bg-orange-400 text-gray-950 hover:bg-orange-300'} disabled:cursor-not-allowed disabled:opacity-40`}
                    >
                      {isSelected ? 'Selected' : label}
                    </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    {(() => {
                      if (!getTokenChainId(token)) return <p className="mt-2 text-xs text-amber-200">Network not recognized. Recovery unavailable.</p>;
                      if (isNativeTokenAddress(getTokenAddress(token))) return <p className="mt-2 text-xs text-gray-400">Native network currency</p>;
                      if (!/^0x[a-fA-F0-9]{40}$/.test(getTokenAddress(token))) return <p className="mt-2 text-xs text-amber-200">Contract check unavailable.</p>;
                      const check = tokenRiskChecks[tokenRiskKey(token)];
                      const result = check?.result || {};
                      const warnings: string[] = [];
                      const yes = (v: any) => ['1', 'true', 'yes'].includes(String(v ?? '').trim().toLowerCase());
                      const hasValue = (v: any) => v !== null && v !== undefined && v !== '';
                      // Only show an amber warning for stronger, actionable indicators.
                      // Minting and pausable transfers alone are common contract features, not proof of risk.
                      if (yes(result.isHoneypot)) warnings.push('Possible honeypot indicator reported');
                      if (yes(result.isBlacklisted)) warnings.push('Blacklist functionality reported');
                      if (yes(result.hiddenOwner)) warnings.push('Hidden owner indicator reported');
                      const buyTax = Number(result.buyTax);
                      const sellTax = Number(result.sellTax);
                      if (hasValue(result.buyTax) && Number.isFinite(buyTax) && buyTax >= 20) warnings.push(`Reported buy tax: ${buyTax.toFixed(1)}%`);
                      if (hasValue(result.sellTax) && Number.isFinite(sellTax) && sellTax >= 20) warnings.push(`Reported sell tax: ${sellTax.toFixed(1)}%`);
                      if (!check || check.status === 'loading') return <p className="mt-2 text-[11px] text-gray-500">{check?.status === 'loading' ? 'Checking security indicators…' : 'Security check pending…'}</p>;
                      if (check.status === 'error') return <p className="mt-2 text-[11px] text-gray-500">Security check unavailable.</p>;
                      if (check.status === 'empty') return <p className="mt-2 text-[11px] text-gray-500">No security data available for this contract.</p>;
                      if (warnings.length > 0) return <div className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.04] px-3 py-2"><p className="text-[11px] font-semibold text-amber-200">Review contract indicators</p><ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-amber-100">{warnings.map((signal) => <li key={signal}>{signal}</li>)}</ul><p className="mt-1 text-[10px] leading-4 text-gray-500">Third-party indicators are not a definitive classification.</p></div>;
                      return null;
                    })()}
                    {unavailableStatus(state) && <p role="status" className="max-w-56 text-xs text-amber-200">
                      {state==='simulation-failed' ? 'LI.FI simulation failed. Review any approvals before starting a new scan.' :
                        state==='no-route' ? 'No route found to the network currency for this amount.' :
                        state==='incomplete' ? 'Incomplete quote. Route not verified.' : 'Route check failed. Availability unknown.'}{' '}
                      {state!=='simulation-failed' && <button disabled={pauseChecks} onClick={()=>void checkAvailability(token)} className="underline disabled:opacity-50">Recheck</button>}
                    </p>}
                    {needsCheck && ready && <p className="mt-2 text-xs text-emerald-200">Initial quote found · Recheck in LI.FI</p>}
                  </div>
                </div>
              </div>
            );
          })
        )}
        {visibleFinderAssets.length > assetLimit && (
          <button type="button" onClick={() => setAssetLimitState({ key: assetFilterKey, count: assetLimit + 12 })} className="min-h-12 w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-semibold text-gray-100">Show {Math.min(12,visibleFinderAssets.length - assetLimit)} more · {assetLimit} of {visibleFinderAssets.length} shown</button>
        )}
      </div>
    </div>

  );
  const compactResults = activeTab === 'finder' && scanStep === 'result' && !selectedRecoveryToken;
  const toolSwitcher = (
    <nav style={compactResults ? {maxWidth:900,marginInline:'auto'}:undefined} id="tools" aria-label="Wallet tools" className="relative z-20 mb-5 scroll-mt-24 rounded-2xl border border-white/10 bg-[#0b0e16]/95 p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.25)] sm:rounded-[24px] sm:p-2">
      <div className="grid grid-cols-5 gap-1 sm:gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            style={compactResults ? {minHeight:60,paddingBlock:4,background:activeTab===tab.id?'linear-gradient(120deg,#7434ac,#412479)':undefined}:undefined}
            type="button"
            onClick={() => selectTool(tab.id)}
            disabled={executionBusy && activeTab !== tab.id}
            aria-pressed={activeTab === tab.id}
            aria-label={`${tab.label}: ${tab.description}`}
            className={`group min-h-[68px] min-w-0 rounded-xl border px-0.5 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[96px] sm:px-2 sm:py-3 lg:min-h-[88px] lg:px-3 ${
              activeTab === tab.id
                ? 'border-purple-400/40 bg-gradient-to-br from-purple-500/25 to-indigo-500/15 shadow-[0_8px_24px_rgba(88,28,135,0.18)]'
                : 'border-transparent bg-transparent hover:border-white/15 hover:bg-white/[0.05]'
            }`}
          >
            <span className="flex h-full flex-col items-center justify-center gap-1.5 lg:flex-row lg:justify-start lg:gap-3">
              <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11 max-sm:h-8 max-sm:w-8 ${
                activeTab === tab.id ? 'bg-purple-400/15 text-purple-200' : 'bg-white/[0.04] text-gray-300 group-hover:text-white'
              }`}><ToolIcon name={tab.id} /></span>
              <span className="min-w-0 text-center lg:text-left">
                <span className={`flex min-h-[26px] items-center justify-center whitespace-normal text-[12px] font-semibold leading-[17px] sm:min-h-9 sm:text-sm sm:leading-[18px] lg:min-h-0 lg:justify-start lg:text-[15px] lg:leading-5 ${activeTab === tab.id ? 'text-white' : 'text-gray-200 group-hover:text-white'}`}>{tab.label}</span>
                {!compactResults && <span className="mt-1 hidden text-[13px] leading-[18px] text-gray-300 xl:block">{tab.description}</span>}
              </span>
            </span>
          </button>
        ))}
      </div>
    </nav>
  );

  return (
    <div className="min-h-[100dvh] w-full bg-[#060609] text-gray-100 font-sans relative overflow-x-hidden">
      <WalletWaitSheet status={widgetStates[currentFeature].status} relayerOn={relayerOn} onToggleRelayer={toggleRelayerMode} onShown={status => trackDustEvent('wallet_prompt_stuck_shown', { feature: currentFeature, stage: status, device: isWalletBrowser ? 'wallet_browser' : 'browser' })} />
      <WidgetMonitor
        feature={currentFeature}
        buckets={analyticsBuckets}
        onState={handleWidgetState}
        onFormChanged={() => { if (activeTab === 'finder') setWidgetEdited(true); }}
      />
      {/* Premium background */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-[-20rem] left-1/2 -translate-x-1/2 w-[48rem] h-[48rem] rounded-full bg-purple-600/[0.09] blur-[130px]" />
        <div className="absolute top-[28rem] left-[-18rem] w-[38rem] h-[38rem] rounded-full bg-blue-600/[0.06] blur-[120px]" />
        <div className="absolute bottom-[-18rem] right-[-12rem] w-[38rem] h-[38rem] rounded-full bg-violet-600/[0.07] blur-[120px]" />
        <div className="absolute inset-0 opacity-[0.035]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '24px 24px' }} />
      </div>

      <main className="relative z-10 mx-auto w-full max-w-[1380px] px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        {toolSwitcher}

        {executionBusy && <p role="status" className="mb-4 rounded-xl border border-purple-400/25 bg-purple-500/10 p-4 text-sm text-purple-100">An operation is in progress. Follow LI.FI and your wallet; keep this page open.</p>}
        {activeTab !== 'finder' && activeTab !== 'alchemy' && widgetStates[currentFeature].status !== 'idle' && (
          <div role="status" aria-live="polite" className="mb-4 rounded-xl border border-purple-400/20 bg-white/[0.03] p-4 text-sm text-gray-200">{widgetStates[currentFeature].message}</div>
        )}
        <div className="grid gap-6 lg:items-start">
          {/* Main tool area */}
          <div className="min-w-0">
            {/* FINDER */}
            {activeTab === 'finder' && (
              <div className="animate-in fade-in zoom-in-95 duration-300">
                {scanStep !== 'result' ? (
                  <>
                    <FinderIntro
                      address={userAddressInput} busy={scanStep === 'scanning'} error={scanError}
                      onAddressChange={value => { setUserAddressInput(value); setScanError(''); }}
                      onScan={() => { void handleScan(); }}
                    />

                  </>
                ) : (
                  <>
                  {selectedRecoveryToken && <ol aria-label="Recovery steps" className="mb-4 grid grid-cols-3 gap-1 rounded-2xl border border-white/[0.08] bg-[#0d0e14]/80 p-2">
                    <li className="rounded-xl bg-white/[0.035] px-3 py-3 text-sm text-emerald-300">1. Scanned</li>
                    <li className={`rounded-xl px-3 py-3 text-sm ${selectedRecoveryToken ? 'text-emerald-300' : 'bg-purple-500/10 text-purple-200'}`}>2. Choose asset</li>
                    <li className={`rounded-xl px-3 py-3 text-sm ${selectedRecoveryToken ? 'bg-purple-500/10 text-purple-200' : 'text-gray-500'}`}>3. Review</li>
                  </ol>}

                  <div className="space-y-5">
                    {!selectedRecoveryToken && (<>
                    <section aria-label="Scan summary" className="mx-auto max-w-[740px] rounded-[26px] border border-purple-200/25 bg-gradient-to-b from-[#1b192c] via-[#100f1b] to-[#0c0b13] px-4 py-4 text-white shadow-[0_0_120px_20px_#6500ba22] sm:px-8 sm:py-6">
                      <div className="flex items-center justify-between gap-1 text-sm sm:text-lg">
                        <h2 className="flex items-center gap-2 font-bold text-emerald-300">
                          <svg className="size-5 sm:size-6" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="currentColor"/><path d="m6 12 4 4 8-8" stroke="#12121b" strokeWidth="2.5" fill="none"/></svg>
                          Scan results
                        </h2>
                        <button onClick={handleResetScan} disabled={executionBusy} className="flex min-h-11 items-center gap-2 hover:text-purple-300 disabled:opacity-40">
                          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 11a9 9 0 0 1 17-3l1 1m0-6v6h-6m6 4a9 9 0 0 1-17 3l-1-1m0 6v-6h6"/></svg>New scan
                        </button>
                      </div>
                      {refreshingFinderBalances && <p role="status" className="text-center text-purple-200">Refreshing wallet balances…</p>}
                      <div className="text-center">
                        <p className="mt-2 text-base sm:text-xl">Estimated asset value</p>
                        <div className="-mx-4 flex items-center justify-center sm:-mx-8">
                          <ValueWave/>
                          <div className="max-w-[94%] break-all bg-gradient-to-b from-fuchsia-200 to-purple-500 bg-clip-text px-1 py-2 text-[clamp(2.5rem,12vw,6rem)] font-extrabold leading-tight tracking-tight text-transparent tabular-nums" style={foundBalance.split('.')[0].length>4 ? {fontSize:'clamp(1.5rem,6vw,3rem)'}:undefined}>
                            {summary.priced ? <AnimatedAmount value={summary.dust+summary.other}/> : <span className="block text-2xl tracking-normal">{foundTokens.length ? 'Price unavailable':'No assets found'}</span>}
                          </div>
                          <div className="min-w-0 flex-1 -scale-x-100 flex"><ValueWave/></div>
                        </div>
                        <p className="text-sm sm:text-lg"><strong>{foundTokens.length}</strong> asset{foundTokens.length!==1?'s':''} found across <strong>{summary.networks.length}</strong> network{summary.networks.length!==1?'s':''}</p>
                        {summary.priced>0 && <div className="mx-auto mt-4 grid max-w-xl grid-cols-2 gap-3">
                          {([['Dust under $5',summary.dust],['Other assets',summary.other]] as const).map(([label,value])=>
                            <div key={label} className="rounded-2xl border border-purple-300/30 bg-white/[0.025] px-1 py-3 text-xs text-purple-100 sm:text-base">{label}
                              <strong className="block break-all text-xl text-white sm:text-2xl">{summaryUsd(value)}</strong>
                            </div>)}
                        </div>}
                      </div>
                      {foundTokens.length>0 && <h3 className="mb-3 mt-6 text-lg font-bold">By network</h3>}
                      <div className="space-y-2">
                        {summary.networks.map(({name,total,priced})=>{
                          const open = inlineNetwork && name===assetNetwork;
                          return <div key={name}>
                            <button type="button" aria-expanded={open} onClick={()=>open ? (setLastCheck(null),setPanel('closed')) : showAssets(name)}
                              className="flex min-h-14 w-full items-center gap-2 rounded-2xl border border-purple-200/20 bg-white/[0.02] px-3 py-2 text-left text-sm font-semibold hover:border-purple-400 sm:gap-4 sm:px-5 sm:text-lg">
                              <NetworkMark name={name}/><span className="min-w-0 flex-1 break-words">{name}</span>
                              <span className="max-w-[45%] break-all text-right">{priced ? summaryUsd(total):'No price'}</span>
                              <svg aria-hidden="true" className={open?'size-4 shrink-0 rotate-180':'size-4 shrink-0'} viewBox="0 0 16 16"><path d="m2 5 6 6 6-6" stroke="currentColor" strokeWidth="2" fill="none"/></svg>
                            </button>
                            {open && renderAssets()}
                          </div>;
                        })}
                      </div>
                      {otherNetworks.length>0 && <details className="mt-2 rounded-2xl border border-white/15 px-4 py-3">
                        <summary className="cursor-pointer font-semibold text-purple-200">Other networks ({otherNetworks.length})</summary>
                        {otherNetworks.map(name=><div key={name} className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-sm">
                          <NetworkMark name={name}/>{name}
                          <span className="ml-auto text-gray-300">{coverage.failed.includes(name) ? 'Check failed' :
                            coverage.partial || coverage.failed.some(n=>!coverage.networks.includes(n)) ? 'Scan incomplete' : 'No balance found'}</span>
                        </div>)}
                      </details>}
                      <div role="status" className="my-4 space-y-1 text-center text-sm text-amber-200">
                        {scanWarning && <p>ⓘ {scanWarning}</p>}
                        {unpricedCount>0 && <p>{unpricedCount} asset{unpricedCount===1?"":"s"} without a USD price. Check for routes in the asset list.</p>}
                      </div>
                      {foundTokens.length>0 && <>
                        <button type="button" onClick={()=>panel==='all'?(setLastCheck(null),setPanel('closed')):showAssets()} aria-expanded={panel==='all'}
                          title={panel==='all'?'Hide assets':'View recovery options for one asset at a time'}
                          className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-4 text-base font-bold hover:brightness-110 sm:text-xl">
                          {panel==='all'?'Hide assets ↑':`View all ${foundTokens.length} asset${foundTokens.length===1?'':'s'} ↓`}
                        </button>
                      </>}
                    </section>
                    {(!inlineNetwork && panel!=='closed') && renderAssets()}
                    </>)}

                    {selectedRecoveryToken && (
                      <div ref={recoverySectionRef} className="scroll-mt-24 rounded-[30px] border border-purple-400/20 bg-purple-500/[0.04] p-4 sm:p-6">
                        <p className="text-xs font-bold uppercase tracking-widest text-purple-300">Step 3 · Review and confirm</p>
                        <h3 className="mt-2 text-xl font-black text-white sm:text-2xl">Review your recovery options</h3>
                        <p className="mt-2 hidden text-sm leading-6 text-gray-300 sm:block">Review what you would receive and the costs below. Confirm each required step in your wallet.</p>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/20 p-4">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-gray-400">Asset chosen from your scan</p>
                            <p className="mt-1 break-words text-lg font-bold text-white">{getTokenDisplay(selectedRecoveryToken).symbol} · {getNetworkDisplay(selectedRecoveryToken)}</p>
                            <p className="mt-2 text-sm leading-6 text-gray-400">Wallet {shortAddr(finderAddress)}. Connect this wallet in LI.FI below.</p>
                          </div>
                          <button onClick={() => { void chooseAnotherAsset(); }} disabled={executionBusy || refreshingFinderBalances} className="min-h-12 w-full shrink-0 rounded-xl border border-purple-300/40 bg-purple-500/10 px-4 text-sm font-semibold text-purple-100 hover:bg-purple-500/20 disabled:opacity-40 sm:w-auto">{refreshingFinderBalances ? "Refreshing balances…" : "Choose another asset"}</button>
                        </div>
                        {isNativeTokenAddress(getTokenAddress(selectedRecoveryToken)) && (
                          <p className="mt-3 rounded-xl border border-purple-300/20 p-4 text-sm text-purple-100">This is already the currency used to pay network fees. Choose a different token or network to receive below.</p>
                        )}
                                                {recoveryState.status !== 'idle' && (
                          <div role="status" aria-live="polite" className={`my-4 rounded-2xl border p-4 text-sm leading-6 ${recoveryState.status === 'completed' ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100' : ['failed', 'cancelled', 'no-route'].includes(recoveryState.status) ? 'border-amber-400/40 bg-amber-500/10 text-amber-100' : 'border-purple-400/30 bg-purple-500/10 text-purple-100'}`}>
                            {recoveryState.label && <p className="mb-1 text-base font-bold">{recoveryState.label}</p>}
                            {recoveryState.message}
                            {recoveryState.status === 'completed' && <div className="mt-3 flex flex-wrap items-center gap-3"><button onClick={() => { void chooseAnotherAsset(); }} disabled={refreshingFinderBalances} className="min-h-11 rounded-lg bg-purple-600 px-4 text-sm text-white disabled:opacity-40">{refreshingFinderBalances ? "Refreshing…" : "Check another asset"}</button><button onClick={shareRecovery} className="min-h-11 rounded-lg border border-white/20 px-4 text-sm">Share recovery</button><span>{shareMessage}</span></div>}
                          </div>
                        )}
                        <div className="mobile-wallet-handoff my-3 rounded-xl border border-violet-400/20 bg-[#100d1c] p-3 text-sm text-gray-300 sm:hidden">
                          Connect your wallet directly in the widget below. On mobile, standard approval routes are preferred for wallet compatibility.
                        </div>
{!widgetEdited && routePreflight.status==='no-route' && <p role="status" className="my-3 rounded-xl bg-amber-300/10 p-3 text-sm text-amber-200">No initial route to the network currency for this amount. If the source token is missing, choose another asset.</p>}
<div ref={finderWidget} className="lifi-widget-shell mt-3 min-w-0 rounded-[24px] border border-white/10 bg-[#09090b]">
                          <LiFiWidget key={`${getTokenChainId(selectedRecoveryToken)}-${getTokenAddress(selectedRecoveryToken)}-${recoveryWidgetNonce}`} integrator="DustSweeper" config={finderConfig as any} />
                        </div>
                                                {!widgetEdited && ['incomplete', 'wrong-network', 'simulation-failed', 'insufficient-gas', 'no-route', 'error'].includes(routePreflight.status) && (
                          <div className="mt-3 rounded-xl border border-white/10 p-4 text-sm text-gray-400">
                            <details><summary className="min-h-11 cursor-pointer content-center font-semibold text-gray-200">Initial check details (optional)</summary>
                            <p className="mt-1">{routePreflight.message}</p>
                            <p className="mt-1">This is separate from the route currently displayed in LI.FI. It never approves or sends a transaction.</p></details>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  </>
                )}

              </div>
            )}

            {/* WALLET */}
            {activeTab === 'alchemy' && (() => {
              const walletAssets = portfolioTokens.filter(hasPositiveWalletBalance);
              return (
                <div className="space-y-5 animate-in fade-in zoom-in-95 duration-300">
                  <div className="rounded-[32px] border border-white/10 bg-gradient-to-br from-white/[0.06] to-white/[0.015] p-6 shadow-2xl sm:p-8">
                    <div className="mb-6 flex items-start gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-400/15 bg-purple-500/10 text-2xl">🔎</div>
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-purple-300">Wallet explorer</span>
                        <h2 className="mt-1 text-2xl font-black text-white">What’s in your wallet?</h2>
                        <p className="mt-1 text-sm text-gray-400">Discover your assets, networks, portfolio value and low-value balances.</p>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-black/25 p-2">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          aria-label="Public wallet address for portfolio scan"
                          aria-invalid={Boolean(portfolioError)}
                          value={portfolioAddress}
                          onChange={e => setPortfolioAddress(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') loadPortfolio(); }}
                          placeholder="Paste wallet address (0x...)"
                          className="min-w-0 flex-1 bg-transparent px-4 py-3.5 font-mono text-sm text-white outline-none placeholder:text-gray-600"
                        />
                        <button
                          onClick={loadPortfolio}
                          disabled={portfolioLoading}
                          className="inline-flex h-[56px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-7 text-xs font-black uppercase tracking-[0.14em] text-white shadow-[0_14px_32px_rgba(109,40,217,0.30)] transition hover:from-purple-500 hover:to-indigo-500 hover:shadow-[0_16px_38px_rgba(109,40,217,0.42)] focus:outline-none focus:ring-2 focus:ring-purple-400/40 disabled:cursor-not-allowed disabled:opacity-50 sm:min-w-[190px]"
                        >
                          {portfolioLoading ? 'Analyzing...' : 'Analyze Wallet →'}
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-gray-600">
                      <span>Public address only · No private keys required</span>
                      {portfolioAddress && isValidAddress(portfolioAddress) && <span className="font-mono text-gray-500">{shortAddr(portfolioAddress)}</span>}
                    </div>
                    {portfolioError && <p role="alert" className="mt-3 text-center text-sm text-red-300">{portfolioError}</p>}
                    {portfolioWarning && <p role="status" className="mt-3 text-sm text-amber-200">{portfolioWarning}</p>}
                  </div>

                  {!portfolioScanned ? (
                    <div className="rounded-[28px] border border-dashed border-white/10 bg-white/[0.025] p-10 text-center shadow-xl sm:p-14">
                      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-purple-400/15 bg-purple-500/10 text-3xl">🔎</div>
                      <h3 className="mt-5 text-xl font-black text-white">See what your wallet holds</h3>
                      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-gray-500">Enter any public EVM wallet address to see balances, networks and portfolio value.</p>
                    </div>
                  ) : (
                    <WalletResults key={portfolioResultAddress} assets={walletAssets} address={portfolioResultAddress} total={portfolioTotal} review={()=>{
                      if (!canLeaveRecovery()) return;
                      if (finderAddress !== portfolioResultAddress) {
                        setUserAddressInput(portfolioResultAddress); setScanStep('initial');
                        setSelectedRecoveryToken(null); setScanError('');
                        setWidgetStates(current => ({ ...current, finder: EMPTY_WIDGET_STATE }));
                      }
                      selectTool('finder');
                    }}/>
                  )}
                </div>
              );
            })()}

            {/* BRIDGE */}
            {activeTab === 'bridge' && (
              <div className="overflow-hidden rounded-[32px] border border-white/10 bg-[#09090b] p-2 shadow-2xl animate-in fade-in zoom-in-95 duration-300">
                <div className="mb-3 flex items-center gap-3 px-4 pt-4">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/10 text-xl">🌉</span>
                  <div><p className="text-[10px] font-bold uppercase tracking-widest text-purple-300">Cross-chain</p><h2 className="font-black text-white">Bridge assets</h2></div>
                </div>
                <LiFiWidget integrator="DustSweeper_Bridge" config={bridgeConfig as any} />
              </div>
            )}

            {/* SWAP */}
            {activeTab === 'swap' && (
              <div className="overflow-hidden rounded-[32px] border border-white/10 bg-[#09090b] p-2 shadow-2xl animate-in fade-in zoom-in-95 duration-300">
                <div className="mb-3 flex items-center gap-3 px-4 pt-4">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-xl">🔄</span>
                  <div><p className="text-[10px] font-bold uppercase tracking-widest text-blue-300">Trade</p><h2 className="font-black text-white">Swap tokens</h2></div>
                </div>
                <LiFiWidget integrator="DustSweeper" config={swapConfig as any} />
              </div>
            )}

            {/* SAFETY */}
            {activeTab === 'safety' && (
              <div className="space-y-5 animate-in fade-in zoom-in-95 duration-300">
                {safetyStep !== 'result' ? (
                  <div className="relative overflow-hidden rounded-[32px] border border-white/10 bg-gradient-to-br from-white/[0.06] to-white/[0.015] p-6 text-center shadow-2xl sm:p-8">
                    {safetyStep === 'scanning' && (
                      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#09090b]/85 backdrop-blur-md">
                        <div className="mb-4 h-14 w-14 animate-spin rounded-full border-2 border-purple-400/20 border-t-purple-400" />
                        <p className="text-sm font-bold text-purple-300">Fetching data from GoPlus...</p>
                        <p className="mt-2 text-xs text-gray-500">Checking BNB Chain, Polygon, Ethereum, Arbitrum, Optimism and Base</p>
                      </div>
                    )}

                    <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-purple-400/20 bg-purple-500/10 text-3xl shadow-[0_0_35px_rgba(139,92,246,0.12)]">🛡️</div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-purple-300">Token contract data</span>
                    <h2 className="mt-2 text-2xl font-black text-white">Token contract data</h2>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-gray-400">View contract and token indicators returned by GoPlus. Dust Sweeper does not classify or recommend tokens.</p>

                    <div className="mx-auto mt-7 flex max-w-2xl flex-col gap-3 sm:flex-row">
                      <div className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/25 shadow-inner shadow-black/20">
                        <input
                          type="text"
                          placeholder="Token contract address (0x...)"
                          value={tokenToScan}
                          onChange={(e) => {
                            setTokenToScan(e.target.value);
                            if (safetyError) setSafetyError('');
                          }}
                          className="h-[56px] w-full bg-transparent px-5 font-mono text-sm text-white outline-none placeholder:text-gray-600"
                        />
                      </div>
                      <button
                        onClick={handleSafetyScan}
                        disabled={safetyStep === 'scanning'}
                        className="inline-flex h-[56px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-6 text-xs font-black uppercase tracking-[0.14em] text-white shadow-[0_14px_32px_rgba(109,40,217,0.30)] transition hover:from-purple-500 hover:to-indigo-500 hover:shadow-[0_16px_38px_rgba(109,40,217,0.42)] focus:outline-none focus:ring-2 focus:ring-purple-400/40 disabled:cursor-not-allowed disabled:opacity-50 shrink-0 sm:min-w-[170px]"
                      >
                        {safetyStep === 'scanning' ? 'Checking...' : 'Scan token →'}
                      </button>
                    </div>

                    {safetyError && (
                      <div className="mx-auto mt-5 max-w-2xl rounded-2xl border border-amber-400/15 bg-amber-400/[0.05] p-4 text-left">
                        <p className="text-sm font-semibold text-amber-200">Unable to verify</p>
                        <p className="mt-1 text-xs leading-5 text-gray-400">{safetyError}</p>
                      </div>
                    )}

                    <p className="mt-5 text-[10px] font-semibold uppercase tracking-widest text-gray-600">Data provided by GoPlus</p>
                  </div>
                ) : (
                  <div className="mx-auto max-w-[900px] space-y-5 animate-in zoom-in-95 duration-500">
                    <div className="rounded-[26px] border border-purple-200/25 bg-gradient-to-b from-[#1b192c] via-[#100f1b] to-[#0c0b13] p-4 text-white shadow-2xl sm:p-7">
                      <RiskOverview data={safetyResult??{}} reset={()=>{setSafetyStep('initial');setSafetyResult(null);setSafetyError('');}}/>

                      {Array.isArray(safetyResult?.networksFound) && safetyResult.networksFound.length > 1 && (
                        <div className="mt-3 rounded-2xl border border-blue-400/10 bg-blue-400/[0.04] p-4 text-left">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-300">Contract found on multiple networks</p>
                          <p className="mt-1 text-xs leading-5 text-gray-400">The same contract address returned data on: {safetyResult.networksFound.map((item: any) => item.name).join(', ')}. The details above are from {safetyResult.detectedNetwork}.</p>
                        </div>
                      )}

                      {Array.isArray(safetyResult?.failedNetworks) && safetyResult.failedNetworks.length > 0 && (
                        <div className="mt-3 rounded-2xl border border-amber-400/10 bg-amber-400/[0.04] p-4 text-left">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Partial network check</p>
                          <p className="mt-1 text-xs leading-5 text-gray-400">GoPlus could not return data for: {safetyResult.failedNetworks.join(', ')}. The displayed data may therefore be incomplete.</p>
                        </div>
                      )}

                      <div className="mt-5 rounded-2xl border border-white/[0.06] bg-black/20 p-4 text-left">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Verify independently</p>
                        <p className="mt-1 text-xs leading-5 text-gray-400">GoPlus is a third-party data source. Data can be incomplete or inaccurate. Dust Sweeper does not classify or recommend tokens.</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {Array.isArray(safetyResult?.networksFound) && safetyResult.networksFound.map((item: any) => (
                            <a
                              key={item.id}
                              href={`${({ '1':'https://etherscan.io/address/', '56':'https://bscscan.com/address/', '137':'https://polygonscan.com/address/', '42161':'https://arbiscan.io/address/', '10':'https://optimistic.etherscan.io/address/', '8453':'https://basescan.org/address/' } as Record<string,string>)[item.id] || ''}${tokenToScan}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-300 transition hover:bg-white/10 hover:text-white"
                            >
                              View {item.name} contract ↗
                            </a>
                          ))}
                        </div>
                      </div>

                      {safetyResult && (
                        <div className="mt-7 rounded-2xl border border-amber-400/20 p-4">
                          <p className="font-bold text-amber-100">A risk scan is not a recommendation to buy.</p>
                          <p className="mt-2 text-sm leading-6 text-gray-300">Data may be incomplete and a token may be impossible to sell. Review the network, contract and every warning before choosing a trade.</p>
                          {(safetyResult.isHoneypot === '1' || safetyResult.isBlacklisted === '1') ? (
                            <p className="mt-3 text-sm font-semibold text-red-300">A honeypot or blacklist signal was reported. The purchase widget is not shown for this result.</p>
                          ) : (
                            <>
                              <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 text-sm text-gray-300"><input type="checkbox" checked={safetyAcknowledged} onChange={e => setSafetyAcknowledged(e.target.checked)} className="mt-1 h-5 w-5" />I understand that this scan does not establish safety or sellability. Show trade options.</label>
                              {safetyAcknowledged && <div className="mt-4 rounded-2xl border border-white/10 bg-[#09090b]"><p className="p-4 text-sm text-gray-400">Review the amount you receive and the transaction details before confirming.</p><LiFiWidget integrator="DustSweeper" config={safetyBuyConfig as any} /></div>}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

        </div>

        {/* Footer notices are relevant after scanning, not on the landing form. */}
        {activeTab==='finder' && scanStep === 'result' && <div className="mt-5 grid gap-3 text-sm leading-relaxed text-gray-400 md:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4"><span className="mr-2">ℹ️</span>All wallet assets with a positive balance are shown regardless of value. Tokens with no reliable price or liquidity may still be unavailable for routing.</div>
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4"><span className="mr-2">⚠️</span>If you see “No Routes Available”, LI.FI may not have an executable route for that asset or amount. Dust Sweeper does not impose a $1 minimum.</div>
        </div>}

        <footer className="py-8 text-center">
          <p className="text-[10px] uppercase tracking-[0.2em] text-gray-700">Dust Sweeper · Recover · Swap · Bridge · Verify</p>
        </footer>
      </main>
    </div>
  );
}

function WalletResults({assets,address,total,review}:{
  assets:any[];address:string;total:string;review:()=>void;
}) {
  const [selected,setSelected]=useState('');
  const [query,setQuery]=useState('');
  const [limit,setLimit]=useState(10);
  const networks = [...new Set(assets.map(finderNetwork))].map(name=>{
    const tokens=assets.filter(t=>finderNetwork(t)===name);
    return {name,count:tokens.length,value:getPricedAssetsValue(tokens),priced:tokens.some(t=>Number(t.priceUsd)>0)};
  }).sort((a,b)=>b.value-a.value);
  const network=networks.some(n=>n.name===selected)?selected:'';
  const priced=assets.filter(t=>Number(t.priceUsd)>0);
  const dust=priced.filter(t=>Number(t.valueUsd)>0 && Number(t.valueUsd)<5);
  const matches=visibleAssets(assets,{network:network||'all',search:query,price:'all'},finderNetwork,getTokenDisplay);
  function filter(name:string) { setSelected(name); setQuery(''); setLimit(10); }
  return <section aria-label="Wallet results" className="mx-auto max-w-[900px] space-y-4">
    <div className="rounded-[26px] border border-purple-200/25 bg-gradient-to-b from-[#1b192c] via-[#100f1b] to-[#0c0b13] p-4 text-white sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-bold text-purple-200"><ToolIcon name="alchemy"/>Wallet overview</h3>
        <span className="font-mono text-sm text-gray-300">{shortAddr(address)}</span>
      </div>
      <div className="mt-4 text-center">
        <p className="text-gray-200">Estimated portfolio value</p>
        <div className="flex items-center justify-center">
          <ValueWave/>
          <strong className="max-w-[90%] break-all bg-gradient-to-b from-fuchsia-200 to-purple-500 bg-clip-text px-2 text-[clamp(2rem,10vw,5rem)] font-extrabold leading-tight tracking-tight text-transparent tabular-nums">
            {priced.length ? <AnimatedAmount value={Number(total)}/> : <span className="text-xl">{assets.length?'No prices available':'No balances found'}</span>}
          </strong>
          <div className="flex min-w-0 flex-1 -scale-x-100"><ValueWave/></div>
        </div>
        <p className="mt-1 text-sm">{assets.length} asset{assets.length===1?'':'s'} across {networks.length} network{networks.length===1?'':'s'}</p>
        {assets.length>priced.length && <p className="mt-1 text-xs text-amber-200">{assets.length-priced.length} without a USD price, excluded from the estimate</p>}
        {priced.length>0 && <div className="mx-auto mt-5 grid max-w-xl grid-cols-2 gap-3">
          {([['Dust under $5',getPricedAssetsValue(dust)],['Other assets',getPricedAssetsValue(priced.filter(t=>Number(t.valueUsd)>=5))]] as const).map(([label,value])=>
            <div key={label} className="rounded-2xl border border-purple-300/30 bg-white/[0.025] p-3 text-sm text-purple-100">{label}<strong className="block break-all text-xl text-white sm:text-2xl">{summaryUsd(value)}</strong></div>)}
        </div>}
      </div>
      {networks.length>0 && <>
        <div className="mb-2 mt-5 flex items-center justify-between gap-2"><h4 className="font-bold">Filter by network</h4>
          <button type="button" aria-pressed={!network} onClick={()=>filter('')} className="min-h-11 text-sm text-purple-300 underline underline-offset-4">All networks</button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {networks.map(n=><button key={n.name} type="button" onClick={()=>filter(network===n.name?'':n.name)} aria-pressed={network===n.name}
            className="flex min-h-14 cursor-pointer items-center gap-2 rounded-2xl border border-white/15 bg-white/[.025] px-3 py-2 text-sm hover:border-purple-400 aria-pressed:border-purple-400 aria-pressed:bg-purple-500/20">
            <NetworkMark name={n.name}/><span className="min-w-0 flex-1 break-words text-left font-semibold">{n.name} <span className="text-xs font-normal text-gray-400">({n.count})</span></span>
            <strong className="max-w-[42%] break-all">{n.priced?summaryUsd(n.value):'No price'}</strong>
            <span aria-hidden="true" className="text-purple-300">{network===n.name?'✓':'›'}</span>
          </button>)}
        </div>
      </>}
      {dust.length>0 && <button type="button" onClick={review} className="mt-5 w-full rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-4 font-bold hover:brightness-110">Review this wallet in Dust Finder →</button>}
    </div>
    {assets.length>0 && <div className="rounded-[24px] border border-white/10 bg-[#100f19] p-3 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold">{network||'All assets'} <span className="text-sm text-purple-300">({matches.length})</span></h3>
        <input aria-label="Search wallet assets" type="search" value={query} placeholder="Search name or symbol" onChange={e=>{setQuery(e.target.value);setLimit(10);}} className="min-h-11 w-full rounded-xl border border-white/15 bg-black/20 px-3 text-white sm:w-64"/>
      </div>
      <div className="space-y-2">
        {matches.length===0 && <p className="p-4 text-center text-gray-300">No matching assets</p>}
        {matches.slice(0,limit).map((token,i)=>{
          const displayToken=getTokenDisplay(token),networkName=finderNetwork(token),tokenAmount=getTokenBalanceNumber(token);
          return <div key={i} className="@container rounded-2xl border border-white/10 bg-white/[0.025] p-4">
            <div className="grid grid-cols-2 items-center gap-3 @[480px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
                    <div className="col-span-2 min-w-0 @[480px]:col-span-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <bdi className="max-w-full truncate text-lg font-bold text-white" title={displayToken.symbol}>{displayToken.symbol}</bdi>
                        {![displayToken.symbol,networkName,'unknown','unknown token','native token'].some(text=>text.trim().toLowerCase()===displayToken.name.trim().toLowerCase()) &&
                          <bdi className="max-w-full truncate text-sm text-gray-400" title={displayToken.name}>{displayToken.name}</bdi>}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-gray-300 [&_svg]:size-4">
                        <NetworkMark name={networkName}/>{networkName}
                      </div>
                    </div>
                    <div className="min-w-0 @[480px]:text-right">
                      <p className="text-xs text-gray-400">Balance</p>
                      <p className="mt-1 break-all font-medium text-white tabular-nums">{displayAssetAmount(tokenAmount)}</p>
                    </div>
                    <div className="min-w-0 text-right @[480px]:pr-3">
                      <p className="text-xs text-gray-400">Est. value</p>
                      {Number(token?.priceUsd || 0)>0 ?
                        <p className="mt-1 break-all font-semibold text-white tabular-nums">${formatUsd(token.valueUsd)}</p> :
                        <p className="mt-1 text-sm text-gray-400">No price</p>}
                    </div>
            </div>
          </div>;
        })}
      </div>
      {matches.length>limit && <button type="button" onClick={()=>setLimit(n=>n+20)} className="mt-3 min-h-12 w-full rounded-xl border border-white/15 text-sm font-semibold hover:bg-white/5">Show more assets · {limit} of {matches.length}</button>}
    </div>}
  </section>;
}


function RiskOverview({data,reset}:{data:any;reset:()=>void}) {
  const palette={
    alert:'border-rose-400/40 bg-rose-500/10 text-rose-300',
    review:'border-amber-400/30 bg-amber-400/[0.07] text-amber-200',
    clear:'border-emerald-400/25 bg-emerald-400/[0.06] text-emerald-300',
    unknown:'border-white/15 bg-white/5 text-gray-300',
  };
  const tests = [
    ['isHoneypot','Honeypot','Selling may be blocked.','No sell trap reported.','alert'],
    ['isBlacklisted','Blacklist','The contract can block specific addresses.','No address blocking reported.','alert'],
    ['isMintable','Minting','New tokens can increase supply.','No minting function reported.','review'],
    ['transferPausable','Transfer pause','Transfers can be suspended.','No pause function reported.','review'],
    ['hiddenOwner','Hidden owner','Control may remain with an undisclosed owner.','No hidden owner reported.','alert'],
    ['isProxy','Proxy contract','The contract logic may change.','No proxy reported.','review'],
    ['isOpenSource','Open source','Source code is available for inspection.','Source code is not public.','review'],
  ] as const;
  const checks=tests.map(([key,title,yesText,noText,severity])=>{
    const yes=data[key]==='1', no=data[key]==='0';
    const issue=key==='isOpenSource'?no:yes;
    const tone= !yes&&!no ? 'unknown' : issue ? severity : 'clear';
    return {title,answer:yes?'Yes':no?'No':'No data',detail:yes?yesText:no?noText:'GoPlus did not report this check.',tone} as const;
  });
  const order={alert:0,review:1,unknown:2,clear:3};
  checks.sort((a,b)=>order[a.tone]-order[b.tone]);
  const alerts=checks.filter(c=>c.tone==='alert');
  const review=checks.filter(c=>c.tone==='review');
  const taxes=['buyTax','sellTax'].map(key=>{
    const raw=String(data[key]??'').trim();
    const n=Number(raw)*100;
    return raw && Number.isFinite(n) && n>=0 ? n : null;
  });
  const incomplete=checks.some(c=>c.tone==='unknown') || taxes.includes(null);
  const tone=alerts.length?'alert':review.length||taxes.some(n=>n!==null&&n>0)?'review':incomplete?'unknown':'clear';
  const heading=alerts.length?'Contract warnings':tone==='review'?'Details to review':incomplete?'Incomplete scan':'No warnings in these checks';
  const description=alerts.length?alerts.map(c=>c.detail).join(' '):review.length?review.map(c=>c.detail).join(' '):tone==='review'?'GoPlus reports a tax on trades. Check the amounts below.':incomplete?'Some contract data is missing.':'These checks cannot guarantee that the token can be sold.';
  const network=data.detectedNetwork==='BNB Chain'?'BNB Smart Chain':data.detectedNetwork;
  const symbol=String(data.tokenSymbol||'').trim(), name=String(data.tokenName||'').trim();
  return <section aria-label="Scam scan results" className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-widest text-purple-300">Scam Scan · GoPlus</p>
        <h3 className="mt-1 break-all text-2xl font-bold"><bdi>{symbol||name||'Token scan'}</bdi>
          {name&&symbol&&name.toLowerCase()!==symbol.toLowerCase()&& <bdi className="ml-2 text-base font-normal text-gray-300">{name}</bdi>}
        </h3>
      </div>
      <button onClick={reset} className="min-h-11 rounded-xl border border-purple-300/30 bg-purple-500/10 px-4 text-sm font-semibold text-purple-100 hover:bg-purple-500/20">Scan another</button>
    </div>
    <div className={`flex items-start gap-3 rounded-2xl border p-4 sm:p-5 ${palette[tone]}`}>
      <svg aria-hidden="true" className="size-9 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M12 2 3 6v6q0 6 9 10 9-4 9-10V6z"/><path d="M12 7v5m0 4v.2"/></svg>
      <div><h4 className="text-xl font-bold">{heading}</h4><p className="mt-1 text-sm leading-6 text-gray-100">{description}</p></div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="flex items-center gap-2 font-semibold [&_svg]:size-6">{network&&<NetworkMark name={network}/>}{network||'Network unknown'}</span>
      <span className="text-gray-300">Holders <strong className="ml-1 text-white">{data.holderCount!=null && /^\d+$/.test(String(data.holderCount))?Number(data.holderCount).toLocaleString('en-US'):'No data'}</strong></span>
    </div>
    <div className="grid grid-cols-2 gap-3">
      {taxes.map((tax,i)=><div key={i} className="rounded-2xl border border-purple-300/20 bg-purple-500/[0.06] p-3 text-center sm:p-4">
        <p className="text-sm text-purple-100">{i?'Sell tax':'Buy tax'}</p>
        <strong className={`mt-1 block break-all text-2xl ${tax===null?'text-gray-400':tax>0?'text-amber-200':'text-white'}`}>{tax===null?'No data':tax>0&&tax<0.1?'<0.1%':tax.toFixed(1)+'%'}</strong>
      </div>)}
    </div>
    <div>
      <h4 className="mb-3 text-lg font-bold">Contract checks</h4>
      <div className="grid gap-2 sm:grid-cols-2">
        {checks.map(c=><div key={c.title} className={`rounded-2xl border p-3 sm:p-4 sm:last:col-span-2 ${palette[c.tone]}`}>
          <div className="flex flex-wrap items-center justify-between gap-1 text-sm font-semibold">
            <span className="text-white">{c.title}</span>
            <span>{c.tone==='clear'?'✓':c.tone==='unknown'?'?':'⚠'} {c.answer}</span>
          </div>
          <p className="mt-1 text-sm text-gray-300">{c.detail}</p>
        </div>)}
      </div>
    </div>
  </section>;
}
