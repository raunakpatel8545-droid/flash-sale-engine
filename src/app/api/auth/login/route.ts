import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { isGatewayAvailable, issueJwtViaGateway } from "@/lib/backend-client";

function signLocalDemoJwt(userId: string, ttlSeconds = 3600): string {
  const secret =
    process.env.JWT_SECRET ||
    "flashsale-super-secret-256bit-signing-key-2026";
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" })
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, iat: now, exp: now + ttlSeconds })
  ).toString("base64url");
  const signingInput = `${header}.${payload}`;
  const signature = crypto
    .createHmac("sha256", secret)
    .update(signingInput)
    .digest("base64url");
  return `${signingInput}.${signature}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawName = String(body.userId || body.displayName || "").trim();
    if (!rawName) {
      return NextResponse.json(
        { success: false, message: "Please enter a name or email to sign in." },
        { status: 400 }
      );
    }

    const userId = rawName;
    if (await isGatewayAvailable()) {
      const tokenData = await issueJwtViaGateway(userId);
      return NextResponse.json({
        success: true,
        source: "SPRING_CLOUD_GATEWAY",
        ...tokenData,
      });
    }

    return NextResponse.json({
      success: true,
      source: "LOCAL_FALLBACK",
      tokenType: "Bearer",
      userId,
      expiresInSeconds: 3600,
      accessToken: signLocalDemoJwt(userId, 3600),
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: "Failed to issue JWT session",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
