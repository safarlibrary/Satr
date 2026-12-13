import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import background from "../../assets/media/receipt-bg.webp";
import "./receipt.css";
import { translate as t } from "../../lib/i18n";

const rand = (a, b) => a + Math.random() * (b - a);
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// صوت الطابعة (اختياري): ضوضاء قصيرة مفلترة مع كل دفعة ورق. ما يشتغل إلا بعد ما العميل يضغط زر الصوت.
function createSound() {
  let ctx = null;
  let noise = null;
  const ensure = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const len = Math.floor(ctx.sampleRate * 0.25);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  };
  const play = (type, freq, q, peak, dur) => {
    if (!ctx || !noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.03);
  };
  return {
    enable: ensure,
    burst: () => play("bandpass", 2400 + Math.random() * 700, 1.2, 0.1, 0.11),
    tear: () => play("highpass", 1800, 0.7, 0.14, 0.2),
  };
}

// طابعة تطلع الفاتورة: تنزل من الفتحة على دفعات مثل الطابعة الحرارية، ثم تقدر تسحبها لتمزّقها أو تضغط الطابعة تطبعها من جديد.
export function ReceiptPrinter({ title, receipt, children, ready = true, compact = false }) {
  const paper = useRef(null);
  const actions = useRef(null);
  const anim = useRef(null);
  const timers = useRef([]);
  const drag = useRef(null);
  const sound = useRef(null);
  const phaseRef = useRef("idle");
  const [phase, setPhaseState] = useState("idle"); // idle | printing | ready | tearing
  const [soundOn, setSoundOn] = useState(false);
  const setPhase = (p) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  const stopAll = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    anim.current?.cancel();
    anim.current = null;
  };

  // نصغّر الفاتورة (zoom) بقدر ما يلزم عشان تنعرض كاملة مع أزرارها بدون نزول
  const fit = (el) => {
    const rc = el.firstElementChild;
    if (!rc) return;
    rc.style.zoom = "1";
    window.scrollTo(0, 0);
    const top = el.parentElement.getBoundingClientRect().top;
    const room = window.innerHeight - top - (actions.current?.offsetHeight ?? 0) - 70;
    const pad = el.offsetHeight - rc.offsetHeight;
    const z = Math.max(0.62, Math.min(1, (room - pad) / rc.offsetHeight));
    rc.style.zoom = String(Math.round(z * 100) / 100);
  };

  const print = useCallback(async () => {
    const el = paper.current;
    if (!el) return;
    stopAll();
    if (reduced()) {
      el.style.visibility = "visible";
      el.style.transform = "none";
      setPhase("ready");
      return;
    }
    try {
      await document.fonts?.ready;
    } catch {
      /* نكمّل */
    }
    if (compact) fit(el);
    const h = el.offsetHeight + 16;
    setPhase("printing");
    el.style.visibility = "visible";
    const D = 2100;
    const bursts = 10;
    const pose = (y) => `translate(${rand(-0.5, 0.5).toFixed(2)}px, ${y.toFixed(1)}px) rotate(${rand(-0.1, 0.1).toFixed(3)}deg)`;
    const frames = [{ offset: 0, transform: `translateY(${-h}px)`, easing: "linear" }];
    let prev = -h;
    for (let i = 1; i <= bursts; i += 1) {
      const start = ((i - 1) / bursts) * 0.93 + 0.02;
      const end = start + 0.062;
      const y = -h + h * (i / bursts);
      frames.push({ offset: start, transform: pose(prev), easing: "cubic-bezier(.4,0,.55,1)" });
      frames.push({ offset: end, transform: pose(y), easing: "linear" });
      prev = y;
      later(() => sound.current?.burst(), start * D);
    }
    frames.push({ offset: 0.965, transform: "translateY(2px)", easing: "ease-out" }, { offset: 1, transform: "translateY(0)" });
    const a = el.animate(frames, { duration: D, fill: "forwards" });
    anim.current = a;
    a.onfinish = () => {
      el.style.transform = "none";
      a.cancel();
      anim.current = null;
      setPhase("ready");
    };
  }, []);

  const tearOff = useCallback(
    (fromY = 0, fromX = 0, fromRot = 0) => {
      const el = paper.current;
      if (!el) return;
      stopAll();
      setPhase("tearing");
      sound.current?.tear();
      if (reduced()) {
        el.style.visibility = "hidden";
        later(print, 250);
        return;
      }
      const fall = window.innerHeight + el.offsetHeight;
      const side = fromX >= 0 ? 1 : -1;
      const a = el.animate(
        [
          { transform: `translate(${fromX}px, ${fromY}px) rotate(${fromRot}deg)` },
          { transform: `translate(${fromX + side * 36}px, ${fromY + fall}px) rotate(${fromRot + side * 9}deg)` },
        ],
        { duration: 640, easing: "cubic-bezier(.5,0,.85,.4)", fill: "forwards" },
      );
      anim.current = a;
      a.onfinish = () => {
        el.style.visibility = "hidden";
        a.cancel();
        anim.current = null;
        later(print, 420);
      };
    },
    [print],
  );

  useEffect(() => {
    if (!ready) return undefined;
    later(print, 450);
    return () => stopAll();
  }, [ready, print]);

  // السحب: بالماوس من أي مكان في الورقة، وبالجوال من زر «اسحب» فقط (عشان ما نمنع تمرير الصفحة)
  const onDown = (e) => {
    if (phaseRef.current !== "ready") return;
    const fromHandle = e.target.closest?.(".rc-grab");
    if (e.pointerType !== "mouse" && !fromHandle) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, rot: 0 };
    e.currentTarget.classList.add("is-dragging");
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    d.dy = Math.max(0, e.clientY - d.y);
    d.dx = (e.clientX - d.x) * 0.35;
    d.rot = d.dx * 0.05;
    e.currentTarget.style.transform = `translate(${d.dx}px, ${d.dy}px) rotate(${d.rot}deg)`;
  };
  const onUp = (e) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const el = e.currentTarget;
    el.classList.remove("is-dragging");
    if (d.dy > 110) return tearOff(d.dy, d.dx, d.rot);
    const back = el.animate([{ transform: el.style.transform || "none" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)" });
    back.onfinish = () => {
      el.style.transform = "none";
    };
  };

  const toggleSound = () => {
    if (!soundOn) {
      sound.current ??= createSound();
      sound.current.enable();
    }
    setSoundOn((v) => !v);
    if (soundOn && sound.current) sound.current = null;
  };

  return (
    <div className={`rp-stage ${compact ? "rp-compact" : ""}`} style={{ "--rp-bg": `url(${background})` }}>
      <div className="rp-inner">
        <button type="button" className="rp-sound" aria-pressed={soundOn} aria-label={soundOn ? t("أوقف صوت الطابعة") : t("شغّل صوت الطابعة")} onClick={toggleSound}>
          {soundOn ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}
        </button>
        {title && <h1 className="rp-title">{title}</h1>}
        <div className={`rp-printer ${phase === "printing" ? "is-printing" : ""}`}>
          <button type="button" className="rp-front" aria-label={t("اطبع الفاتورة من جديد")} onClick={() => phaseRef.current === "ready" && tearOff()}>
            <span className="rp-slot" />
            <span className="rp-led" />
            <span className="rp-vents" />
            <span className="rp-brand">SAFARLIBRARY</span>
          </button>
          <span className="rp-lip" />
        </div>
        <div className="rp-feed">
          <div ref={paper} className={`rc-paper ${phase === "ready" ? "is-grab" : ""}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            {receipt}
            <span className="rc-grab" aria-hidden="true">
              {t("اسحب ⬇")}
            </span>
          </div>
        </div>
        <p className="rp-hint" aria-live="polite">
          {phase === "ready" ? t("اسحب الورقة لتحت، أو اضغط الطابعة تطبعها من جديد") : phase === "printing" ? t("جاري طباعة فاتورتك…") : ""}
        </p>
        <div ref={actions} className="rp-actions" inert={phase !== "ready" || undefined}>
          {children}
        </div>
      </div>
    </div>
  );
}
