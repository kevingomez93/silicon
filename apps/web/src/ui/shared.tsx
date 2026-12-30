import { useEffect, useRef, type ReactNode } from "react";
export function IconButton({
  title,
  children,
  onClick,
  active = false,
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      className={"icon " + (active ? "active" : "")}
      aria-label={title}
      title={title}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function Pop({
  title,
  trigger,
  children,
}: {
  title: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function outside(e: Event) {
      if (ref.current && !ref.current.contains(e.target as Node))
        ref.current.open = false;
    }
    function esc(e: KeyboardEvent) {
      if (ref.current && e.key === "Escape") ref.current.open = false;
    }
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", esc);
    };
  }, []);
  return (
    <details ref={ref}>
      <summary aria-label={title} title={title}>
        {trigger}
      </summary>
      <div className="popup">{children}</div>
    </details>
  );
}
export function Divider({
  onMove,
  horizontal = false,
}: {
  onMove: (v: number) => void;
  horizontal?: boolean;
}) {
  return (
    <div
      className={horizontal ? "resize horizontal" : "resize"}
      role="separator"
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          onMove(horizontal ? e.movementY : e.movementX);
      }}
    />
  );
}
