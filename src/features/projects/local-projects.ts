import { migrateOpenStyleMapBundle, type OpenStyleMapBundle } from "@/features/instant-demo/openstyle-map";
import type { InstantMapDataset } from "@/features/instant-demo/dataset";
import type { InstantRenderThumbnail } from "@/features/instant-demo/model";

export interface LocalProjectGeneration {
  id: string;
  revision: number;
  title: string;
  prompt: string;
  bundle: OpenStyleMapBundle;
  thumbnail?: InstantRenderThumbnail;
  createdAt: string;
}

export interface LocalCartographyProject {
  id: string;
  title: string;
  sourceWorkId?: string;
  prompt: string;
  referenceImage?: { name: string; dataUrl: string; mediaType: string };
  dataset?: InstantMapDataset;
  bundle: OpenStyleMapBundle;
  thumbnail?: InstantRenderThumbnail;
  revision: number;
  createdAt?: string;
  updatedAt: string;
  generations?: LocalProjectGeneration[];
}

const storagePrefix = "gisai:project:";

function isGeneratedBundle(bundle: OpenStyleMapBundle) {
  return bundle.createdBy !== "baseline";
}

function initialGeneration(project: LocalCartographyProject): LocalProjectGeneration[] {
  if (!isGeneratedBundle(project.bundle)) return [];
  return [{
    id: `${project.id}:r${project.revision}:${project.bundle.id}`,
    revision: project.revision,
    title: project.bundle.title,
    prompt: project.prompt,
    bundle: project.bundle,
    thumbnail: project.thumbnail?.bundleId === project.bundle.id ? project.thumbnail : undefined,
    createdAt: project.updatedAt,
  }];
}

function normalizeProject(project: LocalCartographyProject): LocalCartographyProject {
  const createdAt = project.createdAt ?? project.updatedAt;
  const bundle = migrateOpenStyleMapBundle(project.bundle);
  const normalizedProject = { ...project, bundle };
  const generations = (project.generations?.length ? project.generations : initialGeneration(normalizedProject)).map((generation) => {
    const generationBundle = migrateOpenStyleMapBundle(generation.bundle);
    return {
      ...generation,
      bundle: generationBundle,
      thumbnail: generation.thumbnail?.bundleId === generationBundle.id ? generation.thumbnail : undefined,
    };
  });
  const thumbnail = project.thumbnail?.bundleId === bundle.id ? project.thumbnail : undefined;
  return { ...normalizedProject, thumbnail, createdAt, generations };
}

function isUntitled(title: string) {
  return title === "未命名地图" || title === "Untitled map";
}

export function createProjectId(prefix = "create") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function readLocalProject(projectId: string | undefined): LocalCartographyProject | null {
  if (!projectId) return null;
  try {
    const raw = localStorage.getItem(`${storagePrefix}${projectId}`);
    return raw ? normalizeProject(JSON.parse(raw) as LocalCartographyProject) : null;
  } catch {
    return null;
  }
}

export function listLocalProjects(): LocalCartographyProject[] {
  const projects: LocalCartographyProject[] = [];
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(storagePrefix)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        projects.push(normalizeProject(JSON.parse(raw) as LocalCartographyProject));
      } catch {
        // A damaged entry should not hide the rest of the local workspace.
      }
    }
  } catch {
    return [];
  }
  return projects.sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
}

export function writeLocalProject(project: LocalCartographyProject) {
  const normalized = normalizeProject(project);
  try {
    localStorage.setItem(`${storagePrefix}${project.id}`, JSON.stringify(normalized));
  } catch {
    // The active project remains usable in memory when local persistence is unavailable.
  }
  return normalized;
}

export function updateLocalProject(current: LocalCartographyProject, input: { bundle: OpenStyleMapBundle; prompt: string; referenceImage?: { name: string; dataUrl: string; mediaType: string } | null; dataset?: InstantMapDataset; thumbnail?: InstantRenderThumbnail | null }) {
  const normalized = normalizeProject(current);
  const styleChanged = normalized.bundle.id !== input.bundle.id;
  const nextRevision = styleChanged ? normalized.revision + 1 : normalized.revision;
  const updatedAt = new Date().toISOString();
  const generations = [...(normalized.generations ?? [])];
  const retainedThumbnail = normalized.thumbnail?.bundleId === input.bundle.id ? normalized.thumbnail : undefined;
  const nextThumbnail = input.thumbnail?.bundleId === input.bundle.id ? input.thumbnail : retainedThumbnail;

  if (styleChanged && isGeneratedBundle(input.bundle) && !generations.some((item) => item.bundle.id === input.bundle.id)) {
    generations.push({
      id: `${normalized.id}:r${nextRevision}:${input.bundle.id}`,
      revision: nextRevision,
      title: input.bundle.title,
      prompt: input.prompt,
      bundle: input.bundle,
      thumbnail: nextThumbnail,
      createdAt: updatedAt,
    });
  }

  const versionedGenerations = generations.map((generation) => generation.bundle.id === input.bundle.id
    ? { ...generation, thumbnail: nextThumbnail }
    : generation);

  return writeLocalProject({
    ...normalized,
    title: isUntitled(normalized.title) && isGeneratedBundle(input.bundle) ? input.bundle.title : normalized.title,
    bundle: input.bundle,
    prompt: input.prompt,
    referenceImage: input.referenceImage ?? undefined,
    dataset: input.dataset ?? normalized.dataset,
    thumbnail: nextThumbnail,
    revision: nextRevision,
    generations: versionedGenerations,
    updatedAt,
  });
}

export function duplicateLocalProject(source: LocalCartographyProject, locale: "zh-CN" | "en-US") {
  const normalized = normalizeProject(source);
  const id = createProjectId("copy");
  const now = new Date().toISOString();
  return writeLocalProject({
    ...normalized,
    id,
    title: locale === "zh-CN" ? `${normalized.title} · 副本` : `${normalized.title} · Copy`,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    generations: isGeneratedBundle(normalized.bundle) ? [{
      id: `${id}:r1:${normalized.bundle.id}`,
      revision: 1,
      title: normalized.bundle.title,
      prompt: normalized.prompt,
      bundle: normalized.bundle,
      thumbnail: normalized.thumbnail,
      createdAt: now,
    }] : [],
  });
}

export function deleteLocalProject(projectId: string) {
  try {
    localStorage.removeItem(`${storagePrefix}${projectId}`);
    return true;
  } catch {
    return false;
  }
}

export function exportLocalProjectText(project: LocalCartographyProject) {
  return JSON.stringify({
    schema: "geostyle.local-project",
    version: 1,
    exportedAt: new Date().toISOString(),
    project: normalizeProject(project),
  }, null, 2);
}
