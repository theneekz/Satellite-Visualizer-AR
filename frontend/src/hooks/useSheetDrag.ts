import {
  useEffect,
  useRef,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { PHONE_QUERY } from "../constants";

// How far, in pixels, a finger or pointer must move before a press counts
// as a drag instead of a tap.
const TAP_SLOP = 6;

// The gap, in pixels, a sheet that grows keeps above it.
const TOP_GAP = 64;

/**
 * Lets the user drag a phone bottom sheet. The sheet follows the finger,
 * then onDragEnd receives how far it moved (negative is up) so the sheet
 * can pick its next state.
 *
 * A touch drags from anywhere on the sheet. Over a scroll area, a swipe
 * down scrolls the area until it reaches the top, and only a later swipe
 * down drags the sheet. The browser never hands a gesture from scrolling
 * to the sheet partway through, so this takes two separate swipes.
 *
 * A mouse drags only from the returned pointer handlers, spread on the
 * handle or title area, and only from parts matching mouseDragFrom when
 * it's set. Mouse dragging exists for testing in a desktop browser.
 *
 * A press that doesn't move past a few pixels stays an ordinary tap, so
 * buttons and links on the sheet keep working. Wider screens don't show
 * sheets, so there nothing here does anything.
 *
 * The hook also keeps touches on the sheet from moving the page, which can
 * trigger Safari's pull to refresh. Give each scroll area
 * `overscroll-behavior: contain` so a scroll that hits its end stops there.
 */
export function useSheetDrag({
  sheetRef,
  canGrow,
  scrollAreas,
  mouseDragFrom,
  onDragEnd,
}: {
  sheetRef: RefObject<HTMLElement | null>;
  // Whether dragging up may stretch the sheet. A sheet that's already as
  // tall as it gets can't.
  canGrow: boolean;
  // A CSS selector for the parts of the sheet that scroll.
  scrollAreas: string;
  // A CSS selector for the parts that start a mouse drag, when only some of
  // the element with the pointer handlers should.
  mouseDragFrom?: string;
  onDragEnd: (deltaY: number) => void;
}) {
  // The touch listeners are added once, so they read the latest props here.
  const latest = useRef({ canGrow, onDragEnd });
  useEffect(() => {
    latest.current = { canGrow, onDragEnd };
  });

  // Set when a drag just ended, so the click the browser may fire afterward
  // is ignored.
  const justDragged = useRef(false);

  // Set while a mouse button is down in the drag area.
  const mouseDrag = useRef<{
    pointerId: number;
    startY: number;
    startHeight: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const sheetElement: HTMLElement = sheet;

    // Set while one finger is down on the sheet. mode starts as "pending"
    // and changes once the finger moves past TAP_SLOP:
    // - "drag": the sheet follows the finger.
    // - "scroll": the browser scrolls a scroll area.
    // - "blocked": nothing moves, so the page can't either.
    let touch: {
      id: number;
      startX: number;
      startY: number;
      startHeight: number;
      // The scroll area under the finger, if it has content to scroll.
      scrollArea: Element | null;
      // Whether scrollArea was at its top when the finger went down.
      atTop: boolean;
      mode: "pending" | "drag" | "scroll" | "blocked";
    } | null = null;

    function findScrollArea(target: EventTarget | null) {
      if (!(target instanceof Element)) return null;
      const area = target.closest(scrollAreas);
      if (!area || !sheetElement.contains(area)) return null;
      // The satellite card's peek clips its body instead of scrolling it.
      const overflowY = getComputedStyle(area).overflowY;
      if (overflowY !== "auto" && overflowY !== "scroll") return null;
      if (area.scrollHeight <= area.clientHeight) return null;
      return area;
    }

    function endDrag(deltaY: number | null) {
      sheetElement.classList.remove("is-dragging");
      sheetElement.style.transform = "";
      sheetElement.style.height = "";
      justDragged.current = true;
      if (deltaY !== null) latest.current.onDragEnd(deltaY);
    }

    function handleTouchStart(e: TouchEvent) {
      if (touch?.mode === "drag") endDrag(null);
      touch = null;
      justDragged.current = false;
      // A second finger is a pinch, which the sheet doesn't handle.
      if (e.touches.length !== 1) return;
      if (!window.matchMedia(PHONE_QUERY).matches) return;
      const point = e.touches[0];
      const scrollArea = findScrollArea(e.target);
      touch = {
        id: point.identifier,
        startX: point.clientX,
        startY: point.clientY,
        startHeight: sheetElement.getBoundingClientRect().height,
        scrollArea,
        // iOS reports a negative scrollTop while bouncing past the top.
        atTop: !scrollArea || scrollArea.scrollTop <= 0,
        mode: "pending",
      };
    }

    // Picks what a gesture does once the finger has moved far enough.
    function chooseMode(dx: number, dy: number) {
      if (!touch) return;
      const vertical = Math.abs(dy) > Math.abs(dx);
      if (vertical && dy > 0 && touch.atTop) {
        touch.mode = "drag";
      } else if (
        vertical &&
        dy < 0 &&
        !touch.scrollArea &&
        latest.current.canGrow
      ) {
        touch.mode = "drag";
      } else {
        touch.mode = touch.scrollArea ? "scroll" : "blocked";
      }
      if (touch.mode === "drag") {
        // The sheet follows the finger without easing while it's held.
        sheetElement.classList.add("is-dragging");
      }
    }

    function handleTouchMove(e: TouchEvent) {
      // The gesture belongs to the sheet, so nothing behind it reacts.
      e.stopPropagation();
      const point = touch
        ? Array.from(e.touches).find((t) => t.identifier === touch?.id)
        : undefined;
      if (!touch || !point || e.touches.length !== 1) {
        // A pinch, or a finger the sheet isn't tracking. Only scroll areas
        // may move, so the page stays put.
        if (!findScrollArea(e.target)) e.preventDefault();
        return;
      }
      const dx = point.clientX - touch.startX;
      const dy = point.clientY - touch.startY;
      if (touch.mode === "pending") {
        const moved = Math.max(Math.abs(dx), Math.abs(dy));
        if (touch.scrollArea && (!touch.atTop || dy < 0)) {
          // A scroll area that can scroll this way gets the gesture at
          // once. Cancelling its first moves could stop it scrolling.
          touch.mode = "scroll";
        } else if (moved >= TAP_SLOP) {
          chooseMode(dx, dy);
        }
      }
      switch (touch.mode) {
        case "pending":
          // Only a scroll area at its top or no scroll area gets here, so
          // nothing would scroll. Holding still also stops iOS's bounce.
          e.preventDefault();
          return;
        case "scroll":
          return;
        case "blocked":
          e.preventDefault();
          return;
        case "drag":
          e.preventDefault();
          moveSheet(sheetElement, dy, touch.startHeight, latest.current);
      }
    }

    function handleTouchEnd(e: TouchEvent) {
      if (!touch) return;
      const point = Array.from(e.changedTouches).find(
        (t) => t.identifier === touch?.id
      );
      if (!point) return;
      const ended = touch;
      touch = null;
      if (ended.mode !== "drag") return;
      const cancelled = e.type === "touchcancel";
      endDrag(cancelled ? null : point.clientY - ended.startY);
    }

    function handleClick(e: globalThis.MouseEvent) {
      if (!justDragged.current) return;
      justDragged.current = false;
      e.stopPropagation();
      e.preventDefault();
    }

    // React's touch listeners are passive, and a passive listener can't stop
    // the browser from scrolling.
    const options = { passive: false };
    sheet.addEventListener("touchstart", handleTouchStart, options);
    sheet.addEventListener("touchmove", handleTouchMove, options);
    sheet.addEventListener("touchend", handleTouchEnd);
    sheet.addEventListener("touchcancel", handleTouchEnd);
    sheet.addEventListener("click", handleClick, { capture: true });
    return () => {
      sheet.removeEventListener("touchstart", handleTouchStart);
      sheet.removeEventListener("touchmove", handleTouchMove);
      sheet.removeEventListener("touchend", handleTouchEnd);
      sheet.removeEventListener("touchcancel", handleTouchEnd);
      sheet.removeEventListener("click", handleClick, { capture: true });
    };
  }, [sheetRef, scrollAreas]);

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    const sheet = sheetRef.current;
    if (!sheet || !window.matchMedia(PHONE_QUERY).matches) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (
      mouseDragFrom &&
      !(e.target instanceof Element && e.target.closest(mouseDragFrom))
    ) {
      return;
    }
    // The press belongs to the sheet, so nothing behind it should react.
    e.stopPropagation();
    // Touches drag through the touch listeners instead.
    if (e.pointerType === "touch") return;
    justDragged.current = false;
    mouseDrag.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: sheet.getBoundingClientRect().height,
      moved: false,
    };
  }

  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const sheet = sheetRef.current;
    const state = mouseDrag.current;
    if (!sheet || !state || e.pointerId !== state.pointerId) return;
    const deltaY = e.clientY - state.startY;
    if (!state.moved) {
      if (Math.abs(deltaY) < TAP_SLOP) return;
      state.moved = true;
      // Captured only once it's a drag: capturing on press would send the
      // click to the drag area instead of a button inside it.
      e.currentTarget.setPointerCapture(e.pointerId);
      sheet.classList.add("is-dragging");
    }
    moveSheet(sheet, deltaY, state.startHeight, { canGrow });
  }

  function finish(e: PointerEvent<HTMLElement>, cancelled: boolean) {
    const sheet = sheetRef.current;
    const state = mouseDrag.current;
    if (!sheet || !state || e.pointerId !== state.pointerId) return;
    mouseDrag.current = null;
    if (!state.moved) return;
    justDragged.current = true;
    sheet.classList.remove("is-dragging");
    sheet.style.transform = "";
    sheet.style.height = "";
    if (!cancelled) onDragEnd(e.clientY - state.startY);
  }

  function onClickCapture(e: MouseEvent<HTMLElement>) {
    if (!justDragged.current) return;
    justDragged.current = false;
    e.stopPropagation();
    e.preventDefault();
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: PointerEvent<HTMLElement>) => finish(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => finish(e, true),
    onClickCapture,
  };
}

// Moves the sheet to match a drag that has gone deltaY pixels.
function moveSheet(
  sheet: HTMLElement,
  deltaY: number,
  startHeight: number,
  { canGrow }: { canGrow: boolean }
) {
  if (deltaY > 0) {
    // Dragging down slides the whole sheet down rather than squashing its
    // content.
    sheet.style.height = "";
    sheet.style.transform = `translateY(${deltaY}px)`;
  } else if (canGrow) {
    // Dragging up stretches the sheet, up to the tallest it can be.
    const maxHeight = document.body.clientHeight - TOP_GAP;
    sheet.style.transform = "";
    sheet.style.height = `${Math.min(startHeight - deltaY, maxHeight)}px`;
  } else {
    sheet.style.transform = "";
  }
}
