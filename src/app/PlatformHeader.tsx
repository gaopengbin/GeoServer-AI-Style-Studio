import { ArrowRight, Languages, Maximize2, Minus, Sparkles, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";

import type { AppLocale } from "@/i18n/locale";
import { isTauri } from "@/services/tauri";
import { platformCopy } from "./platform-copy";

export function PlatformHeader(props: {
  locale: AppLocale;
  active: "gallery" | "projects" | "work" | "create" | "professional";
  contextLabel?: string;
  onLocaleChange: () => void;
  onGallery: () => void;
  onProjects: () => void;
  onCreate: () => void;
  onProfessional: () => void;
}) {
  const copy = platformCopy[props.locale];
  async function minimizeWindow() { if (isTauri) await getCurrentWindow().minimize(); }
  async function toggleMaximizeWindow() { if (isTauri) await getCurrentWindow().toggleMaximize(); }
  async function closeWindow() { if (isTauri) await getCurrentWindow().close(); }

  return (
    <header className="platform-header" data-tauri-drag-region>
      <button type="button" className="platform-brand" onClick={props.onGallery} aria-label="GeoStyle Agent">
        <span><Sparkles size={15} /></span>
        <strong>GeoStyle Agent<em>Powered by OpenStyle</em></strong>
      </button>
      <nav className="platform-nav" aria-label="Primary navigation">
        <button type="button" className={props.active === "gallery" || props.active === "work" ? "active" : ""} onClick={props.onGallery}>{copy.gallery}</button>
        <button type="button" className={props.active === "projects" ? "active" : ""} onClick={props.onProjects}>{copy.projects}</button>
        <button type="button" className={props.active === "create" ? "active" : ""} onClick={props.onCreate}>{copy.create}</button>
        <button type="button" className={props.active === "professional" ? "active" : ""} onClick={props.onProfessional}>{copy.professional}<ArrowRight size={13} /></button>
      </nav>
      <div className="platform-header-tools">
        {props.contextLabel ? <span className="platform-context-label">{props.contextLabel}</span> : null}
        <button type="button" className="platform-locale" aria-label={copy.localeLabel} onClick={props.onLocaleChange}><Languages size={13} />{props.locale === "zh-CN" ? "EN" : "中"}</button>
        <div className="window-controls">
          <button type="button" aria-label={copy.minimize} onClick={() => void minimizeWindow()}><Minus size={14} /></button>
          <button type="button" aria-label={copy.maximize} onClick={() => void toggleMaximizeWindow()}><Maximize2 size={13} /></button>
          <button type="button" aria-label={copy.close} className="close" onClick={() => void closeWindow()}><X size={14} /></button>
        </div>
      </div>
    </header>
  );
}
