import { platformRoute } from "@/lib/http/platformRoute";
import { productionAuthDeps } from "@/features/platform/infrastructure/productionPlatformApi";
import { submitMobileFeedback } from "@/features/riders/application/mobileFeedback";

export async function POST(request: Request) {
  return platformRoute({
    request,
    capability: "rewards.catalog.read",
    authDeps: productionAuthDeps,
    handle: submitMobileFeedback,
  });
}
