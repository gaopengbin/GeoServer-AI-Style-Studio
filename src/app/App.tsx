import { useCallback, useEffect, useMemo, useState } from "react";

import { GalleryPage } from "@/features/gallery/GalleryPage";
import { WorkDetailPage } from "@/features/gallery/WorkDetailPage";
import { InstantDemoWorkspace, type ReferenceImage } from "@/features/instant-demo/InstantDemoWorkspace";
import { instantCopy } from "@/features/instant-demo/instant-copy";
import type { InstantMapDataset } from "@/features/instant-demo/dataset";
import type { InstantRenderThumbnail } from "@/features/instant-demo/model";
import { rawOpenStyleBundle } from "@/features/instant-demo/openstyle-map";
import { createProjectId, readLocalProject, updateLocalProject, writeLocalProject, type LocalCartographyProject } from "@/features/projects/local-projects";
import { ProjectsPage } from "@/features/projects/ProjectsPage";
import { StyleAgentWorkspace } from "@/features/style-agent/StyleAgentWorkspace";
import { readAppLocale, writeAppLocale, type AppLocale } from "@/i18n/locale";
import { findWork, type MapWork, workText } from "@/works/catalog";
import { PlatformHeader } from "./PlatformHeader";
import { platformCopy } from "./platform-copy";
import { parseRoute, routeHash, type AppRoute } from "./routes";
import "./platform.css";

export function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute());
  const [locale, setLocale] = useState<AppLocale>(() => readAppLocale());
  const [activeProject, setActiveProject] = useState<LocalCartographyProject | null>(() => {
    const initial = parseRoute();
    return initial.name === "create" || initial.name === "professional" ? readLocalProject(initial.projectId) : null;
  });
  const platform = platformCopy[locale];
  const instant = instantCopy[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
    writeAppLocale(locale);
  }, [locale]);

  useEffect(() => {
    const section = route.name === "gallery"
      ? (locale === "zh-CN" ? "作品广场" : "Gallery")
      : route.name === "projects"
        ? (locale === "zh-CN" ? "我的作品" : "My maps")
      : route.name === "work"
        ? (locale === "zh-CN" ? "作品详情" : "Work")
        : route.name === "create"
          ? (locale === "zh-CN" ? "创作" : "Create")
          : (locale === "zh-CN" ? "专业工作台" : "Professional Workspace");
    document.title = `GeoStyle Agent · ${section}`;
  }, [locale, route.name]);

  useEffect(() => {
    const onHashChange = () => setRoute(parseRoute());
    window.addEventListener("hashchange", onHashChange);
    if (!window.location.hash) window.history.replaceState(null, "", routeHash({ name: "gallery" }));
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    if (route.name !== "create" && route.name !== "professional") return;
    const stored = readLocalProject(route.projectId);
    if (stored) setActiveProject(stored);
  }, [route]);

  function navigate(next: AppRoute) {
    const hash = routeHash(next);
    if (window.location.hash === hash) setRoute(next);
    else window.location.hash = hash;
  }

  function toggleLocale() {
    setLocale((current) => current === "zh-CN" ? "en-US" : "zh-CN");
  }

  function createProject(input: { work?: MapWork; prompt?: string; referenceImage?: ReferenceImage; dataset?: InstantMapDataset }) {
    const id = createProjectId(input.work ? "remix" : "create");
    const project = writeLocalProject({
      id,
      title: input.work ? workText(input.work.title, locale) : input.dataset?.name || (locale === "zh-CN" ? "未命名地图" : "Untitled map"),
      sourceWorkId: input.work?.id,
      prompt: input.prompt?.trim() || instant.defaultPrompt,
      referenceImage: input.referenceImage,
      dataset: input.dataset,
      bundle: input.work?.bundle ?? rawOpenStyleBundle,
      revision: 1,
      updatedAt: new Date().toISOString(),
    });
    setActiveProject(project);
    return project;
  }

  function startCreate(input: { work?: MapWork; prompt?: string; referenceImage?: ReferenceImage; dataset?: InstantMapDataset }) {
    const project = createProject(input);
    navigate({ name: "create", projectId: project.id, sourceWorkId: project.sourceWorkId });
  }

  const handleProjectChange = useCallback((input: { bundle: LocalCartographyProject["bundle"]; prompt: string; referenceImage: ReferenceImage | null; dataset?: InstantMapDataset; thumbnail: InstantRenderThumbnail | null }) => {
    setActiveProject((current) => current ? updateLocalProject(current, input) : current);
  }, []);

  const currentWork = route.name === "work" ? findWork(route.workId) : undefined;
  const sourceWork = useMemo(() => findWork(activeProject?.sourceWorkId), [activeProject?.sourceWorkId]);
  const activeName = route.name;
  const localizedProjectTitle = activeProject && (
    activeProject.title === "未命名地图"
    || activeProject.title === "Untitled map"
    || (!activeProject.sourceWorkId && !activeProject.dataset)
  )
    ? (locale === "zh-CN" ? "未命名地图" : "Untitled map")
    : activeProject?.title;
  const contextLabel = route.name === "work" && currentWork
    ? workText(currentWork.title, locale)
    : (route.name === "create" || route.name === "professional") && activeProject
      ? `${localizedProjectTitle} · r${activeProject.revision}`
      : undefined;

  function openProfessional() {
    const projectId = route.name === "create" || route.name === "professional" ? activeProject?.id : undefined;
    navigate({ name: "professional", projectId });
  }

  function openCreateFromNavigation() {
    if (activeProject && (route.name === "create" || route.name === "professional")) {
      navigate({ name: "create", projectId: activeProject.id, sourceWorkId: activeProject.sourceWorkId });
      return;
    }
    startCreate({});
  }

  function renderPage() {
    if (route.name === "gallery") {
      return <GalleryPage locale={locale} onOpenWork={(work) => navigate({ name: "work", workId: work.id })} onStartCreate={startCreate} />;
    }
    if (route.name === "projects") {
      return (
        <ProjectsPage
          locale={locale}
          onNewProject={() => startCreate({})}
          onOpenProject={(project) => { setActiveProject(project); navigate({ name: "create", projectId: project.id, sourceWorkId: project.sourceWorkId }); }}
          onOpenProfessional={(project) => { setActiveProject(project); navigate({ name: "professional", projectId: project.id }); }}
          onProjectDeleted={(projectId) => setActiveProject((current) => current?.id === projectId ? null : current)}
        />
      );
    }
    if (route.name === "work") {
      if (!currentWork) return <div className="platform-not-found"><strong>{platform.notFound}</strong><button type="button" onClick={() => navigate({ name: "gallery" })}>{platform.backHome}</button></div>;
      return <WorkDetailPage locale={locale} work={currentWork} onBack={() => navigate({ name: "gallery" })} onRemix={() => startCreate({ work: currentWork })} onProfessional={() => { const project = createProject({ work: currentWork }); navigate({ name: "professional", projectId: project.id }); }} />;
    }
    if (route.name === "create") {
      const project = activeProject ?? readLocalProject(route.projectId);
      if (!project) return <div className="platform-not-found"><strong>{platform.notFound}</strong><button type="button" onClick={() => startCreate({})}>{platform.startCreating}</button></div>;
      return (
        <InstantDemoWorkspace
          key={project.id}
          locale={locale}
          projectId={project.id}
          initialBundle={project.bundle}
          initialPrompt={project.prompt}
          initialReferenceImage={project.referenceImage}
          initialDataset={project.dataset}
          initialThumbnail={project.thumbnail}
          sourceWorkTitle={sourceWork ? workText(sourceWork.title, locale) : undefined}
          onViewSourceWork={sourceWork ? () => navigate({ name: "work", workId: sourceWork.id }) : undefined}
          onProjectChange={handleProjectChange}
          onOpenProfessional={() => navigate({ name: "professional", projectId: project.id })}
        />
      );
    }
    return <StyleAgentWorkspace locale={locale} embedded />;
  }

  return (
    <main className="platform-shell">
      <PlatformHeader
        locale={locale}
        active={activeName}
        contextLabel={contextLabel}
        onLocaleChange={toggleLocale}
        onGallery={() => navigate({ name: "gallery" })}
        onProjects={() => navigate({ name: "projects" })}
        onCreate={openCreateFromNavigation}
        onProfessional={openProfessional}
      />
      <section className="platform-content">{renderPage()}</section>
    </main>
  );
}
