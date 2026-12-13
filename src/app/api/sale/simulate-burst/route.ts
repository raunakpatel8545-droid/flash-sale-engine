import { NextRequest, NextResponse } from "next/server";
import { getFlashSaleEngine } from "@/lib/engine";
import {
  fetchDistributedState,
  isGatewayAvailable,
  reserveViaGateway,
} from "@/lib/backend-client";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const concurrency = Math.min(Math.max(Number(body.concurrency) || 100, 1), 2000);
    const botRatio = Math.min(Math.max(Number(body.botRatio) ?? 0.5, 0), 1);
    const jitterMs = Math.min(Math.max(Number(body.jitterMs) || 0, 0), 500);

    if (await isGatewayAvailable()) {
      const startTime = performance.now();
      let succCount = 0;
      let oosCount = 0;
      let rlCount = 0;

      const requests = Array.from({ length: concurrency }, (_, index) => {
        const isBot = Math.random() < botRatio;
        const userId = isBot
          ? `bot_${index % 10}`
          : `human_${Date.now()}_${index}_${Math.random().toString(36).substring(2, 6)}`;
        return {
          userId,
          userName: userId,
          idempotencyKey: `burst-${Date.now()}-${index}-${Math.random().toString(36).substring(2, 7)}`,
        };
      });

      await Promise.all(
        requests.map(async (r) => {
          if (jitterMs > 0) {
            await new Promise((res) => setTimeout(res, Math.random() * jitterMs));
          }
          const gw = await reserveViaGateway(r);
          if (gw.httpStatus === 202) succCount++;
          else if (gw.httpStatus === 429) rlCount++;
          else oosCount++;
        })
      );

      const durationMs = Math.max(1, Math.round(performance.now() - startTime));
      const tps = Math.round(concurrency / (durationMs / 1000));
      const state = await fetchDistributedState();

      return NextResponse.json({
        success: true,
        backendMode: "DISTRIBUTED_SPRING_BOOT",
        summary: {
          durationMs,
          requestsExecuted: concurrency,
          successful: succCount,
          outOfStock: oosCount,
          rateLimited: rlCount,
          oversoldCount: state.audit.oversoldCount,
          tps,
        },
        audit: state.audit,
        metrics: { ...state.metrics, currentTps: tps, peakTps: tps },
        remainingStock: state.product.availableStock,
      });
    }

    const engine = getFlashSaleEngine();
    const result = await engine.simulateBurst({
      concurrency,
      botRatio,
      jitterMs,
    });

    const currentState = engine.getState();

    return NextResponse.json({
      success: true,
      backendMode: "LOCAL_SIMULATION",
      summary: result,
      audit: currentState.audit,
      metrics: currentState.metrics,
      remainingStock: currentState.product.availableStock,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: "Simulation failed",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
