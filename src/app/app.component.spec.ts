import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { AppComponent } from './app.component';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideZonelessChangeDetection()]
    }).compileComponents();
  });
  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.debugElement.componentInstance;
    expect(app).toBeTruthy();
  });

  it('labels the page input when showing one page at a time', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    app.pdfSrc.set('');
    app.showAll.set(false);
    app.page.set(3);
    await fixture.whenStable();

    const inputs = (fixture.nativeElement as HTMLElement).querySelectorAll('input');
    const page = Array.from(inputs).find(input => input.labels?.[0]?.textContent?.trim() === 'Page');
    expect(page?.valueAsNumber).toBe(3);
  });
});
