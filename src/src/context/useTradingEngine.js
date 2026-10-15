import { useTrading } from './TradingContext';
import { simulationAdapter } from '../services/tradingAdapters';
export default function useTradingEngine(engine) {
  const source = useTrading();
  return engine || simulationAdapter(source);
}
