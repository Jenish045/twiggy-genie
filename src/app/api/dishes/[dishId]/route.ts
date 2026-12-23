import { getDish } from "@/server/commerce/service";
import { handleApiError } from "@/server/http";

export async function GET(_request: Request, { params }: { params: Promise<{ dishId: string }> }) {
  try { const { dishId } = await params; return Response.json(await getDish(dishId)); }
  catch (error) { return handleApiError(error); }
}
