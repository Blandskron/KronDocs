import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { restoreAuthSession } from "@/entities/auth/model/auth.session.ts";
import {
  clearAuthSession,
  loadAuthSession,
  saveAuthSession,
} from "@/entities/auth/model/auth.storage";
import {
  normalizeAuthUser,
  userStorageScope,
} from "@/entities/auth/model/auth.user";
import type { AuthSession } from "@/entities/auth/model/types.ts";
import {
  authorizationUrl,
  completeAuthorization,
  currentUserRequest,
  endSession,
  renewTokens,
} from "@/features/auth/api/auth.api.ts";
import { errorStatus, toError } from "@/shared/lib/errors.ts";

// KronIAM cambia el token de renovación en cada uso: dos pestañas no pueden usar el mismo.
function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  return navigator.locks
    ? (navigator.locks.request("blandskron.auth.refresh", task) as Promise<T>)
    : task();
}

// Se lee al cargar, antes de que el enrutador cambie la dirección. El código es de
// un solo uso y no debe quedar en el historial.
function takeCallback() {
  if (window.location.pathname !== "/auth/callback") return null;
  const params = new URLSearchParams(window.location.search);
  window.history.replaceState(null, "", "/login");
  return params;
}
let pendingCallback = takeCallback();

export function useAuth() {
  const [auth, setAuth] = useState<AuthSession | null>(() =>
    restoreAuthSession(loadAuthSession()),
  );
  const [loginError, setLoginError] = useState("");
  const [accessDenied, setAccessDenied] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const authRef = useRef(auth);
  authRef.current = auth;
  const generation = useRef(0);
  const mounted = useRef(false);
  const refreshPending = useRef<{
    sessionId: string;
    promise: Promise<string | null>;
  } | null>(null);
  const readAuthSession = useCallback(() => authRef.current, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (auth) {
      saveAuthSession(auth);
    } else {
      clearAuthSession();
    }
  }, [auth]);

  const replaceSession = useCallback((next: AuthSession | null) => {
    authRef.current = next;
    setAuth(next);
  }, []);

  const authenticate = useCallback(
    async (task: (isCurrent: () => boolean) => Promise<void>) => {
      const operation = ++generation.current;
      const isCurrent = () =>
        mounted.current && operation === generation.current;
      setIsAuthenticating(true);
      setLoginError("");
      setAccessDenied(false);
      try {
        await task(isCurrent);
      } catch (caught) {
        if (!isCurrent()) return;
        setAccessDenied(errorStatus(caught) === 403);
        setLoginError(toError(caught).message);
      }
      if (isCurrent()) setIsAuthenticating(false);
    },
    [],
  );

  const login = useCallback(
    () =>
      authenticate(async (isCurrent) => {
        const url = await authorizationUrl();
        if (isCurrent()) window.location.assign(url);
      }),
    [authenticate],
  );

  const completeLogin = useCallback(
    (params: URLSearchParams) =>
      authenticate(async (isCurrent) => {
        const tokens = await completeAuthorization(params);
        const user = normalizeAuthUser(await currentUserRequest(tokens.access));
        if (!isCurrent()) return;
        replaceSession({ ...tokens, sessionId: crypto.randomUUID(), user });
      }),
    [authenticate, replaceSession],
  );

  useEffect(() => {
    if (!pendingCallback) return;
    const params = pendingCallback;
    pendingCallback = null;
    void completeLogin(params);
  }, [completeLogin]);

  const refreshAccessToken = useCallback(
    (rejectedAccess?: string | null): Promise<string | null> => {
      const expected = authRef.current;
      if (!expected?.refresh) return Promise.resolve(null);
      if (rejectedAccess && rejectedAccess !== expected.access)
        return Promise.resolve(expected.access);
      const { sessionId } = expected;
      if (refreshPending.current?.sessionId === sessionId)
        return refreshPending.current.promise;
      const isCurrent = () =>
        mounted.current && authRef.current?.sessionId === sessionId;
      const promise = withRefreshLock(async () => {
        if (!isCurrent()) return null;
        const stored = restoreAuthSession(loadAuthSession());
        const renewed =
          stored?.sessionId === sessionId && stored.access !== expected.access
            ? { access: stored.access, refresh: stored.refresh }
            : await renewTokens(expected.refresh);
        if (!isCurrent() || !authRef.current) return null;
        const next = { ...authRef.current, ...renewed };
        saveAuthSession(next);
        replaceSession(next);
        return next.access;
      })
        .catch(() => {
          if (isCurrent()) replaceSession(null);
          return null;
        })
        .finally(() => {
          if (refreshPending.current?.promise === promise)
            refreshPending.current = null;
        });
      refreshPending.current = { sessionId, promise };
      return promise;
    },
    [replaceSession],
  );

  // El espacio, el rol y los permisos vigentes: al cargar y en cada renovación.
  const access = auth?.access;
  useEffect(() => {
    if (!access) return;
    const isCurrent = () =>
      mounted.current && authRef.current?.access === access;
    currentUserRequest(access)
      .then((user) => {
        if (isCurrent() && authRef.current)
          replaceSession({ ...authRef.current, user: normalizeAuthUser(user) });
      })
      .catch((error) => {
        if (!isCurrent()) return;
        if (errorStatus(error) === 401) void refreshAccessToken(access);
        if (errorStatus(error) === 403) {
          generation.current++;
          replaceSession(null);
          setAccessDenied(true);
          setLoginError(toError(error).message);
        }
      });
  }, [access, refreshAccessToken, replaceSession]);

  const logout = useCallback(() => {
    const refresh = authRef.current?.refresh;
    const operation = ++generation.current;
    replaceSession(null);
    clearAuthSession();
    setIsAuthenticating(false);
    setLoginError("");
    setAccessDenied(false);
    Promise.resolve()
      .then(() => endSession(refresh))
      .then((url) => {
        if (url && operation === generation.current)
          window.location.assign(url);
      })
      .catch(() => {});
  }, [replaceSession]);

  const currentUser = auth?.user ?? null;
  const storageScope = useMemo(
    () => userStorageScope(currentUser),
    [currentUser],
  );

  return useMemo(
    () => ({
      auth,
      currentUser,
      storageScope,
      isAuthenticated: Boolean(auth),
      isAuthenticating,
      loginError,
      accessDenied,
      login,
      refreshAccessToken,
      logout,
      readAuthSession,
    }),
    [
      auth,
      currentUser,
      storageScope,
      isAuthenticating,
      loginError,
      accessDenied,
      login,
      refreshAccessToken,
      logout,
      readAuthSession,
    ],
  );
}
