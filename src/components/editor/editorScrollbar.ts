import { EditorView, ViewPlugin } from "@codemirror/view";

const MIN_THUMB_HEIGHT = 22;
const TRACK_DRAG_THRESHOLD = 3;
const THUMB_HIT_SLOP = 4;
let nextScrollbarId = 0;

interface ThumbGeometry {
  top: number;
  height: number;
  travel: number;
  maxScroll: number;
}

interface Drag {
  pointerId: number;
  lastY: number;
  nextY: number;
  thumb: ThumbGeometry;
  click?: { y: number; jump: boolean };
}

export function editorScrollbar(label: () => string) {
  return ViewPlugin.fromClass(class {
    private readonly scroller: HTMLElement;
    private readonly track = document.createElement("div");
    private readonly resize: ResizeObserver;
    private frame = 0;
    private drag: Drag | null = null;

    constructor(private readonly view: EditorView) {
      this.scroller = view.scrollDOM;
      this.scroller.id ||= `island-editor-scroll-${++nextScrollbarId}`;
      this.track.className = "cm-note-scrollbar";
      this.track.hidden = true;
      this.track.tabIndex = 0;
      this.track.setAttribute("role", "scrollbar");
      this.track.setAttribute("aria-controls", this.scroller.id);
      this.track.setAttribute("aria-orientation", "vertical");
      this.track.setAttribute("aria-valuemin", "0");
      view.dom.append(this.track);
      this.track.addEventListener("pointerdown", this.startDrag);
      this.track.addEventListener("pointermove", this.moveDrag);
      this.track.addEventListener("pointerup", this.finishDrag);
      this.track.addEventListener("pointercancel", this.cancelDrag);
      this.track.addEventListener("lostpointercapture", this.cancelDrag);
      this.track.addEventListener("keydown", this.keydown);
      this.track.addEventListener("wheel", this.wheel, { passive: false });
      this.scroller.addEventListener("scroll", this.schedule, { passive: true });
      this.resize = new ResizeObserver(this.schedule);
      this.resize.observe(this.scroller);
      this.schedule();
    }

    update() { this.schedule(); }

    private geometry(): ThumbGeometry {
      const { clientHeight, scrollHeight, scrollTop } = this.scroller;
      const maxScroll = Math.max(0, scrollHeight - clientHeight);
      const height = Math.min(clientHeight, Math.max(MIN_THUMB_HEIGHT, Math.round(clientHeight * clientHeight / Math.max(1, scrollHeight))));
      const travel = clientHeight - height;
      const top = maxScroll ? (Math.max(0, Math.min(scrollTop, maxScroll)) / maxScroll) * travel : 0;
      return { top, height, travel, maxScroll };
    }

    private schedule = () => {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.applyDrag();
        const geometry = this.geometry();
        const width = this.scroller.offsetWidth - this.scroller.clientWidth;
        const visible = width > 0 && geometry.maxScroll > 0 && geometry.travel > 0;
        this.track.hidden = !visible;
        if (!visible) return;
        this.track.style.width = `${width}px`;
        this.track.setAttribute("aria-label", label());
        this.track.setAttribute("aria-valuemax", String(Math.round(geometry.maxScroll)));
        this.track.setAttribute("aria-valuenow", String(Math.round(Math.max(0, Math.min(this.scroller.scrollTop, geometry.maxScroll)))));
      });
    };

    private startDrag = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary || this.drag) return;
      event.preventDefault();
      const thumb = this.geometry();
      if (!thumb.travel || !thumb.maxScroll) return;
      const y = event.clientY - this.track.getBoundingClientRect().top;
      const onThumb = y >= thumb.top - THUMB_HIT_SLOP && y <= thumb.top + thumb.height + THUMB_HIT_SLOP;
      this.track.setPointerCapture(event.pointerId);
      this.drag = {
        pointerId: event.pointerId, lastY: event.clientY, nextY: event.clientY, thumb,
        // Chromium paints the thumb, so this hit estimate only decides what
        // a stationary click does. A drag works anywhere in the gutter.
        click: onThumb ? undefined : { y, jump: event.shiftKey },
      };
    };

    private moveDrag = (event: PointerEvent) => {
      if (event.pointerId !== this.drag?.pointerId) return;
      this.drag.nextY = event.clientY;
      if (this.drag.click && Math.abs(event.clientY - this.drag.lastY) >= TRACK_DRAG_THRESHOLD) {
        this.drag.click = undefined;
      }
      this.schedule();
    };

    private applyDrag(): void {
      const drag = this.drag;
      if (!drag || drag.click) return;
      const delta = drag.nextY - drag.lastY;
      if (!delta) return;
      drag.lastY = drag.nextY;
      const { top, travel, maxScroll } = drag.thumb;
      const nextTop = Math.max(0, Math.min(top + delta, travel));
      drag.thumb.top = nextTop;
      // CodeMirror may have corrected scrollTop since the last pointer move
      // to keep the same text visible. Rebase on that offset instead of
      // replaying the entire drag against a changing document height.
      if (nextTop === 0) this.scroller.scrollTop = 0;
      else if (nextTop === travel) this.scroller.scrollTop = this.scroller.scrollHeight;
      else this.scroller.scrollTop += (nextTop - top) * maxScroll / travel;
    }

    private finishDrag = (event: PointerEvent) => {
      const drag = this.drag;
      if (event.pointerId !== drag?.pointerId) return;
      if (drag.click) {
        const { y, jump } = drag.click;
        const { height, maxScroll, travel, top } = drag.thumb;
        if (jump) this.scroller.scrollTop = (y - height / 2) * maxScroll / travel;
        else this.scroller.scrollTop += (y < top ? -1 : 1) * this.scroller.clientHeight;
      } else {
        drag.nextY = event.clientY;
        this.applyDrag();
      }
      this.cancelDrag(event);
    };

    private cancelDrag = (event: PointerEvent) => {
      if (event.pointerId !== this.drag?.pointerId) return;
      this.drag = null;
      this.schedule();
    };

    private keydown = (event: KeyboardEvent) => {
      const { clientHeight, scrollTop, scrollHeight } = this.scroller;
      let next: number;
      switch (event.key) {
        case "ArrowUp": next = scrollTop - this.view.defaultLineHeight; break;
        case "ArrowDown": next = scrollTop + this.view.defaultLineHeight; break;
        case "PageUp": next = scrollTop - clientHeight; break;
        case "PageDown": next = scrollTop + clientHeight; break;
        case "Home": next = 0; break;
        case "End": next = scrollHeight; break;
        default: return;
      }
      event.preventDefault();
      this.scroller.scrollTop = next;
    };

    private wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? this.view.defaultLineHeight : event.deltaMode === 2 ? this.scroller.clientHeight : 1;
      this.scroller.scrollTop += event.deltaY * unit;
    };

    destroy() {
      cancelAnimationFrame(this.frame);
      this.resize.disconnect();
      this.scroller.removeEventListener("scroll", this.schedule);
      this.track.remove();
    }
  });
}
