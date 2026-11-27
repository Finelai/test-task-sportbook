import createClient from "openapi-fetch";
import type { paths, components } from "./generated/openapi";
import type { ApiError } from "./types";

export function createApiClient(fetcher?: typeof fetch) {
  return createClient<paths>({
    baseUrl: window.location.origin,
    ...(fetcher ? { fetch: fetcher } : {}),
  });
}

export const api = createApiClient();

export function toApiError(
  response: Response,
  error: components["schemas"]["Error"],
): ApiError {
  return { status: response.status, code: error.code, message: error.message };
}
