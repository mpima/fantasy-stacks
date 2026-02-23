import { HttpError } from "@/lib/http-error";

export type TradeSettlementInput = {
  quantity: number;
  price: number;
  sellerQuantity: number;
  buyerQuantity: number;
  buyerAverageCost: number;
  sellerBudget: number;
  buyerBudget: number;
};

export type TradeSettlementResult = {
  cashValue: number;
  sellerQuantityAfter: number;
  buyerQuantityAfter: number;
  buyerAverageCostAfter: number;
  sellerBudgetAfter: number;
  buyerBudgetAfter: number;
};

export function computeTradeSettlement(input: TradeSettlementInput): TradeSettlementResult {
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new HttpError(400, "Trade quantity must be greater than 0");
  }
  if (!Number.isFinite(input.price) || input.price <= 0) {
    throw new HttpError(400, "Trade price must be greater than 0");
  }
  if (input.sellerQuantity < input.quantity) {
    throw new HttpError(400, "Seller has insufficient holdings for this trade");
  }

  const cashValue = input.quantity * input.price;
  if (input.buyerBudget < cashValue) {
    throw new HttpError(400, "Buyer has insufficient budget for this trade");
  }

  const sellerQuantityAfter = input.sellerQuantity - input.quantity;
  const buyerQuantityAfter = input.buyerQuantity + input.quantity;
  const buyerAverageCostAfter =
    buyerQuantityAfter <= 0
      ? input.price
      : (input.buyerAverageCost * input.buyerQuantity + input.price * input.quantity) / buyerQuantityAfter;

  return {
    cashValue,
    sellerQuantityAfter,
    buyerQuantityAfter,
    buyerAverageCostAfter,
    sellerBudgetAfter: input.sellerBudget + cashValue,
    buyerBudgetAfter: input.buyerBudget - cashValue,
  };
}
