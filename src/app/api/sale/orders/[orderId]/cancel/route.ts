import { NextRequest, NextResponse } from "next/server";
import { getFlashSaleEngine } from "@/lib/engine";
import {
  cancelOrderViaGateway,
  isGatewayAvailable,
} from "@/lib/backend-client";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await context.params;

  if (await isGatewayAvailable()) {
    const res = await cancelOrderViaGateway(orderId);
    return NextResponse.json(res.data, { status: res.status });
  }

  const ok = await getFlashSaleEngine().cancelOrder(orderId);
  if (!ok) {
    return NextResponse.json(
      { success: false, status: "CANNOT_COMPENSATE", message: "Order not in RESERVED state." },
      { status: 409 }
    );
  }
  return NextResponse.json({
    success: true,
    status: "COMPENSATED",
    orderId,
    message: "Saga rollback triggered: +1 stock restored.",
  });
}
