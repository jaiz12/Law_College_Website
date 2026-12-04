import { isPlatformBrowser } from '@angular/common';
import { Directive, ElementRef, HostListener, OnDestroy, OnInit, PLATFORM_ID, inject } from '@angular/core';

/** Enlarging a picture past this makes it visibly soft. */
const MAX_UPSCALE = 1.25;

/**
 * Keeps a CMS-uploaded image from being blown up past its real size (which
 * makes it look blurry / low quality). Once the image has loaded, if its box
 * would show it more than 1.25x larger than the file, it gets `img-small`
 * (styles.scss): shown at its own size and shape, centred in its box, never
 * stretched or cropped. Re-checked when the window is resized.
 *
 * A file missing on the server (404) gets `img-broken` instead: hidden,
 * together with its empty frame, rather than a broken-image icon.
 */
@Directive({
  selector: 'img[appNoUpscale]',
  standalone: true
})
export class NoUpscaleDirective implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly img = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;
  private frame = 0;

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId) && this.img.complete) {
      // Server-rendered images may have loaded (or failed) before this ran.
      if (this.img.getAttribute('src') && !this.img.naturalWidth) {
        this.onError();
      } else {
        this.check();
      }
    }
  }

  ngOnDestroy(): void {
    // Server rendering has no animation frames (calling it there crashes SSR).
    if (isPlatformBrowser(this.platformId) && this.frame) {
      cancelAnimationFrame(this.frame);
    }
  }

  @HostListener('load')
  onLoad(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.check();
    }
  }

  @HostListener('error')
  onError(): void {
    this.img.classList.remove('img-small');
    this.img.classList.add('img-broken');
  }

  @HostListener('window:resize')
  onResize(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.check());
  }

  private check(): void {
    const img = this.img;
    if (!img.naturalWidth || !img.naturalHeight) return;
    img.classList.remove('img-broken');

    // Measure the box the image would fill at its normal (full) size.
    img.classList.remove('img-small');
    const box = img.getBoundingClientRect();
    if (!box.width || !box.height) return;

    const fit = getComputedStyle(img).objectFit;
    const scale = fit === 'contain'
      ? Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight)
      : Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);

    if (scale > MAX_UPSCALE) {
      img.style.setProperty('--natural-w', `${img.naturalWidth}px`);
      img.style.setProperty('--natural-h', `${img.naturalHeight}px`);
      img.classList.add('img-small');
    }
  }
}
