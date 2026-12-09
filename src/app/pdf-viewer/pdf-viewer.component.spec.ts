import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Component, provideZonelessChangeDetection } from '@angular/core';

import { PdfViewerComponent } from './pdf-viewer.component';
import { ZOOM_DEBOUNCE_TIME } from './services/zoom.service';

import * as PDFJS from 'pdfjs-dist';
import { GlobalWorkerOptions } from 'pdfjs-dist';

@Component({
  template: `
    <pdf-viewer />
  `,
  imports: [PdfViewerComponent]
})
class TestComponent {}

describe(PdfViewerComponent.name, () => {
  let pdfViewerFixture: ComponentFixture<PdfViewerComponent>;
  let pdfViewer: PdfViewerComponent;
  let testFixture: ComponentFixture<TestComponent>;
  let testApp: TestComponent;

  function setPdf(numPages: number) {
    (pdfViewer as any)._pdf = {
      numPages,
      destroy: () => {},
    };
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestComponent],
      providers: [provideZonelessChangeDetection()]
    }).compileComponents();

    testFixture = TestBed.createComponent(TestComponent);
    testApp = testFixture.debugElement.componentInstance;

    pdfViewerFixture = TestBed.createComponent(PdfViewerComponent);
    pdfViewer = pdfViewerFixture.debugElement.componentInstance;
  });

  it('should create test component', () => {
    expect(testApp).toBeTruthy();
    expect(pdfViewer).toBeTruthy();
  });

  describe('zoom and pan listeners', () => {
    it('should attach pan only while enable-pan is on', async () => {
      const panService = (pdfViewer as any).panService;
      spyOn(panService, 'attach').and.callThrough();
      spyOn(panService, 'detach').and.callThrough();

      pdfViewerFixture.componentRef.setInput('enable-pan', true);
      await pdfViewerFixture.whenStable();

      expect(panService.attach).toHaveBeenCalledTimes(1);

      pdfViewerFixture.componentRef.setInput('enable-pan', false);
      await pdfViewerFixture.whenStable();

      expect(panService.detach).toHaveBeenCalled();
      expect(panService.enablePan).toBeFalse();
    });

    it('should re-register wheel listeners when wheel-zoom or wheel-ctrl-zoom change', async () => {
      const zoomService = (pdfViewer as any).zoomService;
      await pdfViewerFixture.whenStable();
      const initSettings = spyOn(zoomService, 'initSettings');
      const container = (pdfViewer as any).pdfViewerContainer().nativeElement;

      pdfViewerFixture.componentRef.setInput('wheel-zoom', false);
      await pdfViewerFixture.whenStable();

      expect(initSettings).toHaveBeenCalledWith(container, false, true);

      pdfViewerFixture.componentRef.setInput('wheel-ctrl-zoom', false);
      await pdfViewerFixture.whenStable();

      expect(initSettings).toHaveBeenCalledWith(container, false, false);
    });
  });

  describe('Angular zone', () => {
    it('should register zoom and pan listeners outside the zone', async () => {
      const ngZone = (pdfViewer as any).ngZone;
      let outside = false;
      spyOn(ngZone, 'runOutsideAngular').and.callFake((fn: () => unknown) => {
        outside = true;
        try {
          return fn();
        } finally {
          outside = false;
        }
      });
      const initSettings = spyOn((pdfViewer as any).zoomService, 'initSettings').and.callFake(() =>
        expect(outside).withContext('zoom listeners').toBeTrue()
      );
      const attach = spyOn((pdfViewer as any).panService, 'attach').and.callFake(() =>
        expect(outside).withContext('pan listeners').toBeTrue()
      );

      pdfViewerFixture.componentRef.setInput('enable-pan', true);
      await pdfViewerFixture.whenStable();

      expect(initSettings).toHaveBeenCalled();
      expect(attach).toHaveBeenCalled();
    });

    it('should rescale inside the zone', async () => {
      const ngZone = (pdfViewer as any).ngZone;
      let inside = false;
      spyOn(ngZone, 'run').and.callFake((fn: () => unknown) => {
        inside = true;
        try {
          return fn();
        } finally {
          inside = false;
        }
      });
      (pdfViewer as any).isInitialized = true;
      (pdfViewer as any)._pdf = { numPages: 1, getPage: () => Promise.resolve({ pageNumber: 1 }) };
      (pdfViewer as any).pdfViewer = { currentPageNumber: 1, setDocument: () => {} };
      const applySize = spyOn(pdfViewer as any, 'applySize').and.callFake(() =>
        expect(inside).withContext('applySize').toBeTrue()
      );

      pdfViewer.updateSize();
      await new Promise((resolve) => setTimeout(resolve, ZOOM_DEBOUNCE_TIME + 20));

      expect(applySize).toHaveBeenCalled();
    });
  });

  describe('updateSize', () => {
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    it('should rescale using the page that is current when the zoom changes', async () => {
      const getPage = jasmine
        .createSpy('getPage')
        .and.callFake((pageNumber: number) => Promise.resolve({ pageNumber }));
      // Skips the real viewer setup, which would replace the stubbed pdfViewer.
      (pdfViewer as any).isInitialized = true;
      (pdfViewer as any)._pdf = { numPages: 10, getPage };
      (pdfViewer as any).pdfViewer = { currentPageNumber: 1, setDocument: () => {} };
      const applySize = spyOn(pdfViewer as any, 'applySize');

      pdfViewer.updateSize();
      await wait(ZOOM_DEBOUNCE_TIME + 20);

      expect(applySize).toHaveBeenCalledWith(jasmine.objectContaining({ pageNumber: 1 }));

      (pdfViewer as any).pdfViewer.currentPageNumber = 7;
      (pdfViewer as any).zoomService.zoom = 2;
      await wait(ZOOM_DEBOUNCE_TIME + 20);

      expect(getPage).toHaveBeenCalledWith(7);
      expect(applySize.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ pageNumber: 7 }));
    });
  });

  describe('getValidPageNumber', () => {
    it('should return page if between first and last pages', () => {
      setPdf(10);

      [1, 3, 7, 10].forEach((page: number) => {
        expect((pdfViewer as any).getValidPageNumber(page)).toBe(
          page,
          `page: ${page}`
        );
      });
    });

    it('should return last page', () => {
      const pages = 100;
      setPdf(pages);
      expect((pdfViewer as any).getValidPageNumber(pages + 1)).toBe(pages);
      expect((pdfViewer as any).getValidPageNumber(pages + 2)).toBe(pages);
    });

    it('should return first page when page is less then 1', () => {
      setPdf(10);
      expect((pdfViewer as any).getValidPageNumber(0)).toBe(1);
      expect((pdfViewer as any).getValidPageNumber(-1)).toBe(1);
    });
  });

  describe('getScale', () => {
    it('should get scale 1 with viewportWidth = 0 or viewerContainerWidth = 0', () => {
      pdfViewerFixture.detectChanges();
      const spy = spyOnProperty(
        (pdfViewer as any).pdfViewerContainer().nativeElement,
        'clientWidth',
        'get'
      ).and.returnValue(0);

      expect((pdfViewer as any).getScale(0)).toBe(1);
      expect(spy).toHaveBeenCalled();
    });
  });

  describe('getDocumentParams', () => {
    const src = 'https://localhost:4200/test.pdf';
    const cMapUrl = 'assets/';

    it('should check default url', () => {
      const PDFJS = require('pdfjs-dist');

      expect(pdfViewer.cMapsUrl()).toBe(
        `https://unpkg.com/pdfjs-dist@${(PDFJS as any).version}/cmaps/`
      );
    });

    it('should return src', () => {
      pdfViewerFixture.componentRef.setInput('c-maps-url', '');
      pdfViewerFixture.componentRef.setInput('src', src);

      expect((pdfViewer as any).getDocumentParams()).toBe(src);
    });

    it('should return object', () => {
      pdfViewerFixture.componentRef.setInput('src', src);
      pdfViewerFixture.componentRef.setInput('c-maps-url', cMapUrl);

      expect((pdfViewer as any).getDocumentParams()).toEqual({
        url: src,
        cMapUrl,
        cMapPacked: true,
        enableXfa: true,
        isEvalSupported: false,
      });
    });

    it('should return object when src is an object', () => {
      pdfViewerFixture.componentRef.setInput('src', { url: src });
      pdfViewerFixture.componentRef.setInput('c-maps-url', cMapUrl);

      expect((pdfViewer as any).getDocumentParams()).toEqual({
        url: src,
        cMapUrl,
        cMapPacked: true,
        enableXfa: true,
        isEvalSupported: false,
      });
    });

    it('should add disable-stream and disable-range when they are on', () => {
      pdfViewerFixture.componentRef.setInput('src', src);
      pdfViewerFixture.componentRef.setInput('c-maps-url', cMapUrl);
      pdfViewerFixture.componentRef.setInput('disable-stream', true);
      pdfViewerFixture.componentRef.setInput('disable-range', true);

      expect((pdfViewer as any).getDocumentParams()).toEqual({
        url: src,
        cMapUrl,
        cMapPacked: true,
        enableXfa: true,
        isEvalSupported: false,
        disableStream: true,
        disableRange: true,
      });
    });

    it('should keep disableStream and disableRange passed in an src object', () => {
      pdfViewerFixture.componentRef.setInput('src', { url: src, disableStream: true, disableRange: false });
      pdfViewerFixture.componentRef.setInput('c-maps-url', cMapUrl);
      pdfViewerFixture.componentRef.setInput('disable-range', true);

      const params = (pdfViewer as any).getDocumentParams();

      expect(params.disableStream).toBeTrue();
      expect(params.disableRange).toBeFalse();
    });

    it('should apply disable-range when c-maps-url is empty', () => {
      pdfViewerFixture.componentRef.setInput('c-maps-url', '');
      pdfViewerFixture.componentRef.setInput('src', src);
      pdfViewerFixture.componentRef.setInput('disable-range', true);

      expect((pdfViewer as any).getDocumentParams()).toEqual({
        url: src,
        disableRange: true,
      });
    });

    it('should keep the src object options when c-maps-url is empty', () => {
      pdfViewerFixture.componentRef.setInput('c-maps-url', '');
      pdfViewerFixture.componentRef.setInput('src', { url: src, disableStream: false });
      pdfViewerFixture.componentRef.setInput('disable-stream', true);

      expect((pdfViewer as any).getDocumentParams()).toEqual({
        url: src,
        disableStream: false,
      });
    });

    it('should return object when src is an object with byte array', () => {
      const srcUrl = new Uint8Array(1);
      pdfViewerFixture.componentRef.setInput('src', { url: srcUrl as any });
      pdfViewerFixture.componentRef.setInput('c-maps-url', cMapUrl);

      expect((pdfViewer as any).getDocumentParams()).toEqual({
        url: srcUrl,
        cMapUrl,
        cMapPacked: true,
        enableXfa: true,
        isEvalSupported: false,
      });
    });
  });

  describe('pdf.worker location', () => {
    const curPdfJsVersion = (PDFJS as any).version;

    beforeEach(() => {
      (window as any).pdfWorkerSrc = undefined;
      (window as any)['pdfWorkerSrc1.2.3'] = undefined;
      (window as any)[`pdfWorkerSrc${curPdfJsVersion}`] = undefined;
    });

    it('should default to the cdn', () => {
      pdfViewerFixture = TestBed.createComponent(PdfViewerComponent);
      pdfViewer = pdfViewerFixture.debugElement.componentInstance;

      expect(GlobalWorkerOptions.workerSrc).toBe(
        `https://cdn.jsdelivr.net/npm/pdfjs-dist@${curPdfJsVersion}/legacy/build/pdf.worker.min.mjs`
      );
    });

    it('should support global override', () => {
      (window as any).pdfWorkerSrc = 'globaloverride';

      pdfViewerFixture = TestBed.createComponent(PdfViewerComponent);
      pdfViewer = pdfViewerFixture.debugElement.componentInstance;

      expect(GlobalWorkerOptions.workerSrc).toBe('globaloverride');
    });

    it('should default to the cdn when version override does not match version', () => {
      (window as any)['pdfWorkerSrc1.2.3'] = 'globaloverride';

      pdfViewerFixture = TestBed.createComponent(PdfViewerComponent);
      pdfViewer = pdfViewerFixture.debugElement.componentInstance;

      expect(GlobalWorkerOptions.workerSrc).toBe(
        `https://cdn.jsdelivr.net/npm/pdfjs-dist@${curPdfJsVersion}/legacy/build/pdf.worker.min.mjs`
      );
    });

    it('should take version override with version match', () => {
      (window as any)[`pdfWorkerSrc${curPdfJsVersion}`] = 'globaloverride';

      pdfViewerFixture = TestBed.createComponent(PdfViewerComponent);
      pdfViewer = pdfViewerFixture.debugElement.componentInstance;

      expect(GlobalWorkerOptions.workerSrc).toBe(`globaloverride`);
    });
  });
});
