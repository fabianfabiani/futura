import { useEffect, useState } from 'react';
import { subscribeMarkPrices } from '../services/markPrices';

export default function useMarkPrices(symbolKey) {
  const [prices, setPrices] = useState({});
  useEffect(() => {
    setPrices({});
    return subscribeMarkPrices(symbolKey.split(',').filter(Boolean), setPrices);
  }, [symbolKey]);
  return prices;
}
