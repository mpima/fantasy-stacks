import { fetchQuotes } from '@/lib/finnhub';
import { HttpError } from '@/lib/http-error';
import { runApiRoute } from '@/lib/api/response';

export async function GET(request: Request) {
  return runApiRoute({
    request,
    component: 'quotes-route',
    event: 'get_quotes',
    handler: async () => {
      const { searchParams } = new URL(request.url);
      const symbolsParam = searchParams.get('symbols');
      if (!symbolsParam) {
        throw new HttpError(400, 'symbols query param required', { code: 'invalid_request' });
      }

      const symbols = symbolsParam
        .split(',')
        .map((symbol) => symbol.trim().toUpperCase())
        .filter(Boolean);

      if (!symbols.length) {
        throw new HttpError(400, 'symbols query param required', { code: 'invalid_request' });
      }

      const quotes = await fetchQuotes(symbols);
      return {
        data: quotes,
      };
    },
  });
}
