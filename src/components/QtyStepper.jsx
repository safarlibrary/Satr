import { loc } from "../lib/i18n";
import { Minus, Plus } from "lucide-react";
import { translate as t } from "../lib/i18n";

export function QtyStepper({
  value: c,
  onChange: r,
  label: o,
  small: f = false,
}) {
  const g = f ? "h-11" : "h-[54px]";
  return (
    <div
      className={`inline-flex items-center ${g} rounded-2xl border-2 border-ink bg-card overflow-hidden`}
    >
      <button
        className="w-11 h-full grid place-items-center bg-transparent border-0"
        aria-label={t("زيادة كمية {o}", { o: o })}
        onClick={() => r(c + 1)}
      >
        <Plus size={18} strokeWidth={2.6} />
      </button>
      <span
        className="min-w-8 text-center font-bold text-[17px]"
        aria-live="polite"
      >
        {c.toLocaleString(loc())}
      </span>
      <button
        className="w-11 h-full grid place-items-center bg-transparent border-0"
        aria-label={t("تقليل كمية {o}", { o: o })}
        onClick={() => r(c - 1)}
      >
        <Minus size={18} strokeWidth={2.6} />
      </button>
    </div>
  );
}
