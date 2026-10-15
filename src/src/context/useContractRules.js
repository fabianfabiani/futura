import { useEffect, useState } from 'react';
import binance from '../services/binanceService';

export default function useContractRules(symbol) {
  const [state, setState] = useState({ symbol: '', contract: null, loading: true });
  useEffect(() => {
    let stopped = false;
    let timer;
    const update = async () => {
      try {
        const result = await binance.getContractRules();
        if (stopped) return;
        setState({ symbol, contract: result.symbols.find(s => s.symbol === symbol), contracts: Object.fromEntries(result.symbols.map(s => [s.symbol, s])), at: result.at, loading: false });
      } catch (error) {
        if (stopped) return;
        setState({ symbol, contract: null, loading: false, error: 'No se pudieron consultar las reglas. Se reintentará.' });
      }
      timer = setTimeout(update, 60000);
    };
    update();
    return () => { stopped = true; clearTimeout(timer); };
  }, [symbol]);
  return state.symbol === symbol ? state : { symbol, contract: null, loading: true };
}
