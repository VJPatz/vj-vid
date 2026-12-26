import {
  createElement,
  ArrowLeftRight,
  ArrowRight,
  Download,
  Expand,
  Settings2,
  Layers,
  Image,
  X,
  ShieldCheck,
  RotateCcw,
  Aperture,
  Play,
  Upload,
  ScanLine,
} from 'lucide';
const icons = {
  ArrowLeftRight,
  ArrowRight,
  Download,
  Expand,
  Settings2,
  Layers,
  Image,
  X,
  ShieldCheck,
  RotateCcw,
  Aperture,
  Play,
  Upload,
  ScanLine,
};
export function mountIcons() {
  for (const el of document.querySelectorAll('[data-icon]')) {
    const svg = createElement(icons[el.dataset.icon]);
    svg.setAttribute('aria-hidden', 'true');
    el.replaceWith(svg);
  }
}
export const $ = (id) => document.getElementById(id);
export const bytes = (n) => (n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : (n / 1e6).toFixed(1) + ' MB');
export function draw(canvas, frame) {
  canvas.width = frame.width;
  canvas.height = frame.height;
  canvas.getContext('2d').putImageData(frame, 0, 0);
}
