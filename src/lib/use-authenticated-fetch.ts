"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef } from "react";

export type AuthenticatedFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export function useAuthenticatedFetch() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);
  const authenticatedFetch = useCallback<AuthenticatedFetch>(async (input, init) => {
    if (!isLoaded || !isSignedIn) throw new Error("Your session expired. Sign in again to continue.");
    const token = await getTokenRef.current();
    if (!token) throw new Error("Your session expired. Sign in again to continue.");
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(input, { ...init, headers, credentials: "same-origin", cache: "no-store" });
  }, [isLoaded, isSignedIn]);

  return { authenticatedFetch, isLoaded, isSignedIn };
}
