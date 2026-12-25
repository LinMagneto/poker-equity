import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

type Drag = { from: number; target: number | null; x: number; y: number };
type Hold = {
  button: HTMLButtonElement;
  pointer: number;
  from: number;
  x: number;
  y: number;
  timer: number;
  active: boolean;
};
function destination(h: Hold, x: number, y: number) {
  const target = document
    .elementFromPoint(x, y)
    ?.closest<HTMLElement>("[data-seat]");
  if (
    !target ||
    target === h.button ||
    target.parentElement !== h.button.parentElement
  )
    return null;
  return Number(target.dataset.seat);
}

export function useSeatDrag(onSwap?: (from: number, to: number) => void) {
  const held = useRef<Hold | null>(null);
  const blockClick = useRef(false);
  const [drag, setDrag] = useState<Drag | null>(null);

  function cancel() {
    const h = held.current;
    if (!h) return;
    held.current = null;
    window.clearTimeout(h.timer);
    if (h.button.hasPointerCapture(h.pointer))
      h.button.releasePointerCapture(h.pointer);
    setDrag(null);
  }
  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, []);
  function down(e: ReactPointerEvent<HTMLButtonElement>, from: number) {
    if (!e.isPrimary || e.button !== 0) return;
    blockClick.current = false;
    if (!onSwap) return;
    cancel();
    const button = e.currentTarget;
    const h: Hold = {
      from,
      button,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      active: false,
      timer: 0,
    };
    button.setPointerCapture(e.pointerId);
    held.current = h;
    h.timer = window.setTimeout(() => {
      if (held.current !== h) return;
      h.active = true;
      blockClick.current = true;
      setDrag({ from, target: null, x: h.x, y: h.y });
    }, 380);
  }
  function move(e: ReactPointerEvent<HTMLButtonElement>) {
    const h = held.current;
    if (!h || h.pointer !== e.pointerId) return;
    const { clientX: x, clientY: y } = e;
    if (!h.active) {
      if (Math.hypot(x - h.x, y - h.y) > 10) {
        blockClick.current = true;
        cancel();
      }
      return;
    }
    setDrag({ from: h.from, target: destination(h, x, y), x, y });
  }
  function up(e: ReactPointerEvent<HTMLButtonElement>) {
    const h = held.current;
    if (!h || h.pointer !== e.pointerId) return;
    const to = h.active ? destination(h, e.clientX, e.clientY) : null;
    cancel();
    if (to !== null) onSwap?.(h.from, to);
  }
  function abort(e: ReactPointerEvent<HTMLButtonElement>) {
    if (held.current?.pointer === e.pointerId) cancel();
  }
  const handlers = (id: number, open?: (id: number) => void) => ({
    "data-seat": id,
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => down(e, id),
    onPointerMove: move,
    onPointerUp: up,
    onPointerCancel: abort,
    onLostPointerCapture: abort,
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      if (!blockClick.current || e.detail === 0) open?.(id);
      blockClick.current = false;
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => {
      if (onSwap) e.preventDefault();
    },
  });
  return { drag, handlers };
}
