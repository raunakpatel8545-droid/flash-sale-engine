import { NextRequest, NextResponse } from "next/server";
import { getFlashSaleEngine } from "@/lib/engine";
import {
  confirmOrderViaGateway,
  isGatewayAvailable,
} from "@/lib/backend-client";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await context.params;

  if (await isGatewayAvailable()) {
    const res = await confirmOrderViaGateway(orderId);
    return NextResponse.json(res.data, { status: res.status });
  }

  const ok = getFlashSaleEngine().confirmOrder(orderId);
  if (!ok) {
    return NextResponse.json(
      { success: false, status: "CANNOT_CONFIRM", message: "Order not in RESERVED state." },
      { status: 409 }
    );
  }
  return NextResponse.json({
    success: true,
    status: "CONFIRMED",
    orderId,
    message: "Payment captured and order confirmed.",
  });
}
