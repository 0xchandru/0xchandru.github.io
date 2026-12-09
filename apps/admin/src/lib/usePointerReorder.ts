import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

interface DragRect {
  left: number;
  top: number;
  height: number;
  centerX: number;
  centerY: number;
}

interface PointerDragSession<T> {
  pointerId: number;
  id: string;
  fromIndex: number;
  targetIndex: number;
  startX: number;
  startY: number;
  startScrollY: number;
  stepHeight: number;
  rects: DragRect[];
  baselineItems: T[];
}

interface PointerDragVisual<T> {
  id: string;
  fromIndex: number;
  targetIndex: number;
  offsetX: number;
  offsetY: number;
  stepHeight: number;
  rects: DragRect[];
  baselineItems: T[];
}

function measureRects(
  container: HTMLElement | null,
  selector: string,
  count: number,
  fallbackStep: number,
): { rects: DragRect[]; stepHeight: number } {
  const els = container?.querySelectorAll<HTMLElement>(selector);
  if (els && els.length === count && count > 0) {
    const rects = Array.from(els).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        height: r.height,
        centerX: r.left + r.width / 2,
        centerY: r.top + r.height / 2,
      };
    });
    if (rects.some((r) => r.height > 0)) {
      const first = rects[0]!;
      const second = rects[1];
      const stepHeight =
        second && second.top > first.top + 8 ? second.top - first.top : first.height + 12;
      return { rects, stepHeight };
    }
  }

  return {
    rects: Array.from({ length: count }, (_, idx) => ({
      left: 0,
      top: idx * fallbackStep,
      height: fallbackStep - 12,
      centerX: 160,
      centerY: idx * fallbackStep + (fallbackStep - 12) / 2,
    })),
    stepHeight: fallbackStep,
  };
}

export function usePointerReorder<T extends { id: string }>(options: {
  items: T[];
  mode?: 'vertical' | 'grid';
  disabled?: boolean;
  onCommit: (reordered: T[]) => void;
}) {
  const { items, mode = 'vertical', disabled = false, onCommit } = options;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sessionRef = useRef<PointerDragSession<T> | null>(null);
  const [dragVisual, setDragVisual] = useState<PointerDragVisual<T> | null>(null);

  useEffect(() => {
    return () => {
      sessionRef.current = null;
    };
  }, []);

  const moveByDelta = (id: string, delta: -1 | 1) => {
    if (disabled) return;
    const idx = items.findIndex((item) => item.id === id);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(idx, 1);
    if (!moved) return;
    next.splice(nextIdx, 0, moved);
    onCommit(next);
  };

  const handleGripPointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    id: string,
    rowIndex: number,
  ) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const { rects, stepHeight } = measureRects(
      containerRef.current,
      '[data-reorder-item]',
      items.length,
      132,
    );
    const baselineItems = [...items];
    sessionRef.current = {
      pointerId: e.pointerId,
      id,
      fromIndex: rowIndex,
      targetIndex: rowIndex,
      startX: e.clientX,
      startY: e.clientY,
      startScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
      stepHeight,
      rects,
      baselineItems,
    };
    setDragVisual({
      id,
      fromIndex: rowIndex,
      targetIndex: rowIndex,
      offsetX: 0,
      offsetY: 0,
      stepHeight,
      rects,
      baselineItems,
    });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events in tests
    }
  };

  const handleGripPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const session = sessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    e.preventDefault();

    if (typeof window !== 'undefined') {
      const edgeZone = 76;
      if (e.clientY < edgeZone) {
        window.scrollBy({ top: -10 });
      } else if (e.clientY > window.innerHeight - edgeZone) {
        window.scrollBy({ top: 10 });
      }
    }

    const scrollDeltaY = typeof window !== 'undefined' ? window.scrollY - session.startScrollY : 0;
    const offsetX = mode === 'grid' ? e.clientX - session.startX : 0;
    const offsetY = e.clientY - session.startY + scrollDeltaY;
    const origin = session.rects[session.fromIndex];
    if (!origin) return;

    let nextTargetIdx = session.fromIndex;
    if (mode === 'grid') {
      const movedX = origin.centerX + offsetX;
      const movedY = origin.centerY + offsetY;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let i = 0; i < session.rects.length; i += 1) {
        const slot = session.rects[i]!;
        const dist = Math.hypot(movedX - slot.centerX, movedY - slot.centerY);
        if (dist < bestDist) {
          bestDist = dist;
          nextTargetIdx = i;
        }
      }
    } else {
      const movingCenterY = origin.centerY + offsetY;
      for (let i = 0; i < session.rects.length; i += 1) {
        const slot = session.rects[i]!;
        if (i < session.fromIndex && movingCenterY < slot.centerY) {
          nextTargetIdx = Math.min(nextTargetIdx, i);
        } else if (i > session.fromIndex && movingCenterY > slot.centerY) {
          nextTargetIdx = Math.max(nextTargetIdx, i);
        }
      }
    }

    if (nextTargetIdx !== session.targetIndex) {
      session.targetIndex = nextTargetIdx;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(8);
      }
    }

    setDragVisual({
      id: session.id,
      fromIndex: session.fromIndex,
      targetIndex: nextTargetIdx,
      offsetX,
      offsetY,
      stepHeight: session.stepHeight,
      rects: session.rects,
      baselineItems: session.baselineItems,
    });
  };

  const finishGripDrag = (e: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const session = sessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    sessionRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic events in tests
    }

    if (!cancelled && session.targetIndex !== session.fromIndex) {
      const next = [...session.baselineItems];
      const [moved] = next.splice(session.fromIndex, 1);
      if (moved) {
        next.splice(session.targetIndex, 0, moved);
        onCommit(next);
      }
    }
    setDragVisual(null);
  };

  const handleGripKeyDown = (e: KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveByDelta(id, -1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveByDelta(id, 1);
    }
  };

  const getItemStyle = (item: T, index: number): CSSProperties | undefined => {
    if (!dragVisual) return undefined;
    if (dragVisual.id === item.id) {
      return {
        transform: `translate3d(${dragVisual.offsetX}px, ${dragVisual.offsetY}px, 0) scale(1.018)`,
        zIndex: 30,
        position: 'relative',
      };
    }

    let shiftX = 0;
    let shiftY = 0;
    if (
      dragVisual.fromIndex < dragVisual.targetIndex &&
      index > dragVisual.fromIndex &&
      index <= dragVisual.targetIndex
    ) {
      const fromSlot = dragVisual.rects[index];
      const toSlot = dragVisual.rects[index - 1];
      if (mode === 'grid' && fromSlot && toSlot) {
        shiftX = toSlot.left - fromSlot.left;
        shiftY = toSlot.top - fromSlot.top;
      } else {
        shiftY = -dragVisual.stepHeight;
      }
    } else if (
      dragVisual.fromIndex > dragVisual.targetIndex &&
      index >= dragVisual.targetIndex &&
      index < dragVisual.fromIndex
    ) {
      const fromSlot = dragVisual.rects[index];
      const toSlot = dragVisual.rects[index + 1];
      if (mode === 'grid' && fromSlot && toSlot) {
        shiftX = toSlot.left - fromSlot.left;
        shiftY = toSlot.top - fromSlot.top;
      } else {
        shiftY = dragVisual.stepHeight;
      }
    }

    return {
      transform: `translate3d(${shiftX}px, ${shiftY}px, 0)`,
      transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)',
    };
  };

  return {
    containerRef,
    dragVisual,
    renderedItems: dragVisual ? dragVisual.baselineItems : items,
    moveByDelta,
    getItemStyle,
    handleGripPointerDown,
    handleGripPointerMove,
    finishGripDrag,
    handleGripKeyDown,
  };
}
