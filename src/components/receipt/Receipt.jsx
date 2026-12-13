import boyImage from "../../assets/brand/boy.webp";
import wordPath from "../../assets/brand/wordmark.path?raw";
import wordMeta from "../../assets/brand/wordmark.meta?raw";
import { code39Bars } from "./barcode";
import { translate as t } from "../../lib/i18n";

const WORD_WIDTH = Number(wordMeta) || 4720;

function Barcode({ value }) {
  const { bars, width, text } = code39Bars(value);
  if (!text) return null;
  return (
    <svg className="rc-barcode" viewBox={`0 0 ${width} 40`} preserveAspectRatio="none" role="img" aria-label={t("باركود {text}", { text: text })}>
      {bars.map(([x, w]) => (
        <rect key={x} x={x} y="0" width={w} height="40" fill="#2b2438" />
      ))}
    </svg>
  );
}

// الفاتورة بتصميم الإيصال: شعار safarlibrary + الولد + بنود + إجمالي + باركود.
// meta: [{label, value, mono}]، items: [{name, sub, price}]، rows: [{label, value}]
export function Receipt({ compact = false, meta = [], items = [], rows = [], total, stamp, stampTone = "leaf", note, code, site = "safarlibrary.com" }) {
  return (
    <div className={`rc ${compact ? "rc-compact" : ""}`}>
      <div className="rc-head">
        <div className="rc-mark">
          <svg viewBox={`-20 -900 ${WORD_WIDTH + 60} 1330`} role="img" aria-label="safarlibrary">
            <path d={wordPath} fill="#3f7963" stroke="#3b3242" strokeWidth="26" paintOrder="stroke" strokeLinejoin="round" />
          </svg>
          <small>{t("مكتبة سفر · فاتورة")}</small>
        </div>
        <img className="rc-boy" src={boyImage} alt="" draggable={false} />
      </div>
      <hr className="rc-dash" />
      <dl className="rc-meta">
        {meta.map((m) => (
          <div key={m.label}>
            <dt>{m.label}</dt>
            <dd>{m.mono ? <span className="rc-mono">{m.value}</span> : m.value}</dd>
          </div>
        ))}
      </dl>
      <hr className="rc-dash" />
      <h2 className="rc-h">{t("الطلب")}</h2>
      <ol className="rc-items">
        {items.map((it, i) => (
          <li key={i}>
            <span className="rc-n">{String(i + 1).padStart(2, "0")}.</span>
            <span className="rc-t">
              <b>{it.name}</b>
              {it.sub && <small>{it.sub}</small>}
            </span>
            <span className="rc-p">{it.price}</span>
          </li>
        ))}
      </ol>
      <hr className="rc-dash" />
      <dl className="rc-sum">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      <div className="rc-total">
        <span>{t("الإجمالي")}</span>
        <span>{total}</span>
      </div>
      {stamp && <span className={`rc-stamp rc-stamp-${stampTone}`}>{stamp}</span>}
      {note && <p className="rc-note">{note}</p>}
      <hr className="rc-dash" />
      <div className="rc-foot">
        <p className="rc-thanks">{t("يعطيك العافية 💚")}</p>
        {code && <Barcode value={code} />}
        {code && <span className="rc-mono rc-code">{code}</span>}
        <span className="rc-mono rc-code">{site}</span>
      </div>
    </div>
  );
}
