import { Component, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoUpscaleDirective } from './no-upscale.directive';

@Component({
  standalone: true,
  imports: [NoUpscaleDirective],
  template: `<img appNoUpscale [style.width.px]="width" style="height:auto; display:block" [src]="src">`
})
class HostComponent {
  width = 400;
  src = '';
}

/** A solid PNG of the given size, as a data URL. */
function pngOfSize(w: number, h: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.toDataURL('image/png');
}

async function render(width: number, natural: number): Promise<HTMLImageElement> {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.componentInstance.width = width;
  fixture.componentInstance.src = pngOfSize(natural, natural);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const img: HTMLImageElement = fixture.nativeElement.querySelector('img');
  await new Promise(resolve => img.complete ? resolve(null) : img.addEventListener('load', resolve, { once: true }));
  fixture.detectChanges();
  return img;
}

describe('NoUpscaleDirective', () => {
  it('marks an image that its box would enlarge past 1.25x', async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const img = await render(400, 100);
    expect(img.classList).toContain('img-small');
  });

  it('leaves an image alone when the file is big enough', async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const img = await render(400, 800);
    expect(img.classList).not.toContain('img-small');
  });

  it('hides an image whose file is missing', async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.src = 'data:image/png;base64,broken';
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const img: HTMLImageElement = fixture.nativeElement.querySelector('img');
    await new Promise(resolve => img.addEventListener('error', resolve, { once: true }));
    expect(img.classList).toContain('img-broken');
  });

  it('does nothing and does not crash during server rendering', () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [{ provide: PLATFORM_ID, useValue: 'server' }]
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(() => fixture.destroy()).not.toThrow();
  });
});
