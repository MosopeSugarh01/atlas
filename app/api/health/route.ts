import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "Atlas HR Platform",
    phase: "Phase 0 — Technical Foundation",
    timestamp: new Date().toISOString(),
  });
}
