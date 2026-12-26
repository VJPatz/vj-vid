import { mountIcons } from './ui/dom.js';
import { start } from './ui/app.js';
mountIcons();
start();

const root = document.documentElement;
if (getComputedStyle(root).getPropertyValue('--studio-loaded').trim() === '1') root.classList.add('booted');
