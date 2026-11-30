import { NextResponse, type NextRequest } from "next/server";
import { badRequest, errorResponse, requireAdmin } from "@/lib/admin-api";
import { listAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

// GET /api/admin/audit?before=<ISO> → newest first, 50 per page
export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;

  const beforeParam = request.nextUrl.searchParams.get("before");
  const before = beforeParam ? new Date(beforeParam) : undefined;
  if (before && Number.isNaN(before.getTime())) return badRequest("Invalid cursor");

  try {
    return NextResponse.json(await listAudit(before));
  } catch (error) {
    return errorResponse(error, "Couldn't load audit log");
  }
}
