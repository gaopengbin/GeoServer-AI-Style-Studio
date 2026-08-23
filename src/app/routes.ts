export type AppRoute =
  | { name: "gallery" }
  | { name: "projects" }
  | { name: "work"; workId: string }
  | { name: "create"; projectId?: string; sourceWorkId?: string; prompt?: string }
  | { name: "professional"; projectId?: string };

function params(input: URLSearchParams) {
  const value = input.toString();
  return value ? `?${value}` : "";
}

export function routeHash(route: AppRoute) {
  if (route.name === "gallery") return "#/";
  if (route.name === "projects") return "#/projects";
  if (route.name === "work") return `#/works/${encodeURIComponent(route.workId)}`;
  if (route.name === "create") {
    const query = new URLSearchParams();
    if (route.projectId) query.set("project", route.projectId);
    if (route.sourceWorkId) query.set("source", route.sourceWorkId);
    if (route.prompt) query.set("prompt", route.prompt);
    return `#/create${params(query)}`;
  }
  const query = new URLSearchParams();
  if (route.projectId) query.set("project", route.projectId);
  return `#/workspace${params(query)}`;
}

export function parseRoute(hash = window.location.hash): AppRoute {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  const [pathname = "/", query = ""] = raw.split("?");
  const search = new URLSearchParams(query);
  const workMatch = pathname.match(/^\/works\/([^/]+)$/);
  if (workMatch) return { name: "work", workId: decodeURIComponent(workMatch[1]) };
  if (pathname === "/projects") return { name: "projects" };
  if (pathname === "/create") return { name: "create", projectId: search.get("project") ?? undefined, sourceWorkId: search.get("source") ?? undefined, prompt: search.get("prompt") ?? undefined };
  if (pathname === "/workspace") return { name: "professional", projectId: search.get("project") ?? undefined };
  return { name: "gallery" };
}
