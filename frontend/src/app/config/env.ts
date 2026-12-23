const runtimeConfig = window.__BLANDSKRON_CONFIG__ || {};

function readEnv(key: string, fallback: string) {
  return runtimeConfig[key] || import.meta.env[key] || fallback;
}

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, "");
}

function requiredUrl(key: string, fallback: string) {
  const value = readEnv(key, fallback);

  if (!value) {
    throw new Error(`Missing required frontend environment variable: ${key}`);
  }

  return trimTrailingSlash(value);
}

const authSessionMode =
  readEnv("VITE_AUTH_SESSION_MODE", "bearer").trim().toLowerCase() === "cookie"
    ? ("cookie" as const)
    : ("bearer" as const);

const authProvider =
  readEnv("VITE_AUTH_PROVIDER", "legacy").trim().toLowerCase() === "kroniam"
    ? ("kroniam" as const)
    : ("legacy" as const);

// En modo cookie la web llama a todo por el gateway del mismo origen
// (frontend/nginx.conf), para que el navegador envíe las cookies HttpOnly.
// Las URL directas de cada puerto solo aplican al modo Bearer.
function serviceUrl(key: string, fallback: string, gatewayService: string) {
  return authSessionMode === "cookie"
    ? `/gateway/${gatewayService}`
    : requiredUrl(key, fallback);
}

export const env = {
  googleClientId: readEnv("VITE_GOOGLE_CLIENT_ID", ""),
  googlePickerApiKey: readEnv("VITE_GOOGLE_PICKER_API_KEY", ""),
  googlePickerAppId:
    readEnv("VITE_GOOGLE_PICKER_APP_ID", "") ||
    readEnv("VITE_GOOGLE_CLIENT_ID", "").split("-")[0],
  authBaseUrl: serviceUrl(
    "VITE_AUTH_BASE_URL",
    "http://localhost:8001",
    "auth",
  ),
  ragChatBaseUrl: serviceUrl(
    "VITE_RAG_CHAT_BASE_URL",
    "http://localhost:8002",
    "rag-chat",
  ),
  ragDocumentBaseUrl: serviceUrl(
    "VITE_RAG_DOCUMENT_BASE_URL",
    "http://localhost:8003",
    "rag-documents",
  ),
  documentSearchBaseUrl: serviceUrl(
    "VITE_DOCUMENT_SEARCH_BASE_URL",
    "http://localhost:8004",
    "search",
  ),
  documentAccessBaseUrl: serviceUrl(
    "VITE_DOCUMENT_ACCESS_BASE_URL",
    "http://localhost:8005",
    "access",
  ),
  documentLibraryBaseUrl: serviceUrl(
    "VITE_DOCUMENT_LIBRARY_BASE_URL",
    "http://localhost:8006",
    "library",
  ),
  documentTransferBaseUrl: serviceUrl(
    "VITE_DOCUMENT_TRANSFER_BASE_URL",
    "http://localhost:8007",
    "transfer",
  ),
  documentExportBaseUrl: serviceUrl(
    "VITE_DOCUMENT_EXPORT_BASE_URL",
    "http://localhost:8016",
    "export",
  ),
  googleDriveImportBaseUrl: serviceUrl(
    "VITE_GOOGLE_DRIVE_IMPORT_BASE_URL",
    "http://localhost:8017",
    "drive-import",
  ),
  conversationBaseUrl: serviceUrl(
    "VITE_CONVERSATION_BASE_URL",
    "http://localhost:8008",
    "conversation",
  ),
  profileBaseUrl: serviceUrl(
    "VITE_PROFILE_BASE_URL",
    "http://localhost:8015",
    "profile",
  ),
  knowledgeStudioBaseUrl: serviceUrl(
    "VITE_KNOWLEDGE_STUDIO_BASE_URL",
    "http://localhost:8018",
    "studio",
  ),
  agentOrchestratorBaseUrl: serviceUrl(
    "VITE_AGENT_ORCHESTRATOR_BASE_URL",
    "http://localhost:8019",
    "agents",
  ),
  workspaceControlBaseUrl: serviceUrl(
    "VITE_WORKSPACE_CONTROL_BASE_URL",
    "http://localhost:8020",
    "workspace",
  ),
  authSessionMode,
  authProvider,
  kroniamAudience: readEnv(
    "VITE_KRONIAM_AUDIENCE",
    "http://localhost:3000",
  ).trim(),
  kroniamIssuer: trimTrailingSlash(readEnv("VITE_KRONIAM_ISSUER", "")),
  kroniamClientId: readEnv("VITE_KRONIAM_CLIENT_ID", "").trim(),
};
