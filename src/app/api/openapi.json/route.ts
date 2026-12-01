import { NextResponse } from "next/server";
import { openApiSpec } from "@/lib/openapi";

// GET /api/openapi.json → the OpenAPI 3.1 spec (rendered by Swagger UI at /docs).
export function GET() {
  return NextResponse.json(openApiSpec);
}
