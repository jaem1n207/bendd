import { clamp, segment, SQUINT } from '@/components/travel-atlas/lib/flight';

export function loadEyelids(exports: WebAssembly.Exports) {
  const { memory, lidWidth, lidHeight, lidPixels, eyelids } = exports;
  if (
    !(memory instanceof WebAssembly.Memory) ||
    typeof lidWidth !== 'function' ||
    typeof lidHeight !== 'function' ||
    typeof lidPixels !== 'function' ||
    typeof eyelids !== 'function'
  ) {
    throw new Error('Invalid eyelid renderer');
  }

  const width: number = lidWidth();
  const height: number = lidHeight();
  const pixels = new Uint8ClampedArray(
    memory.buffer,
    lidPixels(),
    width * height * 4
  );
  const draw = (eye: number, axis: number, aspect: number) => {
    eyelids(clamp(eye / SQUINT), segment(eye, SQUINT, 1), axis, aspect);
    return pixels;
  };

  // The same mask is reused across frames. The native module never grows
  // its memory, so ImageData keeps a live view without copying pixels.
  let surface: CanvasRenderingContext2D | undefined;
  let mask: ImageData | undefined;
  function paint(
    ctx: CanvasRenderingContext2D,
    eye: number,
    w: number,
    h: number,
    axis: number
  ) {
    if (!surface) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const brush = canvas.getContext('2d');
      if (!brush) {
        return false;
      }
      surface = brush;
    }
    draw(eye, axis / h, w / h);
    mask ??= new ImageData(pixels, width, height);
    surface.putImageData(mask, 0, 0);
    ctx.drawImage(surface.canvas, 0, 0, w, h);
    return true;
  }

  return { width, height, draw, paint };
}

export type Eyelids = ReturnType<typeof loadEyelids>;
