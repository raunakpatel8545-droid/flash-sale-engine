import { NextResponse } from "next/server";
import { getFlashSaleEngine } from "@/lib/engine";
import {
  fetchDistributedState,
  isGatewayAvailable,
} from "@/lib/backend-client";

export async function GET() {
  if (await isGatewayAvailable()) {
    try {
      const distributed = await fetchDistributedState();
      return NextResponse.json(distributed);
    } catch {
      // Fall back to local engine if gateway transitions mid-request
    }
  }

  const engine = getFlashSaleEngine();
  const state = engine.getState();
  return NextResponse.json({
    backendMode: "LOCAL_SIMULATION",
    ...state,
  });
}
