import { ArrowLeft, ArrowRight, Check, Layers3, Sparkles } from "lucide-react";
import { useMemo } from "react";

import { platformCopy } from "@/app/platform-copy";
import { InstantDemoMap, InstantDemoMapGroup } from "@/features/instant-demo/InstantDemoMap";
import { rawOpenStyleBundle } from "@/features/instant-demo/openstyle-map";
import type { AppLocale } from "@/i18n/locale";
import type { MapWork } from "@/works/catalog";
import { workText } from "@/works/catalog";

export function WorkDetailPage(props: { locale: AppLocale; work: MapWork; onBack: () => void; onRemix: () => void; onProfessional: () => void }) {
  const copy = platformCopy[props.locale];
  const group = useMemo(() => new InstantDemoMapGroup(), []);
  return (
    <main className="work-detail-page">
      <section className="work-detail-map">
        <InstantDemoMap label={copy.after} bundle={props.work.bundle} group={group} />
        <button type="button" className="work-detail-back" onClick={props.onBack}><ArrowLeft size={14} />{copy.workBack}</button>
        <div className="work-detail-before">
          <header><span>{copy.before}</span><strong>OpenStyle baseline</strong></header>
          <div><InstantDemoMap label={copy.before} bundle={rawOpenStyleBundle} group={group} interactive={false} /></div>
        </div>
        <span className="work-detail-render"><Layers3 size={13} />{copy.realRender}</span>
      </section>
      <aside className="work-detail-panel">
        <span className="work-detail-kind">{copy.official} · {workText(props.work.location, props.locale)}</span>
        <h1>{workText(props.work.title, props.locale)}</h1>
        <p>{workText(props.work.description, props.locale)}</p>
        <div className="work-detail-tags">{props.work.tags.map((tag) => <i key={workText(tag, props.locale)}>{workText(tag, props.locale)}</i>)}</div>
        <button type="button" className="work-remix" onClick={props.onRemix}><Sparkles size={16} />{copy.remix}<ArrowRight size={15} /></button>
        <section>
          <h2>{copy.designNotes}</h2>
          <ul>
            <li><Check size={14} />{props.locale === "zh-CN" ? "主干道路、水系与城市结构获得清晰的视觉层级。" : "Primary roads, water, and urban form receive a clear visual hierarchy."}</li>
            <li><Check size={14} />{props.locale === "zh-CN" ? `${props.work.bundle.entries.length} 条 OpenStyle 图层规则` : `${props.work.bundle.entries.length} OpenStyle layer rules`}</li>
            <li><Check size={14} />{props.locale === "zh-CN" ? "Before 与 After 使用相同数据和视域" : "Before and After share the same data and view"}</li>
          </ul>
        </section>
        <section>
          <h2>{copy.provenance}</h2>
          <p>{copy.provenanceText}</p>
          <code>{props.work.thumbnail.styleRef}</code>
        </section>
        <button type="button" className="work-professional" onClick={props.onProfessional}>{copy.openProfessional}<ArrowRight size={14} /></button>
      </aside>
    </main>
  );
}
