import React, { useRef, useEffect } from "react";

// Keep the results within the visible area when the phone keyboard opens.
export default function Sheet({ open, panel, collapse, expand, children }) {
  const ref = useRef();
  const start = useRef(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    function resize() {
      const bottom = Math.max(
        0,
        innerHeight - viewport.height - viewport.offsetTop,
      );
      ref.current.style.setProperty("--keyboard", bottom + "px");
    }
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
    };
  }, []);
  function finish(e) {
    if (start.current === null) return;
    const distance = e.clientY - start.current;
    start.current = null;
    ref.current.style.translate = "";
    if (Math.abs(distance) < 6) open ? collapse() : expand();
    else if (distance > 32) collapse();
    else if (distance < -32 && !open) expand();
  }
  return (
    <div className={"sheet panel-" + panel} ref={ref}>
      <div
        className="grip"
        onPointerDown={(e) => {
          start.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (start.current === null) return;
          const delta = e.clientY - start.current;
          ref.current.style.translate =
            "0 " + Math.min(100, Math.max(open ? 0 : -22, delta)) + "px";
        }}
        onPointerUp={finish}
        onPointerCancel={() => {
          start.current = null;
          ref.current.style.translate = "";
        }}
      >
        <button
          aria-label={open ? "Collapse panel" : "Expand results"}
          onClick={(e) => {
            if (e.detail === 0) open ? collapse() : expand();
          }}
        />
      </div>
      {["stay", "info", "details"].includes(panel) && (
        <button className="mobile close" aria-label="Close" onClick={collapse}>
          ✕
        </button>
      )}
      {children}
    </div>
  );
}
