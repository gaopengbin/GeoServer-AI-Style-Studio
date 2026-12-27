import { ArrowRight, FileUp, ImagePlus, Layers3, LoaderCircle, Sparkles } from "lucide-react";
import { useRef, useState } from "react";

import type { AppLocale } from "@/i18n/locale";
import type { ReferenceImage } from "@/features/instant-demo/InstantDemoWorkspace";
import { readGeoJsonFile, type InstantMapDataset } from "@/features/instant-demo/dataset";
import { platformCopy } from "@/app/platform-copy";
import { officialWorks, type MapWork, workText } from "@/works/catalog";
import "./gallery.css";

function WorkCard(props: { work: MapWork; locale: AppLocale; featured?: boolean; onOpen: () => void; onTry: () => void }) {
  const copy = platformCopy[props.locale];
  return (
    <article className={`gallery-work-card ${props.featured ? "featured" : ""}`}>
      <button type="button" className="gallery-work-art" onClick={props.onOpen} aria-label={`${copy.viewDetails}: ${workText(props.work.title, props.locale)}`}>
        <img className="work-after" src={props.work.thumbnail.after} alt="" loading={props.featured ? "eager" : "lazy"} />
        <img className="work-before" src={props.work.thumbnail.before} alt="" loading="lazy" />
        <span className="work-render-badge"><Layers3 size={12} />{copy.realRender}</span>
        <span className="work-hover-label">Before</span>
      </button>
      <div className="gallery-work-copy">
        <span>{copy.official} · {workText(props.work.location, props.locale)}</span>
        <h3>{workText(props.work.title, props.locale)}</h3>
        <p>{workText(props.work.description, props.locale)}</p>
        <div className="work-tags">{props.work.tags.map((tag) => <i key={workText(tag, props.locale)}>{workText(tag, props.locale)}</i>)}</div>
        <div className="work-card-actions">
          <button type="button" onClick={props.onTry}><Sparkles size={13} />{copy.tryIt}</button>
          <button type="button" onClick={props.onOpen}>{copy.viewDetails}<ArrowRight size={13} /></button>
        </div>
      </div>
    </article>
  );
}

export function GalleryPage(props: {
  locale: AppLocale;
  onOpenWork: (work: MapWork) => void;
  onStartCreate: (input: { work?: MapWork; prompt?: string; referenceImage?: ReferenceImage; dataset?: InstantMapDataset }) => void;
}) {
  const copy = platformCopy[props.locale];
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dataInputRef = useRef<HTMLInputElement | null>(null);
  const [prompt, setPrompt] = useState("");
  const [referenceError, setReferenceError] = useState("");
  const [isImportingData, setIsImportingData] = useState(false);

  function chooseReference(file: File | undefined) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setReferenceError(copy.referenceTooLarge);
      return;
    }
    setReferenceError("");
    const reader = new FileReader();
    reader.onload = () => props.onStartCreate({
      prompt: prompt.trim() || undefined,
      referenceImage: { name: file.name, dataUrl: String(reader.result), mediaType: file.type || "image/png" },
    });
    reader.readAsDataURL(file);
  }

  async function chooseData(file: File | undefined) {
    if (!file) return;
    setIsImportingData(true);
    setReferenceError("");
    try {
      const dataset = await readGeoJsonFile(file);
      props.onStartCreate({ prompt: prompt.trim() || undefined, dataset });
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : "DATA_NOT_GEOJSON";
      setReferenceError(copy.dataErrors[code as keyof typeof copy.dataErrors] ?? copy.dataErrors.DATA_NOT_GEOJSON);
    } finally {
      setIsImportingData(false);
    }
  }

  return (
    <main className="gallery-page">
      <section className="gallery-hero">
        <div className="gallery-hero-copy">
          <div className="gallery-hero-intro">
            <span>{copy.heroEyebrow}</span>
            <div className="gallery-hero-coordinate" aria-label="Shanghai coordinates">31.2304° N&nbsp;&nbsp;/&nbsp;&nbsp;121.4737° E</div>
            <h1>{props.locale === "zh-CN" ? <>一句话，<br />设计你的地图。</> : <>Describe a map.<br />Make it yours.</>}</h1>
            <p>{copy.heroDescription}</p>
          </div>
          <div className="gallery-create-box">
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={copy.heroPlaceholder} rows={3} />
            <div>
              <input ref={fileInputRef} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { chooseReference(event.target.files?.[0]); event.currentTarget.value = ""; }} />
              <input ref={dataInputRef} hidden type="file" accept=".geojson,.json,application/geo+json,application/json" onChange={(event) => { void chooseData(event.target.files?.[0]); event.currentTarget.value = ""; }} />
              <button type="button" className={`gallery-data-upload ${isImportingData ? "is-importing" : ""}`} disabled={isImportingData} onClick={() => dataInputRef.current?.click()}>{isImportingData ? <LoaderCircle size={15} /> : <FileUp size={15} />}<span><strong>{isImportingData ? copy.importingData : copy.uploadData}</strong><em>{copy.uploadDataHint}</em></span></button>
              <button type="button" className="gallery-reference" onClick={() => fileInputRef.current?.click()}><ImagePlus size={15} />{copy.useReference}</button>
              <button type="button" className="gallery-example" onClick={() => props.onStartCreate({ prompt: prompt.trim() || undefined })}><Layers3 size={15} />{copy.useExample}</button>
              <button type="button" className="gallery-create" onClick={() => props.onStartCreate({ prompt: prompt.trim() || undefined })}><Sparkles size={16} />{copy.startCreating}</button>
            </div>
            {referenceError ? <p className="gallery-reference-error" role="alert">{referenceError}</p> : null}
          </div>
        </div>
      </section>

      <section className="gallery-selection">
        <header>
          <div><span>FEATURED</span><h2>{copy.officialWorks}</h2><p>{copy.featuredDescription}</p></div>
          <button type="button" onClick={() => document.querySelector(".gallery-work-grid")?.scrollIntoView({ behavior: "smooth" })}>{copy.viewAll}<ArrowRight size={14} /></button>
        </header>
        <div className="gallery-work-grid">
          {officialWorks.map((work, index) => <WorkCard key={work.id} work={work} locale={props.locale} featured={index === 0} onOpen={() => props.onOpenWork(work)} onTry={() => props.onStartCreate({ work })} />)}
        </div>
      </section>
    </main>
  );
}
