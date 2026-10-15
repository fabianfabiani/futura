import axios from 'axios';

const BASE_URL = 'https://api.binance.com/api/v3';

class BinanceService {
  constructor() {
    this.websocket = null;
    this.priceHistory = new Map();
    this.athHistory = new Map();
  }

  async getSymbolPrice(symbol) {
    try {
      const response = await axios.get(`${BASE_URL}/ticker/price`, {
        params: { symbol }
      });
      return parseFloat(response.data.price);
    } catch (error) {
      console.error(`Error fetching price for ${symbol}:`, error);
      return null;
    }
  }

  async get24hrStats(symbol) {
    try {
      const response = await axios.get(`${BASE_URL}/ticker/24hr`, {
        params: { symbol }
      });
      return {
        volume: parseFloat(response.data.volume),
        priceChange: parseFloat(response.data.priceChange),
        priceChangePercent: parseFloat(response.data.priceChangePercent),
        highPrice: parseFloat(response.data.highPrice),
        lowPrice: parseFloat(response.data.lowPrice),
      };
    } catch (error) {
      console.error(`Error fetching 24hr stats for ${symbol}:`, error);
      return null;
    }
  }

  async getHistoricalData(symbol, interval = '1h', limit = 24) {
    try {
      const response = await axios.get(`${BASE_URL}/klines`, {
        params: {
          symbol,
          interval,
          limit
        }
      });
      return response.data.map(candle => ({
        timestamp: candle[0],
        open: parseFloat(candle[1]),
        high: parseFloat(candle[2]),
        low: parseFloat(candle[3]),
        close: parseFloat(candle[4]),
        volume: parseFloat(candle[5])
      }));
    } catch (error) {
      console.error(`Error fetching historical data for ${symbol}:`, error);
      return null;
    }
  }

  startWebSocket(symbols, onPriceUpdate, onAlert, settings) {
    if (this.websocket) {
      this.websocket.close();
    }

    const symbolStreams = symbols.map(symbol => `${symbol.toLowerCase()}@ticker`);
    const wsUrl = `wss://stream.binance.com:9443/ws/${symbolStreams.join('/')}`;

    this.websocket = new WebSocket(wsUrl);

    this.websocket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      const symbol = data.s;
      const price = parseFloat(data.c);
      const volume = parseFloat(data.v);
      const highPrice = parseFloat(data.h);
      const lowPrice = parseFloat(data.l);
      const priceChange = parseFloat(data.P);

      // Actualizar ATH si es necesario
      if (!this.athHistory.has(symbol) || highPrice > this.athHistory.get(symbol)) {
        this.athHistory.set(symbol, highPrice);
      }

      const ath = this.athHistory.get(symbol);
      const distanceToAth = ((ath - price) / ath) * 100;

      onPriceUpdate({
        symbol,
        price,
        volume,
        highPrice,
        lowPrice,
        priceChange,
        ath,
        distanceToAth,
        timestamp: new Date()
      });

      const percentChange = priceChange * 100;
      const currentPrice = price;

      onAlert({
        type: percentChange > 0 ? 'short' : 'long',
        symbol,
        price: currentPrice,
        volume,
        priceChange: percentChange,
        timestamp: new Date(),
        timeFrame: settings.timeInterval
      });
    };

    this.websocket.onerror = (error) => {
      console.error('WebSocket error:', error);
    };

    this.websocket.onclose = () => {
      console.log('WebSocket connection closed');
      // Intentar reconectar después de 5 segundos
      setTimeout(() => this.startWebSocket(symbols, onPriceUpdate, onAlert, settings), 5000);
    };
  }

  stopWebSocket() {
    if (this.websocket) {
      this.websocket.close();
      this.websocket = null;
    }
  }
}

export default new BinanceService(); 