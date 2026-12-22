import {
  renewKronIam,
  fetchOidcDiscovery,
  buildRpInitiatedLogoutUrl,
} from "../lib/kroniam-oidc";
import { env } from "@/app/config/env.ts";
import type {
  AuthSession,
  BearerAuthSession,
  Credentials,
} from "@/entities/auth/model/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  clearAuthSession,
  loadAuthSession,
  saveAuthSession,
} from "@/entities/auth/model/auth.storage";
import {
  createCookieSession,
  isCookieSession,
  restoreAuthSession,
} from "@/entities/auth/model/auth.session.ts";
import {
  normalizeAuthUser,
  userFromAccessToken,
  userStorageScope,
} from "@/entities/auth/model/auth.user";
import {
  cookieLoginRequest,
  cookieLogoutRequest,
  cookieRefreshRequest,
  googleOidcLoginRequest,
  loginRequest,
  logoutRequest,
  meRequest,
  refreshTokenRequest,
  registerRequest,
  type RegisterPayload,
} from "@/features/auth/api/auth.api";

// En modo cookie no hay token que devolver: este valor solo indica a los
// clientes HTTP que la renovación funcionó y pueden reintentar.
export const COOKIE_SESSION_REFRESHED = "cookie-session-refreshed";

export function useAuth() {
  const [auth, setAuth] = useState<AuthSession | null>(() =>
    restoreAuthSession(loadAuthSession(), env.authSessionMode),
  );
  const [loginError, setLoginError] = useState("");
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const authRef = useRef(auth);
  authRef.current = auth;
  const generation = useRef(0);
  const mounted = useRef(false);
  const refreshPending = useRef<{
    key: string;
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

  const login = useCallback(async (credentials: Credentials) => {
    const operation = ++generation.current;
    setIsAuthenticating(true);
    setLoginError("");

    try {
      if (env.authSessionMode === "cookie") {
        const payload = await cookieLoginRequest(credentials);
        if (!mounted.current || operation !== generation.current) return false;
        const next = createCookieSession(payload, credentials.username);
        authRef.current = next;
        setAuth(next);
        return true;
      }
      const payload = await loginRequest(credentials);
      if (!mounted.current || operation !== generation.current) return false;
      const user = normalizeAuthUser(payload, credentials.username);
      const next: BearerAuthSession = {
        sessionId: crypto.randomUUID(),
        access: payload.access,
        refresh: payload.refresh,
        username: user.username,
        user,
      };
      authRef.current = next;
      setAuth(next);
      return true;
    } catch (caughtError) {
      const error = toError(caughtError);
      if (!mounted.current || operation !== generation.current) return false;
      setLoginError(error.message);
      return false;
    } finally {
      if (mounted.current && operation === generation.current)
        setIsAuthenticating(false);
    }
  }, []);

  const refreshAccessToken = useCallback(
    (rejectedAccess?: string | null): Promise<string | null> => {
      const expected = authRef.current;
      if (isCookieSession(expected)) {
        const key = `cookie:${expected.sessionId}`;
        if (refreshPending.current?.key === key)
          return refreshPending.current.promise;
        const operation = generation.current;
        const isCurrent = () =>
          mounted.current &&
          operation === generation.current &&
          authRef.current?.sessionId === expected.sessionId;
        const promise: Promise<string | null> = Promise.resolve().then(
          async () => {
            try {
              await cookieRefreshRequest();
              return isCurrent() ? COOKIE_SESSION_REFRESHED : null;
            } catch {
              if (isCurrent()) {
                authRef.current = null;
                setAuth((current) =>
                  current?.sessionId === expected.sessionId ? null : current,
                );
              }
              return null;
            } finally {
              if (refreshPending.current?.promise === promise)
                refreshPending.current = null;
            }
          },
        );
        refreshPending.current = { key, promise };
        return promise;
      }
      if (!expected?.refresh) return Promise.resolve(null);
      if (rejectedAccess && rejectedAccess !== expected.access)
        return Promise.resolve(expected.access);
      if (refreshPending.current?.key === expected.refresh)
        return refreshPending.current.promise;
      const operation = generation.current;
      const promise: Promise<string | null> = Promise.resolve().then(
        async () => {
          try {
            const payload =
              env.authProvider === "kroniam"
                ? await renewKronIam(
                    env.kroniamIssuer,
                    env.kroniamClientId,
                    expected.refresh,
                  )
                : await refreshTokenRequest(expected.refresh);
            if (
              !mounted.current ||
              operation !== generation.current ||
              authRef.current?.sessionId !== expected.sessionId
            )
              return null;
            const nextAuth: BearerAuthSession = {
              ...expected,
              access: payload.access,
              refresh: payload.refresh || expected.refresh,
              user: payload.user
                ? normalizeAuthUser(payload.user)
                : env.authProvider === "kroniam"
                  ? expected.user
                  : userFromAccessToken(payload.access, expected.username),
            };
            authRef.current = nextAuth;
            setAuth((current) =>
              current?.refresh === expected.refresh ? nextAuth : current,
            );
            return nextAuth.access;
          } catch {
            if (
              mounted.current &&
              operation === generation.current &&
              authRef.current?.refresh === expected.refresh
            ) {
              authRef.current = null;
              setAuth((current) =>
                current?.refresh === expected.refresh ? null : current,
              );
            }
            return null;
          } finally {
            if (refreshPending.current?.promise === promise)
              refreshPending.current = null;
          }
        },
      );
      refreshPending.current = { key: expected.refresh, promise };
      return promise;
    },
    [],
  );

  // Modo cookie: valida la sesión al cargar (y tras el login) con /me; si la
  // cookie de acceso venció, renueva una vez y vuelve a preguntar.
  const cookieSessionId = isCookieSession(auth) ? auth.sessionId : null;
  useEffect(() => {
    if (!cookieSessionId) return;
    const applyUser = (user: Parameters<typeof normalizeAuthUser>[0]) => {
      if (!mounted.current) return;
      setAuth((current) =>
        current?.sessionId === cookieSessionId
          ? { ...current, user: normalizeAuthUser(user) }
          : current,
      );
    };
    meRequest()
      .then(applyUser)
      .catch(async (error) => {
        if (
          error.status !== 401 ||
          authRef.current?.sessionId !== cookieSessionId
        )
          return;
        if (!(await refreshAccessToken())) return;
        await meRequest().then(applyUser);
      })
      .catch(() => {});
  }, [cookieSessionId, refreshAccessToken]);

  const bearerAccess = isCookieSession(auth) ? null : auth?.access;
  useEffect(() => {
    if (!bearerAccess || env.authProvider === "kroniam") return;
    meRequest(bearerAccess)
      .then((user) => {
        if (!mounted.current) return;
        setAuth((current) =>
          current?.access === bearerAccess
            ? { ...current, user: normalizeAuthUser(user) }
            : current,
        );
      })
      .catch((error) => {
        if (error.status === 401 && authRef.current?.access === bearerAccess)
          refreshAccessToken(bearerAccess);
      });
  }, [bearerAccess, refreshAccessToken]);

  const logout = useCallback(() => {
    const previous = authRef.current;
    generation.current++;
    authRef.current = null;
    setAuth(null);
    setIsAuthenticating(false);
    setLoginError("");
    if (env.authProvider === "kroniam") {
      clearAuthSession();
      const operation = generation.current;
      void fetchOidcDiscovery(env.kroniamIssuer)
        .then((doc) => {
          const url = buildRpInitiatedLogoutUrl(
            doc,
            window.location.origin + "/login",
            env.kroniamClientId,
          );
          if (url && operation === generation.current)
            window.location.assign(url);
        })
        .catch(() => {});
      return;
    }
    if (isCookieSession(previous)) {
      cookieLogoutRequest()
        .catch(async (error) => {
          if (error.status !== 401) return;
          await cookieRefreshRequest();
          await cookieLogoutRequest();
        })
        .catch(() => {});
      return;
    }
    if (!previous?.refresh) return;

    logoutRequest(previous.access, previous.refresh)
      .catch(async (error) => {
        if (error.status !== 401) return;
        const { access } = await refreshTokenRequest(previous.refresh);
        await logoutRequest(access, previous.refresh);
      })
      .catch(() => {});
  }, []);

  const currentUser = useMemo(() => {
    return auth?.user || userFromAccessToken(auth?.access, auth?.username);
  }, [auth]);

  const storageScope = useMemo(() => {
    return userStorageScope(currentUser);
  }, [currentUser]);

  const register = useCallback(async (payload: RegisterPayload) => {
    const operation = ++generation.current;
    setIsAuthenticating(true);
    setLoginError("");
    try {
      const response = await registerRequest(payload);
      if (!mounted.current || operation !== generation.current) return false;
      const user = normalizeAuthUser(
        response,
        payload.username || payload.email,
      );
      if (env.authSessionMode === "cookie") {
        // El registro devuelve tokens en el cuerpo; en modo cookie se descartan
        // y la sesión se abre por el login con cookie.
        const login = await cookieLoginRequest({
          username: user.username,
          password: payload.password,
        });
        if (!mounted.current || operation !== generation.current) return false;
        const next = createCookieSession(login, user.username);
        authRef.current = next;
        setAuth(next);
        return true;
      }
      const next: BearerAuthSession = {
        sessionId: crypto.randomUUID(),
        access: response.access,
        refresh: response.refresh,
        username: user.username,
        user,
      };
      authRef.current = next;
      setAuth(next);
      return true;
    } catch (caughtError) {
      const error = toError(caughtError);
      if (!mounted.current || operation !== generation.current) return false;
      setLoginError(error.message);
      return false;
    } finally {
      if (mounted.current && operation === generation.current)
        setIsAuthenticating(false);
    }
  }, []);

  const loginWithGoogle = useCallback(
    async (
      idToken: string,
      options: { nonce?: string; redirectUri?: string } = {},
    ) => {
      const operation = ++generation.current;
      setIsAuthenticating(true);
      setLoginError("");
      try {
        const response = await googleOidcLoginRequest(idToken, options);
        if (!mounted.current || operation !== generation.current) return false;
        if ("authenticated" in response) {
          if (
            env.authSessionMode !== "cookie" ||
            !response.authenticated ||
            !response.user
          ) {
            throw new Error("No se pudo abrir la sesión de Google.");
          }
          const next = createCookieSession(response, "google-user");
          authRef.current = next;
          setAuth(next);
          return true;
        }
        if (
          env.authSessionMode !== "bearer" ||
          !response.access ||
          !response.refresh
        ) {
          throw new Error("No se pudo abrir la sesión de Google.");
        }
        const user = normalizeAuthUser(response, "google-user");
        const next: BearerAuthSession = {
          sessionId: crypto.randomUUID(),
          access: response.access,
          refresh: response.refresh,
          username: user.username,
          user,
        };
        authRef.current = next;
        setAuth(next);
        return true;
      } catch (caughtError) {
        const error = toError(caughtError);
        if (!mounted.current || operation !== generation.current) return false;
        setLoginError(error.message);
        return false;
      } finally {
        if (mounted.current && operation === generation.current)
          setIsAuthenticating(false);
      }
    },
    [],
  );

  return useMemo(
    () => ({
      auth,
      currentUser,
      storageScope,
      isAuthenticated: Boolean(auth),
      isAuthenticating,
      loginError,
      login,
      register,
      loginWithGoogle,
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
      login,
      register,
      loginWithGoogle,
      refreshAccessToken,
      logout,
      readAuthSession,
    ],
  );
}
