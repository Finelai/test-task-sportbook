import type { components } from "./generated/openapi";

type Schemas = components["schemas"];
export type LineSnapshot = Schemas["LineSnapshot"];
export type Match = Schemas["Match"];
export type MatchUpdated = Schemas["MatchUpdated"];
export type Offer = Schemas["Offer"];
export type Bet = Schemas["Bet"];
export type WalletBalance = Schemas["WalletBalance"];
export type ApiError = Schemas["Error"] & { status: number };
