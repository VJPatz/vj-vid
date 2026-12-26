import { $, bytes, draw } from './dom.js';
import { landscape } from './sample.js';
import { Pipeline } from '../engine/pipeline.js';
import { WeightCache } from '../engine/cache.js';
import { gpuReady, missingBytes, neededFiles } from '../engine/capability.js';
import { readSquare, resize } from '../engine/input.js';
import { profiles } from '../engine/video.js';
import { pairType, dissolve } from '../engine/transition.js';

export function start() {
  const publicBuild = import.meta.env.MODE === 'pages';
  const placeholder = landscape(0.5);
  const engine = new Pipeline();
  let mode = 'image',
    method = 'rife',
    busy = false,
    selected = 'start',
    files = [],
    frames = [],
    example = true,
    slot;
  let relationship = 'unknown';
  let still = null,
    noise = null,
    mids = {},
    movie = null,
    inventory = [],
    persistent = false,
    profileChosen = false;
  let shot = publicBuild ? Array.from({ length: 5 }, (_, i) => landscape(i / 4, 512, 155)) : [];
  let index = 0;
  let shotMovie = null;
  const isImage = () => mode === 'image';
  const activeMovie = () => (isImage() ? shotMovie : movie);
  const playing = () => (isImage() ? index === -1 : selected === 'movie');
  const lite = () => $('encoder').value === 'lite';
  const profile = () => profiles[$('profile').value];
  const error = (message) => {
    $('error').hidden = !message;
    $('error').textContent = message;
  };
  const press = (id, on) => $(id).setAttribute('aria-pressed', String(on));
  const current = () =>
    isImage() ? shot[index] : { start: frames[0], end: frames[1], mid: mids[method]?.frame }[selected];
  const name = {
    textEncoder: 'Text encoder',
    vaeDecoder: 'Image decoder',
    unet: 'Image network',
    model: 'RIFE',
  };
  const incomplete = () => !frames[0] || !frames[1];
  const blocked = () => !isImage() && (incomplete() || relationship === 'same');
  const setBusy = (value) => {
    busy = value;
    for (const id of ['controls', 'nav', 'go', 'encoder', 'clear', 'image', 'transition'])
      $(id).disabled = value;
    $('go').disabled = value || blocked();
    $('idle').hidden = value;
    $('busy').hidden = !value;
    if (value) {
      error('');
      $('phase').textContent = 'Preparing';
      $('progress').value = 0;
    }
  };
  function update() {
    const image = isImage(),
      ready = Boolean(mids[method]),
      flow = method === 'rife';
    const exporting = image && shot.length > 1;
    const size = missingBytes(image ? (exporting ? 'rife' : 'image') : method, lite(), inventory);
    $('encoder').disabled = busy || Boolean(still);
    $('go').disabled = busy || blocked();
    $('go').querySelector('span').textContent = blocked()
      ? incomplete()
        ? 'Choose both images'
        : 'Choose different images'
      : image
        ? shotMovie
          ? 'Download clip'
          : exporting
            ? 'Render with RIFE'
            : still
              ? 'Develop shot'
              : 'Generate still'
        : movie
          ? 'Download clip'
          : ready
            ? 'Render clip'
            : 'Preview midpoint';
    $('estimate').textContent = activeMovie()
      ? 'Models & storage'
      : !image && !flow
        ? 'No model download'
        : size
          ? bytes(size) + (publicBuild ? ' model download · This site' : ' model download · Hugging Face')
          : persistent
            ? 'Weights cached · Model details'
            : 'Model details';
    $('methodHint').textContent = incomplete()
      ? 'Add a second shot to preview the transition.'
      : relationship === 'same'
        ? 'These images have identical output pixels.'
        : flow
          ? relationship === 'lighting'
            ? 'Mostly a lighting change. Try Dissolve first.'
            : 'Predict motion between similar shots.'
          : 'Blend colors for a gradual fade.';
    $('fileHint').textContent = (example ? 'Example pair' : 'Square crop') + ' · Click or drop to replace';
    for (const id of ['image', 'transition', 'rife', 'dissolve']) press(id, id === mode || id === method);
    $('pair').hidden = $('timeline').hidden = image;
    $('review').hidden = image && shot.length < 2;
    $('strip').hidden = $('still').hidden = !image;
    $('retry').hidden = shot.length < 2;
    $('direction').hidden = !still;
    $('prompt').readOnly = Boolean(still);
    $('ending').readOnly = shot.length > 1;
    $('research').hidden = Boolean(still);
    $('assign').hidden = !still || index < 0;
    $('strip').replaceChildren();
    if (image && shot.length > 1) {
      for (const [i, frame] of shot.entries()) {
        const button = document.createElement('button');
        const canvas = document.createElement('canvas');
        draw(canvas, frame);
        button.append(canvas);
        button.setAttribute('aria-label', 'Inspect frame ' + (i + 1));
        button.setAttribute('aria-pressed', String(i === index));
        button.onclick = () => {
          index = i;
          update();
        };
        $('strip').append(button);
      }
      if (shotMovie) {
        const clip = document.createElement('button');
        clip.textContent = 'Clip';
        clip.setAttribute('aria-pressed', String(index < 0));
        clip.onclick = () => {
          index = -1;
          update();
        };
        $('strip').append(clip);
      }
    }
    const mid = $('mid').querySelector('canvas');
    mid.hidden = !ready;
    $('mid').querySelector('svg').style.display = ready ? 'none' : '';
    if (ready) draw(mid, mids[method].frame);
    $('movie').hidden = !movie;
    $('mid').disabled = blocked();
    $('start').disabled = !frames[0];
    $('end').disabled = !frames[1];
    if (!frames[0] && selected === 'start') selected = 'end';
    if (!frames[1] && selected === 'end') selected = 'start';
    if (!image && ((selected === 'movie' && !movie) || (selected === 'mid' && !ready)))
      selected = frames[0] ? 'start' : 'end';
    show();
  }
  function show() {
    const frame = current(),
      video = playing() && activeMovie();
    if (video && $('clip').src !== video.url) $('clip').src = video.url;
    for (const id of ['start', 'mid', 'end', 'movie']) press(id, selected === id);
    $('clip').hidden = !video;
    $('view').hidden = !!video;
    $('save').hidden = $('expand').hidden = !video && !frame;
    $('save').title = video ? 'Download clip' : 'Download visible frame';
    $('save').setAttribute('aria-label', $('save').title);
    $('save').querySelector('span').textContent = video ? 'Download ' + video.ext.toUpperCase() : 'Save PNG';
    $('title').textContent = video ? 'Rendered clip' : isImage() ? 'Shot preview' : 'Frame preview';
    $('tag').hidden = !!video;
    $('tag').textContent = isImage()
      ? shot.length > 1
        ? (publicBuild ? 'Illustration' : 'Frame') + ' · ' + (index + 1) + ' / 5'
        : still
          ? 'Generated'
          : 'Example illustration'
      : { start: 'Start', mid: method === 'rife' ? 'RIFE · 50%' : 'Dissolve · 50%', end: 'End' }[selected];
    if (video)
      $('clip')
        .play()
        .catch(() => {});
    else {
      $('clip').pause();
      draw($('view'), frame ?? placeholder);
    }
    const result = video
      ? video
      : isImage()
        ? shot.length === 1
          ? still
          : null
        : selected === 'mid'
          ? mids[method]
          : null;
    $('info').textContent = result
      ? [
          video
            ? video.seconds + ' s · ' + video.fps + ' fps'
            : result.frame.width + ' × ' + result.frame.height,
          result.backend?.toUpperCase(),
          result.ms ? (result.ms / 1000).toFixed(1) + ' s processing' : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : isImage()
        ? shot.length > 1
          ? '512 × 512 · 2 s · 12 fps'
          : '512 × 512 PNG'
        : example
          ? 'Example · Sunrise flight'
          : 'Center crop · ' + profile().size + ' px';
  }
  function discardClip() {
    if (movie) {
      $('clip').pause();
      $('clip').removeAttribute('src');
      $('clip').load();
      URL.revokeObjectURL(movie.url);
      movie = null;
    }
  }
  function prepare() {
    discardClip();
    mids = {};
    selected = 'start';
    frames = files.map((f) => f && resize(f, profile().size));
    relationship = incomplete() ? 'unknown' : pairType(frames[0].data, frames[1].data);
    for (const [i, id] of ['a', 'b'].entries()) {
      for (const [el, frame] of [
        [$(id), files[i]],
        [$(i ? 'end' : 'start'), frames[i]],
      ]) {
        const canvas = el.querySelector('canvas');
        canvas.hidden = !frame;
        if (frame) draw(canvas, frame);
        else canvas.width = 1;
      }
    }
    if (method === 'dissolve') makeFade();
    update();
  }
  function makeFade() {
    if (incomplete() || relationship === 'same') return;
    const size = profile().size;
    mids.dissolve = { frame: new ImageData(dissolve(frames[0].data, frames[1].data, 0.5), size, size) };
  }
  function reset() {
    files = [landscape(0), landscape(1)];
    example = true;
    error('');
    prepare();
  }
  function change(to) {
    mode = to;
    error('');
    update();
  }
  $('nav').hidden = false;
  $('creator').hidden = $('sdInfo').hidden = publicBuild;
  $('demo').hidden = !publicBuild;
  const repo = import.meta.env.VITE_REPOSITORY;
  if (publicBuild && repo) {
    $('repo').hidden = false;
    $('repo').href = 'https://github.com/' + repo + '#run-locally';
  }
  function restart(keepFirst) {
    if (shotMovie) {
      $('clip').pause();
      $('clip').removeAttribute('src');
      $('clip').load();
      URL.revokeObjectURL(shotMovie.url);
    }
    shotMovie = null;
    if (!keepFirst) still = null;
    shot = keepFirst ? [still.frame] : [];
    index = 0;
    if (!keepFirst) $('ending').value = '';
    $('assigned').textContent = '';
    error('');
    update();
    $(keepFirst ? 'ending' : 'prompt').focus();
  }
  $('again').onclick = () => restart(false);
  $('retry').onclick = () => restart(true);
  if (publicBuild)
    $('privacy').textContent =
      'Images stay in this tab. The site serves RIFE on demand. Save your work before closing.';
  $('image').onclick = () => change('image');
  $('transition').onclick = () => change('transition');
  $('reset').onclick = reset;
  $('swap').onclick = () => {
    files.reverse();
    error('');
    prepare();
  };
  $('profile').onchange = () => {
    profileChosen = true;
    error('');
    prepare();
  };
  $('duration').onchange = () => {
    discardClip();
    update();
  };
  for (const id of ['rife', 'dissolve'])
    $(id).onclick = () => {
      if (method === id) return;
      method = id;
      error('');
      discardClip();
      if (id === 'dissolve') makeFade();
      selected = mids[id] ? 'mid' : 'start';
      update();
    };
  async function load(i, inputs) {
    if (!inputs.length || busy) return;
    if (inputs.length > 2) return error('Choose up to two images.');
    const incoming = Array.from(inputs);
    setBusy(true);
    $('cancel').hidden = true;
    try {
      const next = example ? [null, null] : files.slice();
      if (incoming.length === 2) {
        next[0] = await readSquare(incoming[0]);
        next[1] = await readSquare(incoming[1]);
      } else next[i] = await readSquare(incoming[0]);
      files = next;
      example = false;
      prepare();
      selected = i ? 'end' : 'start';
      show();
    } catch (e) {
      error(e.message);
    } finally {
      $('cancel').hidden = false;
      setBusy(false);
    }
  }
  for (const [i, id] of ['a', 'b'].entries()) {
    $(id).onclick = () => {
      slot = i;
      $('file').click();
    };
    $(id).ondragover = (e) => {
      e.preventDefault();
      $(id).classList.add('over');
    };
    $(id).ondragleave = () => $(id).classList.remove('over');
    $(id).ondrop = (e) => {
      e.preventDefault();
      $(id).classList.remove('over');
      load(i, e.dataTransfer.files);
    };
    $(i ? 'asB' : 'asA').onclick = () => {
      if (example) files = [null, null];
      files[i] = shot[index];
      example = false;
      prepare();
      $('assigned').textContent = 'Set as ' + (i ? 'end' : 'start') + '. Open Transition to review.';
    };
  }
  $('file').onchange = () => {
    load(slot, $('file').files);
    $('file').value = '';
  };
  for (const id of ['start', 'mid', 'end', 'movie'])
    $(id).onclick = () => {
      if (id === 'mid' && !mids[method]) {
        if (!busy) $('go').focus();
        $('info').textContent = 'Select Preview midpoint to generate this frame.';
        return;
      }
      selected = id;
      show();
    };
  $('save').onclick = () => {
    const link = document.createElement('a');
    if (playing() && activeMovie()) {
      link.href = activeMovie().url;
      link.download = 'vj-vid-' + Date.now() + '.' + activeMovie().ext;
      link.click();
    } else {
      const label = isImage() ? 'image' : selected;
      $('view').toBlob((blob) => {
        if (!blob) return error('Unable to encode this image.');
        link.href = URL.createObjectURL(blob);
        link.download = 'vj-vid-' + label + '-' + Date.now() + '.png';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      });
    }
  };
  $('expand').onclick = () => {
    $('enlarged').append($('stage'));
    $('large').showModal();
    if (!$('clip').hidden)
      $('clip')
        .play()
        .catch(() => {});
  };
  $('shrink').onclick = () => $('large').close();
  $('large').onclose = () => {
    $('review').before($('stage'));
    if (!$('clip').hidden)
      $('clip')
        .play()
        .catch(() => {});
  };
  function list() {
    const buffers = new Set(
      [placeholder, ...shot, ...files, ...frames, ...Object.values(mids).map((m) => m.frame)]
        .filter(Boolean)
        .map((frame) => frame.data.buffer),
    );
    const pixels = [...buffers].reduce((sum, buffer) => sum + buffer.byteLength, 0);
    $('memory').textContent =
      'Source and preview pixel buffers · ' +
      bytes(pixels) +
      '. Excludes canvases, workers and inference. Live GPU memory is unavailable.';
    $('inventory').replaceChildren();
    for (const spec of [...neededFiles('rife'), ...(publicBuild ? [] : neededFiles('image', lite()))]) {
      const file = inventory.find((f) => f.key === spec.key);
      const row = document.createElement('div');
      row.className = 'row';
      const value = document.createElement('span');
      value.textContent =
        bytes(spec.approxBytes) +
        (file?.complete && file.bytes === spec.approxBytes
          ? ' · Cached'
          : file
            ? ' · Partial'
            : ' · On demand');
      row.append(name[spec.name], value);
      $('inventory').append(row);
    }
    const stored = inventory.reduce((n, x) => n + x.bytes, 0);
    $('clear').textContent = stored ? 'Clear ' + bytes(stored) + ' cache' : 'Clear model cache';
    $('message').textContent = persistent ? '' : 'Temporary storage only. Weights may download again.';
  }
  async function refresh() {
    const cache = await WeightCache.open();
    persistent = cache.persistent;
    inventory = await cache.list();
    list();
    update();
  }
  $('estimate').onclick = $('options').onclick = () => {
    $('settings').showModal();
    list();
  };
  $('close').onclick = () => $('settings').close();
  $('encoder').onchange = () => {
    list();
    update();
  };
  $('clear').onclick = async () => {
    if (busy || !confirm('Delete cached models and tokenizer files from this browser?')) return;
    const wipe = async () => {
      await (await WeightCache.open()).clear();
      if (globalThis.caches) await caches.delete('vj_vid-clip-v2');
      await refresh();
      $('message').textContent = inventory.length
        ? 'Some files are still in use. Try again later.'
        : 'Model cache cleared.';
    };
    $('clear').disabled = true;
    try {
      if (navigator.locks)
        await navigator.locks.request('vj-vid-render', { ifAvailable: true }, (lock) =>
          lock ? wipe() : ($('message').textContent = 'Another tab is rendering.'),
        );
      else await wipe();
    } catch {
      $('message').textContent = 'Could not clear storage. Check browser site data.';
    } finally {
      $('clear').disabled = false;
    }
  };
  engine.on('status', (p) => {
    $('phase').textContent =
      p.label + (p.loaded && p.loaded < p.total ? ' · ' + bytes(p.loaded) + ' / ' + bytes(p.total) : '');
    $('progress').value = p.progress;
  });
  $('cancel').onclick = () => engine.cancel();
  $('go').onclick = async () => {
    if (busy || blocked()) return;
    if (activeMovie()) {
      if (isImage()) index = -1;
      else selected = 'movie';
      update();
      $('save').click();
      return;
    }
    const random = () => crypto.getRandomValues(new Uint32Array(1))[0];
    let job;
    if (isImage()) {
      if (shot.length > 1) {
        job = { mode: 'export', method: 'rife', frames: shot, profile: 'standard', seconds: 2 };
      } else if (still) {
        job = {
          mode: 'develop',
          anchor: still.anchor,
          noise,
          variation: random(),
          end: $('ending').value.trim(),
          lite: still.lite,
          profile: 'standard',
        };
      } else {
        const prompt = $('prompt').value.trim();
        if (!prompt) return error('Enter a prompt.');
        job = { mode: 'image', prompt, lite: lite(), noise: random(), profile: 'standard' };
      }
    } else {
      job = {
        mode: mids[method] ? 'export' : 'preview',
        frames,
        middle: mids[method]?.frame,
        method,
        profile: $('profile').value,
        seconds: Number($('duration').value),
      };
    }
    setBusy(true);
    try {
      const result = await engine.run(job);
      if (job.mode === 'image') {
        still = { ...result, lite: job.lite };
        shot = [result.frame];
        noise = job.noise;
        $('assigned').textContent = '';
      } else if (job.mode === 'develop') {
        shot = [still.frame, ...result.frames];
        index = shot.length - 1;
        $('assigned').textContent = '';
      } else if (isImage()) {
        shotMovie = { ...result, url: URL.createObjectURL(result.blob), ext: result.blob.type.split('/')[1] };
        index = -1;
        $('assigned').textContent = '';
      } else if (job.mode === 'preview') {
        mids[method] = result;
        selected = 'mid';
      } else {
        discardClip();
        movie = { ...result, url: URL.createObjectURL(result.blob), ext: result.blob.type.split('/')[1] };
        $('clip').src = movie.url;
        selected = 'movie';
      }
    } catch (e) {
      error(e.code === 'E_CANCELLED' ? 'Cancelled.' : e.message);
    } finally {
      setBusy(false);
      update();
      await refresh();
    }
    if (innerWidth <= 820 && $('error').hidden)
      document.querySelector('.workspace').scrollIntoView({ block: 'nearest' });
  };
  reset();
  refresh();
  gpuReady().then((ok) => {
    $('device').textContent = ok ? 'WebGPU available' : 'CPU fallback';
    if (ok && method === 'rife' && !profileChosen && !busy && example && !mids.rife && !movie) {
      $('profile').value = 'standard';
      prepare();
    }
  });
}
