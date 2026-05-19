export const runtime = "nodejs";
export const maxDuration = 30;

import { NextResponse } from "next/server";
import {
  forwardJsonOrText,
  getBackendConfigurationError,
  resolveBackendEndpointCandidates,
} from "@/app/api/_lib/backendProxy";

export async function GET() {
  const configurationError = getBackendConfigurationError("/students");
  if (configurationError) {
    return NextResponse.json({ detail: configurationError }, { status: 500 });
  }

  const targetUrls = resolveBackendEndpointCandidates("/students", ["STUDENTS_URL"]);
  if (targetUrls.length === 0) {
    return NextResponse.json(
      { detail: "Backend students endpoint is not configured." },
      { status: 500 }
    );
  }

  let lastResponse: Response | null = null;
  for (const targetUrl of targetUrls) {
    try {
      const upstream = await fetch(targetUrl, {
        method: "GET",
        cache: "no-store",
      });

      lastResponse = upstream;

      if (upstream.status !== 404) {
        return forwardJsonOrText(upstream);
      }
    } catch {
      // Continue trying fallback URLs when one candidate is unreachable.
      continue;
    }
  }

  if (lastResponse) {
    return forwardJsonOrText(lastResponse);
  }

  return NextResponse.json(
    { detail: `Cannot reach backend students endpoint. Tried: ${targetUrls.join(", ")}.` },
    { status: 502 }
  );
}

function buildDeleteCandidates(targetUrl: string): string[] {
  try {
    const url = new URL(targetUrl);
    const path = url.pathname;
    const candidates = [
      targetUrl,
      targetUrl,
      `${url.origin}${path.replace(/\/$/, "")}/delete`,
      `${url.origin}${path.replace(/\/$/, "")}/remove`,
      `${url.origin}/delete-students`,
      `${url.origin}/api/delete-students`,
    ];

    return [...new Set(candidates)];
  } catch {
    return [targetUrl];
  }
}

export async function DELETE(request: Request) {
  const configurationError = getBackendConfigurationError("/students");
  if (configurationError) {
    return NextResponse.json({ detail: configurationError }, { status: 500 });
  }

  const targetUrls = resolveBackendEndpointCandidates("/students", ["STUDENTS_URL"]);
  if (targetUrls.length === 0) {
    return NextResponse.json(
      { detail: "Backend students endpoint is not configured." },
      { status: 500 }
    );
  }

  const payload = await request
    .json()
    .catch(() => ({ names: [] as string[] }));

  let lastResponse: Response | null = null;

  for (const targetUrl of targetUrls) {
    try {
      const candidates = buildDeleteCandidates(targetUrl);

      for (const candidateUrl of candidates) {
        const useDeleteMethod = candidateUrl === targetUrl;
        const upstream = await fetch(candidateUrl, {
          method: useDeleteMethod ? "DELETE" : "POST",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify(payload),
          cache: "no-store",
        });

        lastResponse = upstream;

        if (upstream.status !== 404 && upstream.status !== 405) {
          return forwardJsonOrText(upstream);
        }
      }
    } catch {
      // Continue trying fallback URLs when one candidate is unreachable.
      continue;
    }
  }

  if (lastResponse) {
    return forwardJsonOrText(lastResponse);
  }

  return NextResponse.json(
    { detail: `Cannot reach backend students delete endpoint. Tried: ${targetUrls.join(", ")}.` },
    { status: 502 }
  );
}
