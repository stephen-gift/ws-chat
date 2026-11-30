// Better Auth endpoints: /api/auth/sign-in/social, /api/auth/callback/google, /api/auth/sign-out, ...
import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";

export const { GET, POST } = toNextJsHandler((request) => getAuth().handler(request));
