// حركة بسيطة: نقطة تطير من زر الإضافة إلى أيقونة السلة، والسلة تنبض
export function flyToCart(fromEl) {
  try {
    const cart = document.querySelector("[data-cart-btn]");
    if (!fromEl || !cart) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const a = fromEl.getBoundingClientRect();
    const b = cart.getBoundingClientRect();
    const dot = document.createElement("div");
    dot.setAttribute("aria-hidden", "true");
    Object.assign(dot.style, {
      position: "fixed",
      zIndex: 9999,
      pointerEvents: "none",
      width: "26px",
      height: "26px",
      borderRadius: "50%",
      background: "var(--color-butter)",
      border: "2px solid var(--color-ink)",
      left: `${a.left + a.width / 2 - 13}px`,
      top: `${a.top + a.height / 2 - 13}px`,
    });
    document.body.appendChild(dot);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const fly = dot.animate(
      [
        { transform: "translate(0,0) scale(1)", opacity: 1 },
        { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 40}px) scale(1.15)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx}px,${dy}px) scale(0.4)`, opacity: 0.6 },
      ],
      { duration: 650, easing: "cubic-bezier(.3,.7,.4,1)" },
    );
    fly.onfinish = () => {
      dot.remove();
      cart.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.25) rotate(-8deg)" }, { transform: "scale(1)" }],
        { duration: 350, easing: "ease-out" },
      );
    };
  } catch {
    /* الحركة تجميل فقط */
  }
}
