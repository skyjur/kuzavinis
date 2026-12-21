import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

const WIDTH_STORE = 'zodynas-v1.sidebar-width';
const MOBILE_QUERY = '(max-width:820px)';

function sidebarBounds(viewportWidth: number) {
  return { min: 250, max: Math.max(250, Math.min(640, viewportWidth - 368)) };
}

export function fitSidebarWidth(preferredWidth: number | null, viewportWidth: number) {
  const { min, max } = sidebarBounds(viewportWidth);
  const defaultWidth = Math.max(300, Math.min(420, Math.round(viewportWidth * 0.29)));
  return Math.max(min, Math.min(max, Math.round(preferredWidth ?? defaultWidth)));
}

/** Own layout-only preferences and browser listeners for the lifetime of the app shell. */
interface LayoutState {
  small: boolean;
  resizing: boolean;
  width: number | null;
  bounds: ReturnType<typeof sidebarBounds>;
  viewport: { height: number; top: number } | null;
}

export function useResponsiveLayout(boot: boolean, initialSmall: boolean) {
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<LayoutState>({
    small: initialSmall,
    resizing: false,
    width: null,
    bounds: { min: 250, max: 640 },
    viewport: null,
  });

  useLayoutEffect(() => {
    if (boot) return;
    const currentSidebar = sidebarRef.current;
    if (!currentSidebar) return;
    const sidebar = currentSidebar;
    const mobile = () => matchMedia(MOBILE_QUERY).matches;
    const patch = (values: Partial<LayoutState>) =>
      setLayout((previous) => ({ ...previous, ...values }));
    let preferredWidth: number | null = null;
    let appliedWidth = 360;
    let drag: { id: number; x: number; width: number } | null = null;
    try {
      const raw = localStorage.getItem(WIDTH_STORE);
      if (raw !== null && Number.isFinite(Number(raw)) && Number(raw) > 0) {
        preferredWidth = Number(raw);
      }
    } catch {
      // A blocked storage API must not prevent resizing.
    }

    function applySidebarWidth() {
      appliedWidth = fitSidebarWidth(preferredWidth, innerWidth);
      patch({ width: appliedWidth, bounds: sidebarBounds(innerWidth) });
    }
    function saveSidebarWidth() {
      try {
        if (preferredWidth === null) {
          localStorage.removeItem(WIDTH_STORE);
        } else {
          localStorage.setItem(WIDTH_STORE, String(preferredWidth));
        }
      } catch {
        // Keep the user's session preference when storage is unavailable.
      }
    }
    function setSidebarWidth(value: number, save = false) {
      preferredWidth = fitSidebarWidth(value, innerWidth);
      applySidebarWidth();
      if (save) saveSidebarWidth();
    }
    function finishDrag(event?: PointerEvent) {
      if (!drag || (event && event.pointerId !== drag.id)) return;
      const id = drag.id;
      drag = null;
      patch({ resizing: false });
      saveSidebarWidth();
      if (sidebar.hasPointerCapture?.(id)) sidebar.releasePointerCapture(id);
    }
    function onPointerDown(event: PointerEvent) {
      if (mobile() || event.button !== 0) return;
      event.preventDefault();
      drag = { id: event.pointerId, x: event.clientX, width: appliedWidth };
      patch({ resizing: true });
      sidebar.setPointerCapture?.(event.pointerId);
    }
    function onPointerMove(event: PointerEvent) {
      if (drag && event.pointerId === drag.id) {
        setSidebarWidth(drag.width + event.clientX - drag.x);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (mobile()) return;
      const shift = event.shiftKey ? 48 : 24;
      const bounds = sidebarBounds(innerWidth);
      const targets: Partial<Record<string, number>> = {
        ArrowLeft: appliedWidth - shift,
        ArrowRight: appliedWidth + shift,
        Home: bounds.min,
        End: bounds.max,
      };
      const target = targets[event.key];
      if (target === undefined) return;
      event.preventDefault();
      setSidebarWidth(target, true);
    }
    function onDoubleClick() {
      preferredWidth = null;
      applySidebarWidth();
      saveSidebarWidth();
    }
    function syncLayout() {
      const small = mobile();
      patch({ small });
      if (small) finishDrag();
      else applySidebarWidth();
    }
    const visualViewport = window.visualViewport;
    function syncVisualViewport() {
      // Mobile keyboards may resize only the visual viewport. Keep the dock visible,
      // but don't interfere with pinch zoom.
      const viewport =
        mobile() && visualViewport && Math.abs(visualViewport.scale - 1) < 0.01
          ? { height: Math.round(visualViewport.height), top: Math.round(visualViewport.offsetTop) }
          : null;
      patch({ viewport });
    }

    const cleanups: (() => void)[] = [];
    function listen<K extends keyof HTMLElementEventMap>(
      event: K,
      handler: (event: HTMLElementEventMap[K]) => void,
    ) {
      sidebar.addEventListener(event, handler);
      cleanups.push(() => sidebar.removeEventListener(event, handler));
    }
    listen('pointerdown', onPointerDown);
    listen('pointermove', onPointerMove);
    listen('pointerup', finishDrag);
    listen('pointercancel', finishDrag);
    listen('lostpointercapture', finishDrag);
    listen('keydown', onKeyDown);
    listen('dblclick', onDoubleClick);
    window.addEventListener('resize', syncLayout);
    syncLayout();
    if (visualViewport) {
      visualViewport.addEventListener('resize', syncVisualViewport);
      visualViewport.addEventListener('scroll', syncVisualViewport);
      window.addEventListener('resize', syncVisualViewport);
      syncVisualViewport();
    }
    return () => {
      for (const cleanup of cleanups) cleanup();
      window.removeEventListener('resize', syncLayout);
      if (visualViewport) {
        visualViewport.removeEventListener('resize', syncVisualViewport);
        visualViewport.removeEventListener('scroll', syncVisualViewport);
        window.removeEventListener('resize', syncVisualViewport);
      }
      finishDrag();
    };
  }, [boot]);

  const style: CSSProperties &
    Partial<Record<'--sidebar-width' | '--viewport-height' | '--viewport-top', string>> = {};
  if (layout.width !== null) style['--sidebar-width'] = layout.width + 'px';
  if (layout.viewport) {
    style['--viewport-height'] = layout.viewport.height + 'px';
    style['--viewport-top'] = layout.viewport.top + 'px';
  }
  return { ...layout, sidebarRef, style };
}
