import type { NextRequest } from "next/server";
import { handleAccount } from "../../../server/account-http";

export function POST(request: NextRequest) {
  return handleAccount(request, "browser");
}
