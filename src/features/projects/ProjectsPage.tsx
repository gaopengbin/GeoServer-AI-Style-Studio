import { ArrowUpRight, Clock3, Copy, Database, Download, ImageOff, Layers3, Plus, Trash2, Wrench } from "lucide-react";
import { useMemo, useState } from "react";

import type { AppLocale } from "@/i18n/locale";
import {
  deleteLocalProject,
  duplicateLocalProject,
  exportLocalProjectText,
  listLocalProjects,
  type LocalCartographyProject,
} from "./local-projects";
import "./projects.css";

const copy = {
  "zh-CN": {
    eyebrow: "LOCAL CARTOGRAPHY LIBRARY",
    title: "我的作品",
    description: "草稿、Agent 生成结果和 OpenStyle 版本都保存在这台设备上。继续编辑时会回到原来的数据、提示词和样式。",
    newProject: "新建地图",
    total: "本地项目",
    generated: "已生成",
    drafts: "草稿",
    localOnly: "仅本机存储",
    generatedStatus: "已生成",
    draftStatus: "草稿",
    updated: "更新于",
    revision: "当前版本",
    versions: (count: number) => `${count} 条生成记录`,
    noVersions: "还没有 Agent 生成记录",
    dataset: "数据",
    features: (count: number) => `${count.toLocaleString("zh-CN")} 个要素`,
    styleModels: (count: number) => `${count} 个 StyleModel`,
    continue: "继续创作",
    professional: "专业编辑",
    duplicate: "创建副本",
    export: "导出项目",
    delete: "删除项目",
    deleteConfirm: (title: string) => `确定删除“${title}”吗？此操作只删除本机记录，无法撤销。`,
    history: "生成历史",
    created: "生成于",
    emptyTitle: "还没有本地作品",
    emptyDescription: "从示例数据、自己的 GeoJSON 或作品 Remix 开始。第一次创建项目后，它会自动出现在这里。",
    start: "开始第一张地图",
    thumbnailAlt: (title: string) => `${title} 的真实地图渲染缩略图`,
    thumbnailMissing: "待重新渲染",
    thumbnailHint: "打开项目后由 OpenLayers 生成真实缩略图",
  },
  "en-US": {
    eyebrow: "LOCAL CARTOGRAPHY LIBRARY",
    title: "My maps",
    description: "Drafts, Agent results, and OpenStyle revisions stay on this device. Reopening a project restores its data, prompt, and editable style.",
    newProject: "New map",
    total: "Local projects",
    generated: "Generated",
    drafts: "Drafts",
    localOnly: "Stored on this device",
    generatedStatus: "Generated",
    draftStatus: "Draft",
    updated: "Updated",
    revision: "Current revision",
    versions: (count: number) => `${count} generation record${count === 1 ? "" : "s"}`,
    noVersions: "No Agent generation yet",
    dataset: "Data",
    features: (count: number) => `${count.toLocaleString("en-US")} features`,
    styleModels: (count: number) => `${count} StyleModel${count === 1 ? "" : "s"}`,
    continue: "Continue editing",
    professional: "Professional edit",
    duplicate: "Duplicate",
    export: "Export project",
    delete: "Delete project",
    deleteConfirm: (title: string) => `Delete “${title}”? This removes the local record and cannot be undone.`,
    history: "Generation history",
    created: "Generated",
    emptyTitle: "No local maps yet",
    emptyDescription: "Start with sample data, your own GeoJSON, or remix a gallery work. Your first project will appear here automatically.",
    start: "Create your first map",
    thumbnailAlt: (title: string) => `Real rendered map thumbnail for ${title}`,
    thumbnailMissing: "Render required",
    thumbnailHint: "Open the project to generate it with OpenLayers",
  },
} as const;

function formatDate(value: string, locale: AppLocale) {
  const date = new Date(value);
  return new Intl.DateTimeFormat(locale === "zh-CN" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function downloadProject(project: LocalCartographyProject) {
  const blob = new Blob([exportLocalProjectText(project)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${project.title.replace(/[\\/:*?"<>|]+/g, "-") || "geostyle-project"}.geostyle.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function ProjectThumbnail(props: { project: LocalCartographyProject; locale: AppLocale }) {
  const text = copy[props.locale];
  const thumbnail = props.project.thumbnail?.bundleId === props.project.bundle.id ? props.project.thumbnail : undefined;
  if (!thumbnail) {
    return (
      <div className="project-thumbnail is-missing" role="img" aria-label={`${text.thumbnailMissing}。${text.thumbnailHint}`}>
        <ImageOff size={23} aria-hidden="true" />
        <strong>{text.thumbnailMissing}</strong>
        <span>{text.thumbnailHint}</span>
      </div>
    );
  }
  return (
    <figure className="project-thumbnail" data-bundle-id={thumbnail.bundleId} data-content-hash={thumbnail.contentHash}>
      <img src={thumbnail.dataUrl} alt={text.thumbnailAlt(props.project.title)} width={thumbnail.width} height={thumbnail.height} loading="lazy" decoding="async" />
      <figcaption>OPENLAYERS · {thumbnail.contentHash.slice(-8).toUpperCase()}</figcaption>
    </figure>
  );
}

export function ProjectsPage(props: {
  locale: AppLocale;
  onNewProject: () => void;
  onOpenProject: (project: LocalCartographyProject) => void;
  onOpenProfessional: (project: LocalCartographyProject) => void;
  onProjectDeleted?: (projectId: string) => void;
}) {
  const text = copy[props.locale];
  const [projects, setProjects] = useState(() => listLocalProjects());
  const counts = useMemo(() => ({
    generated: projects.filter((project) => project.bundle.createdBy !== "baseline").length,
    drafts: projects.filter((project) => project.bundle.createdBy === "baseline").length,
  }), [projects]);

  function duplicate(project: LocalCartographyProject) {
    const next = duplicateLocalProject(project, props.locale);
    props.onOpenProject(next);
  }

  function remove(project: LocalCartographyProject) {
    if (!window.confirm(text.deleteConfirm(project.title))) return;
    if (!deleteLocalProject(project.id)) return;
    setProjects((current) => current.filter((item) => item.id !== project.id));
    props.onProjectDeleted?.(project.id);
  }

  return (
    <main className="projects-page">
      <header className="projects-intro">
        <div>
          <span className="projects-eyebrow">{text.eyebrow}</span>
          <h1>{text.title}</h1>
          <p>{text.description}</p>
        </div>
        <button type="button" className="projects-new" onClick={props.onNewProject}><Plus size={17} />{text.newProject}</button>
      </header>

      <section className="projects-stats" aria-label={text.title}>
        <span><strong>{projects.length}</strong>{text.total}</span>
        <span><strong>{counts.generated}</strong>{text.generated}</span>
        <span><strong>{counts.drafts}</strong>{text.drafts}</span>
        <em>{text.localOnly}</em>
      </section>

      {projects.length === 0 ? (
        <section className="projects-empty">
          <span><Layers3 size={28} /></span>
          <h2>{text.emptyTitle}</h2>
          <p>{text.emptyDescription}</p>
          <button type="button" onClick={props.onNewProject}><Plus size={16} />{text.start}</button>
        </section>
      ) : (
        <section className="projects-ledger">
          {projects.map((project) => {
            const generated = project.bundle.createdBy !== "baseline";
            const generations = [...(project.generations ?? [])].sort((left, right) => right.revision - left.revision);
            const datasetName = project.dataset?.name ?? (props.locale === "zh-CN" ? "上海示例数据" : "Shanghai sample data");
            return (
              <article className="project-row" key={project.id}>
                <ProjectThumbnail project={project} locale={props.locale} />
                <div className="project-row-main">
                  <div className="project-row-meta">
                    <span className={generated ? "is-generated" : "is-draft"}>{generated ? text.generatedStatus : text.draftStatus}</span>
                    <span>{text.revision} r{project.revision}</span>
                    <time dateTime={project.updatedAt}>{text.updated} {formatDate(project.updatedAt, props.locale)}</time>
                  </div>
                  <h2>{project.title}</h2>
                  <p className="project-prompt">{project.prompt}</p>
                  <div className="project-provenance">
                    <span><Database size={14} />{text.dataset}: {datasetName}</span>
                    {project.dataset?.featureCount ? <span>{text.features(project.dataset.featureCount)}</span> : null}
                    <span><Layers3 size={14} />{text.styleModels(project.bundle.entries.length)}</span>
                  </div>
                  <div className="project-actions">
                    <button type="button" className="primary" onClick={() => props.onOpenProject(project)}>{text.continue}<ArrowUpRight size={15} /></button>
                    <button type="button" onClick={() => props.onOpenProfessional(project)}><Wrench size={14} />{text.professional}</button>
                    <button type="button" onClick={() => duplicate(project)} title={text.duplicate}><Copy size={14} />{text.duplicate}</button>
                    <button type="button" onClick={() => downloadProject(project)} title={text.export}><Download size={14} />{text.export}</button>
                    <button type="button" className="danger" onClick={() => remove(project)} title={text.delete}><Trash2 size={14} />{text.delete}</button>
                  </div>
                </div>
                <details className="project-history">
                  <summary><Clock3 size={14} /><span>{generations.length ? text.versions(generations.length) : text.noVersions}</span></summary>
                  <div>
                    <strong>{text.history}</strong>
                    {generations.length ? (
                      <ol>
                        {generations.map((generation) => (
                          <li key={generation.id}>
                            <span>r{generation.revision}</span>
                            <div><strong>{generation.title}</strong><time dateTime={generation.createdAt}>{text.created} {formatDate(generation.createdAt, props.locale)}</time></div>
                          </li>
                        ))}
                      </ol>
                    ) : <p>{text.noVersions}</p>}
                  </div>
                </details>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
