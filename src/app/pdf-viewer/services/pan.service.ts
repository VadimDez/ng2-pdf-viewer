import { Injectable, OnDestroy } from '@angular/core';

// Elements that keep their own mouse behaviour while pan is on: form fields,
// links and editable content, including pdf.js annotation layer links and widgets.
const INTERACTIVE_SELECTOR = [
  'a',
  'button',
  'input',
  'select',
  'textarea',
  '[contenteditable]:not([contenteditable="false"])',
  '.annotationLayer .linkAnnotation',
  '.annotationLayer .buttonWidgetAnnotation',
  '.annotationLayer .choiceWidgetAnnotation',
  '.annotationLayer .textWidgetAnnotation'
].join(', ');

@Injectable()
export class PanService implements OnDestroy {
  enablePan = false;

  private isPanning = false;
  private mouseStartX = 0;
  private mouseStartY = 0;
  private scrollLeft = 0;
  private scrollTop = 0;
  private container: HTMLElement | null = null;

  private onMouseDown = (event: MouseEvent): void =>
    this.startPan(event, this.container!);
  private onMouseMove = (event: MouseEvent): void =>
    this.pan(event, this.container!);
  private onMouseUp = (): void => this.endPan(this.container!);

  /**
   * Enables pan mode on the container. Listeners are added directly to the
   * element, so callers decide which zone they run in.
   */
  attach(container: HTMLElement): void {
    this.detach();

    this.container = container;
    this.enablePan = true;
    container.style.cursor = 'grab';

    container.addEventListener('mousedown', this.onMouseDown);
    container.addEventListener('mousemove', this.onMouseMove);
    container.addEventListener('mouseup', this.onMouseUp);
    container.addEventListener('mouseleave', this.onMouseUp);
  }

  detach(): void {
    this.enablePan = false;
    this.isPanning = false;

    if (!this.container) {
      return;
    }

    this.container.removeEventListener('mousedown', this.onMouseDown);
    this.container.removeEventListener('mousemove', this.onMouseMove);
    this.container.removeEventListener('mouseup', this.onMouseUp);
    this.container.removeEventListener('mouseleave', this.onMouseUp);
    this.container.style.cursor = '';
    this.container = null;
  }

  startPan(event: MouseEvent, container: HTMLElement): void {
    if (!this.enablePan || event.button !== 0 || this.isInteractiveTarget(event, container)) {
      return;
    }

    this.isPanning = true;

    this.mouseStartX = event.clientX;
    this.mouseStartY = event.clientY;
    this.scrollLeft = container.scrollLeft;
    this.scrollTop = container.scrollTop;

    container.style.cursor = 'grabbing';

    event.preventDefault();
  }

  endPan(container: HTMLElement): void {
    // Cleared even when pan is off, so a drag interrupted by disabling pan does not resume on hover.
    this.isPanning = false;

    if (!this.enablePan) {
      return;
    }

    container.style.cursor = 'grab';
  }

  pan(event: MouseEvent, container: HTMLElement): void {
    if (!this.enablePan) {
      return;
    }

    if (!this.isPanning) {
      return;
    }

    const dx = event.clientX - this.mouseStartX;
    const dy = event.clientY - this.mouseStartY;
    container.scrollLeft = this.scrollLeft - dx;
    container.scrollTop = this.scrollTop - dy;
  }

  // Only matches inside the container, so a host that wraps the viewer in a
  // link or contenteditable element can still pan.
  private isInteractiveTarget(event: MouseEvent, container: HTMLElement): boolean {
    const target = event.target;
    if (!(target instanceof Element)) {
      return false;
    }

    const interactive = target.closest(INTERACTIVE_SELECTOR);
    return interactive !== null && interactive !== container && container.contains(interactive);
  }

  ngOnDestroy(): void {
    this.detach();
  }
}
