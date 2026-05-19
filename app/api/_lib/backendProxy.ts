import { NextResponse } from "next/server";

const DEFAULT_BACKEND_BASE_URLS = ["http://127.0.0.1:8000", "http://localhost:8000"];

function toAbsoluteUrl(value?: string): string | null {
  if (!value) {
    return null;
  }

  try {
    return new URL(value).toString();
  } catch {
    return null;
  }
}

function buildFromBase(baseUrl: string, path: string): string | null {
  const normalizedBase = toAbsoluteUrl(baseUrl);
  if (!normalizedBase) {
    return null;
  }

  try {
    const base = new URL(normalizedBase);
    const basePath = base.pathname.endsWith("/") ? base.pathname.slice(0, -1) : base.pathname;
    const endpointPath = path.startsWith("/") ? path : `/${path}`;
    base.pathname = `${basePath}${endpointPath}`.replace(/\/+/g, "/");
    base.search = "";
    base.hash = "";
    return base.toString();
  } catch {
    return null;
  }
}

function withLoopbackVariants(urlValue: string): string[] {
  const absolute = toAbsoluteUrl(urlValue);
  if (!absolute) {
    return [];
  }

  try {
    const url = new URL(absolute);
    const candidates = [url.toString()];

    if (url.hostname === "localhost") {
      const ip = new URL(url.toString());
      ip.hostname = "127.0.0.1";
      candidates.push(ip.toString());
    }

    if (url.hostname === "127.0.0.1") {
      const host = new URL(url.toString());
      host.hostname = "localhost";
      candidates.push(host.toString());
    }

    return [...new Set(candidates)];
  } catch {
    return [absolute];
  }
}

export function resolveBackendEndpoint(path: string, endpointEnvKeys: string[]): string | null {
  const candidates = resolveBackendEndpointCandidates(path, endpointEnvKeys);
  return candidates[0] ?? null;
}

export function resolveBackendEndpointCandidates(path: string, endpointEnvKeys: string[]): string[] {
  const candidates: string[] = [];

  for (const key of endpointEnvKeys) {
    const endpointValue = process.env[key];
    if (!endpointValue) {
      continue;
    }

    const endpointUrls = withLoopbackVariants(endpointValue);
    for (const endpointUrl of endpointUrls) {
      candidates.push(endpointUrl);
    }
  }

  const baseCandidates = [
    process.env.BACKEND_API_BASE_URL,
    process.env.NEXT_PUBLIC_API_BASE_URL,
    ...(process.env.NODE_ENV === "development" ? DEFAULT_BACKEND_BASE_URLS : []),
  ];

  for (const baseValue of baseCandidates) {
    if (!baseValue) {
      continue;
    }

    const baseVariants = withLoopbackVariants(baseValue);
    for (const base of baseVariants) {
      const built = buildFromBase(base, path);
      if (built) {
        candidates.push(built);
      }

      const apiBuilt = buildFromBase(base, `/api${path}`);
      if (apiBuilt) {
        candidates.push(apiBuilt);
      }
    }
  }

  return [...new Set(candidates)];
}

export async function forwardJsonOrText(upstream: Response): Promise<NextResponse> {
  const contentType = upstream.headers.get("content-type") ?? "application/json";
  const body = await upstream.text();

  return new NextResponse(body, {
    status: upstream.status,
    headers: {
      "content-type": contentType,
    },
  });
}
