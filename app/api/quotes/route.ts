import { NextResponse } from "next/server";
import { fetchQuotes } from "@/lib/finnhub";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbolsParam = searchParams.get("symbols");
  if (!symbolsParam) {
    return NextResponse.json({ error: "symbols query param required" }, { status: 400 });
  }

  const symbols = symbolsParam
    .split(",")
    .map((symbol) => symbol.trim().toUpperCase())
    .filter(Boolean);

  if (!symbols.length) {
    return NextResponse.json({ error: "symbols query param required" }, { status: 400 });
  }

  const quotes = await fetchQuotes(symbols);
  return NextResponse.json(quotes);
}
