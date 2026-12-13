import { NextRequest, NextResponse } from "next/server";
import { getFlashSaleEngine } from "@/lib/engine";
import {
  fetchDistributedState,
  isGatewayAvailable,
  warmupViaGateway,
} from "@/lib/backend-client";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const stock = Math.min(Math.max(Number(body.stock) || 100, 1), 5000);

    if (await isGatewayAvailable()) {
      await warmupViaGateway(stock);
      const state = await fetchDistributedState();
      return NextResponse.json({
        success: true,
        backendMode: "DISTRIBUTED_SPRING_BOOT",
        message: `Redis warmed up from MySQL with ${stock} units.`,
        state,
      });
    }

    const engine = getFlashSaleEngine();
    engine.reset(stock);

    return NextResponse.json({
      success: true,
      backendMode: "LOCAL_SIMULATION",
      message: `Engine reset successfully with ${stock} units.`,
      state: { backendMode: "LOCAL_SIMULATION", ...engine.getState() },
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: "Failed to reset engine",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
