import { withAuth } from "@/lib/api";
import { rotate } from "@/server/http/settings-brain";

export const dynamic = "force-dynamic";

export const POST = withAuth(rotate);
