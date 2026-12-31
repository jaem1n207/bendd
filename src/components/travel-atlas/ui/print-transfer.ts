import styles from '@/components/travel-atlas/ui/photo-album.module.css';

export type AlbumSide = 'map' | 'album';
const PATH_EASING = 'cubic-bezier(.39,0,.22,1)';
const RETURN_SPEED = 1.22;

// Express the map crop and its paper in the coordinate system of the uncut album photo.
function printCrop(
  width: number,
  height: number,
  windowWidth: number,
  windowHeight: number,
  zoom: number
) {
  const scale = Math.max(windowWidth / width, windowHeight / height) * zoom;
  const dx = (windowWidth - width * scale) / 2;
  const dy = (windowHeight - height * scale) / 2;
  return { scale, dx, dy, inset: `inset(${-dy / scale}px ${-dx / scale}px)` };
}

function viewportMatrix(card: HTMLElement, css: CSSStyleDeclaration) {
  const parent = card.offsetParent?.getBoundingClientRect();
  const [ox, oy] = css.transformOrigin.split(' ').map(parseFloat);
  return new DOMMatrix()
    .translate(
      (parent?.left ?? 0) + parseFloat(css.left) + ox,
      (parent?.top ?? 0) + parseFloat(css.top) + oy
    )
    .multiply(
      new DOMMatrix(css.transform === 'none' ? undefined : css.transform)
    )
    .translate(-ox, -oy);
}

export function transferPrint(
  dialog: HTMLDialogElement,
  { card, matchesPhoto }: { card: HTMLButtonElement; matchesPhoto: boolean },
  hero: HTMLImageElement,
  destination: AlbumSide,
  onFinish: (side: AlbumSide) => void
) {
  const thumb = card.querySelector('img');
  const aperture = thumb?.parentElement;
  const desk = dialog.querySelector<HTMLElement>('[data-album-desk]');
  if (!thumb || !aperture || !desk || !card.isConnected) {
    return;
  }
  const target = hero.getBoundingClientRect();
  const css = getComputedStyle(card);
  const border = parseFloat(getComputedStyle(hero).borderTopWidth);
  const imageCss = getComputedStyle(hero);
  const w = parseFloat(imageCss.width),
    h = parseFloat(imageCss.height);
  const rw = w + 2 * border,
    rh = h + 2 * border;
  const cardWidth = parseFloat(css.width),
    cardHeight = parseFloat(css.height);
  const windowCss = getComputedStyle(aperture);
  const cw = parseFloat(windowCss.width),
    ch = parseFloat(windowCss.height);
  if (Math.min(w, h, cw, ch, cardWidth, cardHeight) <= 0) {
    return;
  }
  const zoom = getComputedStyle(thumb).transform;
  const crop = printCrop(
    w,
    h,
    cw,
    ch,
    zoom === 'none' ? 1 : new DOMMatrix(zoom).a
  );
  const x =
    parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft) + crop.dx;
  const y =
    parseFloat(css.borderTopWidth) + parseFloat(css.paddingTop) + crop.dy;
  const sourceMatrix = viewportMatrix(card, css)
    .translate(x, y)
    .scale(crop.scale);
  let endMatrix = new DOMMatrix().translate(
    target.left + border,
    target.top + border
  );
  const sheet = hero.parentElement;
  const caption = sheet?.querySelector<HTMLElement>('[data-caption]');
  if (sheet && getComputedStyle(sheet).transform !== 'none') {
    const frame = getComputedStyle(sheet);
    const px =
      (parseFloat(frame.width) -
        rw +
        parseFloat(frame.paddingLeft) -
        parseFloat(frame.paddingRight)) /
      2;
    const py =
      (parseFloat(frame.height) -
        rh -
        (caption?.offsetHeight ?? 0) +
        parseFloat(frame.paddingTop) -
        parseFloat(frame.paddingBottom)) /
      2;
    endMatrix = viewportMatrix(sheet, frame).translate(
      px + border,
      py + border
    );
  }
  const source = card.getBoundingClientRect();
  const travel = Math.hypot(
    target.x + target.width / 2 - source.x - source.width / 2,
    target.y + target.height / 2 - source.y - source.height / 2
  );
  const duration = Math.min(410, Math.round(280 + travel * 0.16));
  const plane = document.createElement('div');
  plane.className = styles.transfer;
  plane.setAttribute('aria-hidden', 'true');
  plane.inert = true;
  plane.style.width = `${w}px`;
  plane.style.height = `${h}px`;

  const paper = document.createElement('div');
  paper.className = styles.paper;
  paper.dataset.movingPaper = '';
  paper.style.width = `${cardWidth}px`;
  paper.style.height = `${cardHeight}px`;

  const photo = document.createElement('div');
  photo.className = styles.travelPhoto;
  const preview = document.createElement('img');
  preview.alt = '';
  if (matchesPhoto) {
    preview.src = thumb.currentSrc || thumb.src;
  } else {
    photo.style.backgroundImage = hero.style.backgroundImage;
    photo.style.backgroundSize = 'cover';
  }
  photo.append(preview);
  let waitingForPrint = false;
  function sharpen() {
    if (hero.naturalWidth && hero.currentSrc) {
      preview.src = hero.currentSrc;
    }
    if (waitingForPrint) {
      finishAt('album');
    }
  }
  if (hero.complete) {
    sharpen();
  } else {
    hero.addEventListener('load', sharpen, { once: true });
    hero.addEventListener('error', sharpen, { once: true });
  }
  plane.append(paper, photo);
  dialog.append(plane);
  if (matchesPhoto) {
    card.dataset.inTransit = '';
  }
  hero.dataset.inTransit = '';
  const effects: Animation[] = [];
  function animate(node: Element, keyframes: Keyframe[]) {
    const effect = node.animate(keyframes, {
      duration,
      easing: PATH_EASING,
      fill: 'both',
    });
    effects.push(effect);
    return effect;
  }
  // Film-only shots settle onto the original stack. Reveal its cover as they land.
  const clock = animate(plane, [
    {
      transform: sourceMatrix.toString(),
      opacity: matchesPhoto ? Number(css.opacity) : 0,
    },
    ...(matchesPhoto ? [] : [{ opacity: 1, offset: 0.24 }]),
    { transform: endMatrix.toString(), opacity: 1 },
  ]);
  animate(paper, [
    {
      transform: `translate(${-x / crop.scale}px, ${-y / crop.scale}px) scale(${1 / crop.scale})`,
    },
    {
      transform: `translate(${-border}px, ${-border}px) scale(${rw / cardWidth}, ${rh / cardHeight})`,
    },
  ]);
  animate(photo, [{ clipPath: crop.inset }, { clipPath: 'inset(0px 0px)' }]);
  sheet?.nextElementSibling
    ?.querySelectorAll('[data-stack] > *')
    .forEach((print, i) => {
      animate(print, [
        { opacity: 0, transform: 'scale(0.94)' },
        { opacity: 0, transform: 'scale(0.94)', offset: 0.63 + i * 0.07 },
        { opacity: 1, transform: getComputedStyle(print).transform },
      ]);
    });
  if (caption) {
    animate(caption, [
      { opacity: 0, transform: 'translateY(-8px)' },
      { opacity: 0, transform: 'translateY(-8px)', offset: 0.7 },
      { opacity: 1, transform: 'none' },
    ]);
  }
  animate(desk, [
    { opacity: 0 },
    { opacity: 0, offset: 0.24 },
    { opacity: 1, offset: 0.88 },
    { opacity: 1 },
  ]);
  const shade = dialog.querySelector<HTMLElement>('[data-album-shade]');
  if (shade) {
    animate(shade, [
      { opacity: 0 },
      { opacity: 0.87, offset: 0.48 },
      { opacity: 1 },
    ]);
  }
  // During a horizontal pan the map print keeps opening inside the moving sheet's coordinates.
  let carrier: HTMLDivElement | undefined;
  let followFrame = 0;
  function follow() {
    if (carrier || !sheet) {
      return;
    }
    const layer = document.createElement('div');
    layer.className = styles.carrier;
    const viewport = sheet.offsetParent?.getBoundingClientRect();
    const [ox, oy] = getComputedStyle(sheet)
      .transformOrigin.split(' ')
      .map(parseFloat);
    layer.style.transformOrigin = `${(viewport?.left ?? 0) + ox}px ${(viewport?.top ?? 0) + oy}px`;
    dialog.append(layer);
    layer.append(plane);
    carrier = layer;
    const track = () => {
      const pose = getComputedStyle(sheet);
      layer.style.transform = pose.transform;
      layer.style.opacity = pose.visibility === 'hidden' ? '0' : pose.opacity;
      followFrame = requestAnimationFrame(track);
    };
    track();
  }
  function close() {
    cancelAnimationFrame(followFrame);
    if (carrier) {
      carrier.animate(
        [
          {
            transform: carrier.style.transform,
            opacity: carrier.style.opacity,
          },
          { transform: 'none', opacity: 1 },
        ],
        {
          duration: Number(clock.currentTime) / RETURN_SPEED,
          easing: PATH_EASING,
          fill: 'both',
        }
      );
    }
    if (Number(clock.currentTime) <= 1) {
      finishAt('map');
      return;
    }
    waitingForPrint = false;
    for (const effect of effects) {
      effect.updatePlaybackRate(-RETURN_SPEED);
      effect.play();
    }
  }
  function cancel() {
    clock.onfinish = null;
    effects.forEach(effect => effect.cancel());
    hero.removeEventListener('load', sharpen);
    hero.removeEventListener('error', sharpen);
    delete card.dataset.inTransit;
    delete hero.dataset.inTransit;
    cancelAnimationFrame(followFrame);
    plane.remove();
    carrier?.remove();
  }
  function finishAt(side: AlbumSide) {
    cancel();
    onFinish(side);
  }
  clock.onfinish = () => {
    if (
      clock.playbackRate > 0 &&
      !hero.complete &&
      !hero.style.backgroundImage
    ) {
      waitingForPrint = true;
      return;
    }
    finishAt(clock.playbackRate < 0 ? 'map' : 'album');
  };
  if (destination === 'map') {
    effects.forEach(effect => {
      effect.currentTime = duration;
    });
    close();
  }
  return { close, cancel, follow };
}
