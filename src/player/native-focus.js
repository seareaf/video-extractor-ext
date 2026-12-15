import { RATE_STEPS, SEEK_SECONDS, seekVideo, stepRate } from './shortcuts.js';

let closeFocusedVideo;

const videoStyles = {
  position: 'fixed',
  inset: '0',
  display: 'block',
  width: '100%',
  height: '100%',
  'max-width': 'none',
  'max-height': 'none',
  margin: '0',
  padding: '0',
  border: '0',
  'border-radius': '0',
  transform: 'none',
  'object-fit': 'contain',
  background: '#000',
  'z-index': '2147483646',
};

export function focusVideo(video) {
  closeFocusedVideo?.();
  video.scrollIntoView({ block: 'center', inline: 'nearest' });
  const originalStyles = Object.keys(videoStyles).map((name) => [
    name, video.style.getPropertyValue(name), video.style.getPropertyPriority(name),
  ]);
  const originalControls = video.controls;
  const originalPopover = video.getAttribute('popover');
  const wasOpen = typeof video.showPopover === 'function' && video.matches(':popover-open');
  for (const [name, value] of Object.entries(videoStyles)) video.style.setProperty(name, value, 'important');
  video.controls = true;
  if (typeof video.showPopover === 'function' && !wasOpen) {
    video.setAttribute('popover', 'manual');
    try {
      video.showPopover();
    } catch {
      restorePopover();
    }
  }

  const closeHost = document.createElement('div');
  closeHost.style.cssText = 'all:initial;position:fixed;inset:12px 12px auto auto;margin:0;padding:0;border:0;background:transparent;z-index:2147483647';
  const button = document.createElement('button');
  button.textContent = '关闭';
  button.style.cssText = 'border:1px solid #ffffff60;border-radius:8px;padding:7px 12px;background:#141414;color:white;font:14px system-ui;cursor:pointer';
  closeHost.attachShadow({ mode: 'closed' }).append(button);
  document.documentElement.append(closeHost);
  if (typeof closeHost.showPopover === 'function') {
    closeHost.setAttribute('popover', 'manual');
    closeHost.showPopover();
  }

  function restorePopover() {
    if (originalPopover === null) video.removeAttribute('popover');
    else video.setAttribute('popover', originalPopover);
  }

  function close() {
    button.removeEventListener('click', close);
    window.removeEventListener('keydown', onKey, true);
    closeHost.remove();
    if (!wasOpen && typeof video.hidePopover === 'function') {
      video.hidePopover();
      restorePopover();
    }
    video.controls = originalControls;
    for (const [name, value, priority] of originalStyles) video.style.setProperty(name, value, priority);
    closeFocusedVideo = undefined;
  }

  function onKey(event) {
    if (event.key === 'Escape' && !document.fullscreenElement) {
      event.stopPropagation();
      close();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const key = event.key.toLowerCase();
    const seconds = SEEK_SECONDS[key];
    const rateDirection = RATE_STEPS[key];
    if (!seconds && !rateDirection) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (seconds) seekVideo(video, seconds);
    else video.playbackRate = stepRate(video.playbackRate, rateDirection);
  }

  closeFocusedVideo = close;
  button.addEventListener('click', close);
  window.addEventListener('keydown', onKey, true);
  button.focus({ preventScroll: true });
  video.play().catch(() => {});
}
