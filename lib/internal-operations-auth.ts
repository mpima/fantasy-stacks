import { HttpError } from "@/lib/http-error";

function readBearerToken(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return null;
  }

  return authorization.slice("Bearer ".length).trim();
}

export function assertInternalOperationAuthorized(request: Request) {
  const configuredSecret = process.env.INTERNAL_OPERATIONS_SECRET;

  if (!configuredSecret) {
    if (process.env.NODE_ENV === "production") {
      throw new HttpError(500, "INTERNAL_OPERATIONS_SECRET is required in production.", {
        code: "misconfigured_internal_operations_secret",
      });
    }
    return;
  }

  const bearer = readBearerToken(request);
  const headerSecret = request.headers.get("x-internal-operations-secret");
  if (bearer !== configuredSecret && headerSecret !== configuredSecret) {
    throw new HttpError(401, "Unauthorized", { code: "unauthorized_internal_operation" });
  }
}
