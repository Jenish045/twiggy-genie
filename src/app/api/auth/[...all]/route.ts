import { getAuth } from "@/server/auth/config";

export const GET = (request: Request) => { const auth = getAuth(); return auth.handler(request); };
export const POST = (request: Request) => { const auth = getAuth(); return auth.handler(request); };
