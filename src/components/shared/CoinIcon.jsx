import { getCachedImage } from '../../services/coinImageCache';
import useCoinImage from '../../hooks/useCoinImage';
import { inlineFlagSrc } from '../../utils/inlineFlags';
import { tickerCoinKey } from '../../utils/tickerMarks';
import StockLogo from '../stocks/StockLogo';

const SYMBOL_COLORS = {
  BTC: '#f7931a', ETH: '#627eea', SOL: '#9945ff', BNB: '#f3ba2f',
  XRP: '#00aae4', ADA: '#0033ad', DOGE: '#c2a633', AVAX: '#e84142',
  XAU: '#d4af37', XAG: '#c0c0c0', LINK: '#2a5ada', DOT: '#e6007a',
  UNI: '#ff007a', ATOM: '#2e3148', NEAR: '#00c08b', APT: '#00bfa5',
  ARB: '#28a0f0', OP: '#ff0420',
};

function getSymbolColor(symbol) {
  return SYMBOL_COLORS[symbol] || '#6366f1';
}

export function getCoinIcon(pair) {
  return getCachedImage(tickerCoinKey(pair));
}

// A trade's icon: the company logo for a stock trade, the coin image otherwise.
// Callers that render trades pass the trade's assetClass; everything else is crypto.
export default function CoinIcon({ pair, className = 'w-4 h-4', assetClass }) {
  if (assetClass === 'stocks') return <StockLogo symbol={pair} className={className} rounded="rounded-full" />;
  return <CryptoIcon pair={pair} className={className} />;
}

function CryptoIcon({ pair, className = 'w-4 h-4' }) {
  const symbol = tickerCoinKey(pair);
  const flagSrc = inlineFlagSrc(symbol);
  const { url: imageUrl, onError } = useCoinImage(flagSrc ? null : symbol);

  if (!symbol) return null;

  // Flags are bundled. Rendering the file URL waits on a fetch and the icon
  // pops in after the menu is already open.
  if (flagSrc) {
    return (
      <img
        src={flagSrc}
        alt=""
        decoding="sync"
        className={`${className} flex-shrink-0 rounded-full`}
      />
    );
  }

  if (imageUrl) {
    return (
      <img
        key={imageUrl}
        src={imageUrl}
        alt=""
        className={`${className} flex-shrink-0 rounded-full`}
        onError={onError}
      />
    );
  }

  return (
    <span
      className={`${className} flex-shrink-0 inline-flex items-center justify-center rounded-full`}
      style={{ backgroundColor: getSymbolColor(symbol), fontSize: '60%', color: '#fff', fontWeight: 700 }}
    >
      {symbol.slice(0, 2)}
    </span>
  );
}
