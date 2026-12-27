import { Bot, Check, FileUp, ImagePlus, LoaderCircle, Maximize2, RotateCcw, Sparkles, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { CartographyRenderArtifact } from "@/cartography/contracts";
import type { AppLocale } from "@/i18n/locale";
import { describeAgentFailure, type AgentFailureDescription } from "@/services/ai/agent-error";
import { lastAgentFetchDebug } from "@/services/ai/agent-model";
import { readRuntimeConfig } from "@/services/config/local-config";
import { aiSecretKey, fallbackAiSecretKey, loadRuntimeSecret } from "@/services/config/secrets";
import { InstantDemoMap, InstantDemoMapGroup } from "./InstantDemoMap";
import { demoMapDataset, readGeoJsonFile, type InstantMapDataset } from "./dataset";
import { instantCopy } from "./instant-copy";
import { runInstantCartographyAgent, type InstantAgentEvent, type InstantDataProfile, type InstantRenderObservation } from "./instant-agent";
import { instantDemoDataSummary, type InstantRenderThumbnail } from "./model";
import { instantOpenStylePresets, rawOpenStyleBundle, type OpenStyleMapBundle } from "./openstyle-map";
import "./instant-demo.css";

type RunStatus = "idle" | "running" | "done" | "error";
export interface ReferenceImage { name: string; dataUrl: string; mediaType: string }

export function InstantDemoWorkspace(props: {
  locale: AppLocale;
  projectId: string;
  initialBundle?: OpenStyleMapBundle;
  initialPrompt?: string;
  initialReferenceImage?: ReferenceImage;
  initialDataset?: InstantMapDataset;
  initialThumbnail?: InstantRenderThumbnail;
  sourceWorkTitle?: string;
  onViewSourceWork?: () => void;
  onProjectChange?: (input: { bundle: OpenStyleMapBundle; prompt: string; referenceImage: ReferenceImage | null; dataset: InstantMapDataset; thumbnail: InstantRenderThumbnail | null }) => void;
  onOpenProfessional: () => void;
}) {
  const copy = instantCopy[props.locale];
  const previousLocaleRef = useRef(props.locale);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dataInputRef = useRef<HTMLInputElement | null>(null);
  const [bundle, setBundle] = useState<OpenStyleMapBundle>(() => props.initialBundle ?? rawOpenStyleBundle);
  const [artifact, setArtifact] = useState<CartographyRenderArtifact | null>(null);
  const [thumbnail, setThumbnail] = useState<InstantRenderThumbnail | null>(() => props.initialThumbnail ?? null);
  const [profile, setProfile] = useState<InstantDataProfile | null>(null);
  const [prompt, setPrompt] = useState(() => props.initialPrompt || copy.defaultPrompt);
  const [status, setStatus] = useState<RunStatus>("idle");
  const [events, setEvents] = useState<InstantAgentEvent[]>([]);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const [agentFailure, setAgentFailure] = useState<AgentFailureDescription | null>(null);
  const [referenceImage, setReferenceImage] = useState<ReferenceImage | null>(() => props.initialReferenceImage ?? null);
  const [dataset, setDataset] = useState<InstantMapDataset>(() => props.initialDataset ?? demoMapDataset);
  const [beforeExpanded, setBeforeExpanded] = useState(false);
  const [isImportingData, setIsImportingData] = useState(false);
  const observationRef = useRef<InstantRenderObservation | null>(null);
  const mapGroup = useMemo(() => new InstantDemoMapGroup(), [dataset.id]);
  const [runtime, setRuntime] = useState(() => readRuntimeConfig());
  const isStyled = bundle.createdBy !== "baseline";
  const completedTools = events.filter((event) => event.kind === "tool-result").length;
  const progressIndex = status === "done" ? 4 : status === "running" ? Math.min(3, completedTools) : 0;

  useEffect(() => {
    let cancelled = false;
    void loadRuntimeSecret(aiSecretKey, fallbackAiSecretKey).then((apiKey) => {
      if (cancelled) return;
      setRuntime((current) => ({ ...current, ai: { ...current.ai, apiKey: apiKey ?? "" } }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const previousDefault = instantCopy[previousLocaleRef.current].defaultPrompt;
    setPrompt((current) => current === previousDefault ? copy.defaultPrompt : current);
    if (bundle.createdBy === "preset" && bundle.presetId) {
      const preset = instantOpenStylePresets.find((candidate) => candidate.id === bundle.presetId);
      const name = (copy.presetNames as Record<string, string>)[bundle.presetId] ?? preset?.title ?? bundle.title;
      setSummary(copy.presetSummary(name));
    } else if (bundle.createdBy === "agent" && previousLocaleRef.current !== props.locale) {
      setSummary("");
    }
    setEvents([]);
    setError("");
    previousLocaleRef.current = props.locale;
  }, [bundle.createdBy, bundle.presetId, bundle.title, copy.defaultPrompt, copy.presetNames, copy.presetSummary, props.locale]);

  useEffect(() => {
    props.onProjectChange?.({ bundle, prompt, referenceImage, dataset, thumbnail });
  }, [bundle, dataset, prompt, referenceImage, props.onProjectChange, thumbnail]);

  function appendEvent(event: InstantAgentEvent) {
    setEvents((current) => {
      const last = current.at(-1);
      if (event.kind === "text" && last?.kind === "text") {
        return [...current.slice(0, -1), { ...last, detail: `${last.detail ?? ""}${event.detail ?? ""}` }].slice(-20);
      }
      return [...current, event].slice(-20);
    });
  }

  async function runAgent(request = prompt) {
    if (!profile || status === "running" || !request.trim()) return;
    setPrompt(request);
    setStatus("running");
    setEvents([]);
    setSummary("");
    setError("");
    setAgentFailure(null);
    observationRef.current = null;
    try {
      const result = await runInstantCartographyAgent({
        config: runtime.ai,
        locale: props.locale,
        prompt: request,
        profile,
        currentBundle: bundle,
        referenceImage: referenceImage ?? undefined,
        getObservation: () => observationRef.current,
        onBundle: (nextBundle) => {
          setThumbnail(null);
          setBundle(nextBundle);
        },
        onEvent: appendEvent,
      });
      setSummary(result.text || copy.completedFallback(result.steps));
      setStatus("done");
    } catch (reason) {
      const failure = describeAgentFailure({ reason, debug: lastAgentFetchDebug, locale: props.locale, model: runtime.ai.model });
      setAgentFailure(failure);
      setError(failure.detail);
      appendEvent({ id: `error-${Date.now()}`, kind: "error", title: failure.title, detail: failure.detail });
      setStatus("error");
    }
  }

  function applyPreset(presetId: string) {
    const preset = instantOpenStylePresets.find((candidate) => candidate.id === presetId);
    if (!preset || status === "running") return;
    const name = (copy.presetNames as Record<string, string>)[preset.id] ?? preset.title;
    setThumbnail(null);
    setBundle(preset.bundle);
    setStatus("done");
    setEvents([]);
    setError("");
    setAgentFailure(null);
    setSummary(copy.presetSummary(name));
  }

  function restoreOriginal() {
    setThumbnail(null);
    setBundle(rawOpenStyleBundle);
    setStatus("idle");
    setEvents([]);
    setSummary("");
    setError("");
    setAgentFailure(null);
  }

  function chooseReference(file: File | undefined) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError(copy.referenceTooLarge);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setReferenceImage({ name: file.name, dataUrl: String(reader.result), mediaType: file.type || "image/png" });
      setError("");
    };
    reader.onerror = () => setError(String(reader.error ?? "Unable to read reference image."));
    reader.readAsDataURL(file);
  }

  async function chooseData(file: File | undefined) {
    if (!file) return;
    setIsImportingData(true);
    setError("");
    try {
      const nextDataset = await readGeoJsonFile(file);
      setDataset(nextDataset);
      setBundle(rawOpenStyleBundle);
      setProfile(null);
      setArtifact(null);
      setThumbnail(null);
      setStatus("idle");
      setEvents([]);
      setSummary("");
      setError("");
      setAgentFailure(null);
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : "DATA_NOT_GEOJSON";
      setError(copy.dataErrors[code as keyof typeof copy.dataErrors] ?? copy.dataErrors.DATA_NOT_GEOJSON);
    } finally {
      setIsImportingData(false);
    }
  }

  return (
    <main className="instant-shell">
      <section className="instant-stage">
        <section className={`magic-map-shell ${isStyled ? "has-result" : "is-baseline"}`}>
          <InstantDemoMap key={`result-${dataset.id}`} label={copy.resultMap} bundle={bundle} dataset={dataset} group={mapGroup} focusForCreation onDataProfile={setProfile} onArtifact={setArtifact} onThumbnail={setThumbnail} onRenderObservation={(value) => { observationRef.current = value; }} />

          <section className="magic-experience-card">
            <div className="magic-map-context">
              <span>{copy.currentResult}</span>
              <strong>{dataset.kind === "demo" ? copy.mapTitle : dataset.name}</strong>
              <em>{profile ? copy.featureStats(profile.totalFeatures, profile.layers.length) : copy.loadingData}</em>
              {dataset.kind === "uploaded-geojson" ? <small>{copy.localDataset} · {copy.dataSize(dataset.byteSize ?? 0)} · {dataset.geometryTypes?.join(" / ")}</small> : null}
            </div>

            {props.sourceWorkTitle ? <button type="button" className="creation-source-link" onClick={props.onViewSourceWork}><span>{props.locale === "zh-CN" ? "基于作品" : "Based on"}</span><strong>{props.sourceWorkTitle}</strong></button> : null}

            <label className="magic-prompt-box">
              <span>{copy.promptLabel}</span>
              <textarea value={prompt} placeholder={copy.promptPlaceholder} onChange={(event) => setPrompt(event.target.value)} rows={2} />
              <div className="magic-prompt-actions">
                <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { chooseReference(event.target.files?.[0]); event.currentTarget.value = ""; }} />
                <input ref={dataInputRef} type="file" accept=".geojson,.json,application/geo+json,application/json" hidden onChange={(event) => { void chooseData(event.target.files?.[0]); event.currentTarget.value = ""; }} />
                <button type="button" className={`dataset-button ${isImportingData ? "is-importing" : ""}`} disabled={isImportingData || status === "running"} onClick={() => dataInputRef.current?.click()}>{isImportingData ? <LoaderCircle size={16} /> : <FileUp size={16} />}<span><strong>{isImportingData ? copy.importingData : copy.uploadData}</strong><em>{copy.uploadDataHint}</em></span></button>
                <button type="button" className="reference-button" onClick={() => fileInputRef.current?.click()}><ImagePlus size={16} /><span><strong>{copy.reference}</strong><em>{copy.referenceHint}</em></span></button>
                <button type="button" className="generate-button" disabled={!profile || status === "running" || isImportingData || !prompt.trim()} onClick={() => void runAgent()} data-testid="run-cartography-agent">
                  {status === "running" ? <Bot size={17} className="is-running" /> : <Sparkles size={17} />}{status === "running" ? copy.generating : copy.generate}
                </button>
              </div>
            </label>

            {referenceImage ? <div className="reference-preview"><img src={referenceImage.dataUrl} alt="" /><span><strong>{referenceImage.name}</strong><em>{copy.referencePrivacy}</em></span><button type="button" aria-label={copy.removeReference} onClick={() => setReferenceImage(null)}><Trash2 size={15} /></button></div> : null}

            <div className="magic-presets">
              <span>{copy.presets}</span>
              <div>{instantOpenStylePresets.map((preset) => <button key={preset.id} type="button" className={bundle.presetId === preset.id ? "selected" : ""} onClick={() => applyPreset(preset.id)}><i>{preset.swatches.map((color) => <b key={color} style={{ background: color }} />)}</i>{(copy.presetNames as Record<string, string>)[preset.id]}</button>)}</div>
            </div>

            {status !== "idle" ? (
              <section className={`magic-agent-card status-${status}`} aria-live="polite">
                <div className="magic-progress">{copy.progress.map((label, index) => <span key={label} className={index < progressIndex ? "done" : index === progressIndex && status === "running" ? "active" : ""}>{index < progressIndex || status === "done" ? <Check size={13} /> : <i />}{label}</span>)}</div>
                {error ? <div className="magic-error"><strong>{agentFailure?.title ?? copy.realAgentFailure}</strong><span>{agentFailure?.message ?? copy.honestFailure}</span><em>{error}</em>{status === "error" ? <div className="magic-error-actions"><button type="button" onClick={() => void runAgent()}>{copy.retryAgent}</button><button type="button" onClick={props.onOpenProfessional}>{copy.checkModelSettings}</button></div> : null}</div> : null}
                {summary ? <div className="magic-result-summary"><span className="result-spark"><Sparkles size={16} /></span><div><strong>{bundle.createdBy === "preset" ? copy.presetApplied : copy.designComplete}</strong><p>{summary}</p></div></div> : null}
                {status === "done" ? <div className="magic-followups"><span>{copy.refine}</span>{copy.followups.map((label) => <button type="button" key={label} onClick={() => void runAgent(`${prompt}\n\n${label}`)}>{label}</button>)}</div> : null}
              </section>
            ) : null}
          </section>

          <aside className={`before-preview ${beforeExpanded ? "expanded" : ""}`}>
            <button type="button" className="before-preview-header" onClick={() => setBeforeExpanded((value) => !value)} aria-label={beforeExpanded ? copy.collapseBefore : copy.expandBefore}><span>{copy.originalMap}</span><strong>{copy.baselineMap}</strong><Maximize2 size={13} /></button>
            <div className="before-map-wrap"><InstantDemoMap key={`before-${dataset.id}`} label={copy.baselineMap} bundle={rawOpenStyleBundle} dataset={dataset} group={mapGroup} focusForCreation interactive={false} /></div>
          </aside>

          <div className="magic-map-actions">
            <button type="button" onClick={() => mapGroup.zoomBy(-0.75)} aria-label={copy.zoomOut}><ZoomOut size={16} /></button>
            <button type="button" onClick={() => mapGroup.zoomBy(0.75)} aria-label={copy.zoomIn}><ZoomIn size={16} /></button>
            <button type="button" onClick={() => mapGroup.reset()} aria-label={copy.reset}><RotateCcw size={16} /></button>
            {isStyled ? <button type="button" className="restore" onClick={restoreOriginal} aria-label={copy.resetStyle}><X size={16} /></button> : null}
          </div>

          <div className="magic-artifact-evidence" aria-hidden="true" data-style-ref={artifact?.styleRef} data-content-hash={artifact?.contentHash} />
          <div className="instant-attribution">{dataset.attribution || instantDemoDataSummary.attribution}</div>
        </section>
      </section>
    </main>
  );
}
