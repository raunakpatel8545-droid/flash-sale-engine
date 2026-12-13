import { NextRequest, NextResponse } from "next/server";
import { getFlashSaleEngine } from "@/lib/engine";
import { isGatewayAvailable, reserveViaGateway } from "@/lib/backend-client";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const userName = body.userName?.trim() || "Anonymous Shopper";
    const userId =
      body.userId || `user_${Math.random().toString(36).substring(2, 8)}`;
    const userType = body.userType === "BOT" ? "BOT" : "HUMAN";
    const idempotencyKey =
      req.headers.get("x-idempotency-key") ||
      body.idempotencyKey ||
      `idemp_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const authHeader = req.headers.get("authorization");
    const accessToken =
      authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : typeof body.accessToken === "string"
        ? body.accessToken
        : undefined;
    const ip = req.headers.get("x-forwarded-for") || "127.0.0.1";

    if (await isGatewayAvailable()) {
      const gw = await reserveViaGateway({
        userId,
        userName,
        idempotencyKey,
        accessToken,
      });

      const statusText =
        gw.httpStatus === 202
          ? "SUCCESS"
          : gw.httpStatus === 429
          ? "RATE_LIMITED"
          : gw.data?.status === "ALREADY_PURCHASED"
          ? "ALREADY_PURCHASED"
          : "OUT_OF_STOCK";

      return NextResponse.json(
        {
          success: gw.httpStatus === 202,
          status: statusText,
          backendMode: "DISTRIBUTED_SPRING_BOOT",
          idempotencyReplay: gw.replayed,
          idempotencyKey,
          message:
            gw.data?.message ||
            (gw.httpStatus === 202
              ? "202 Accepted: Reserved atomically in Redis; async order queued to Kafka."
              : "Request rejected by gateway/inventory guard."),
          transaction: {
            id: gw.data?.orderId || `tx_${Date.now()}`,
            orderId: gw.data?.orderId || "N/A",
            userId,
            userName,
            userType,
            timestamp: Date.now(),
            status: statusText,
            orderLifecycleStatus: gw.httpStatus === 202 ? "RESERVED" : undefined,
            idempotencyKey,
            latencyMs: gw.data?.latencyMs ?? 0,
            remainingStock: gw.data?.remainingStock ?? 0,
            message: gw.data?.message || statusText,
          },
          remainingStock: gw.data?.remainingStock ?? 0,
          holdExpiresInSeconds: gw.data?.holdExpiresInSeconds ?? 600,
        },
        { status: gw.httpStatus === 429 ? 429 : 200 }
      );
    }

    const engine = getFlashSaleEngine();
    const result = await engine.purchase({
      userId,
      userName,
      userType,
      ip,
    });

    return NextResponse.json({
      success: result.success,
      status: result.status,
      backendMode: "LOCAL_SIMULATION",
      idempotencyKey,
      message: result.message,
      transaction: { ...result.transaction, idempotencyKey },
      remainingStock: result.transaction.remainingStock,
      holdExpiresInSeconds: 600,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: "Internal engine processing error",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
