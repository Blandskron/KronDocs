const response = await fetch("http://127.0.0.1:8090/health");
if (!response.ok || (await response.json()).status !== "ok") Deno.exit(1);
