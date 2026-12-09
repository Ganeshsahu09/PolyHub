const modes = {
  cards: { limit: 2, pixels: 2_600_000, softwarePixels: 550_000, interval: 21, work: 10 },
  hero: { limit: 2, pixels: 2_500_000, softwarePixels: 500_000, interval: 22, work: 13 },
  large: { limit: 2.5, pixels: 6_500_000, softwarePixels: 940_000, interval: 21, work: 15 },
};

export function renderingDevice(context) {
  const info = context.getExtension("WEBGL_debug_renderer_info");
  const name = info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
  const software = /swiftshader|llvmpipe|software renderer|\bwarp\b/i.test(name);
  const limited = software || (navigator.hardwareConcurrency ?? 8) <= 4 || (navigator.deviceMemory ?? 8) <= 4;
  const viewport = context.getParameter(context.MAX_VIEWPORT_DIMS);
  const bufferLimit = context.getParameter(context.MAX_RENDERBUFFER_SIZE);
  return { software, limited, maxWidth: Math.min(viewport[0], bufferLimit), maxHeight: Math.min(viewport[1], bufferLimit) };
}

export function adaptiveResolution(device, mode) {
  const profile = modes[mode];
  const large = mode === "large";
  const budget = device.software ? profile.softwarePixels : profile.pixels * (device.limited ? .65 : 1);
  const ceiling = device.software ? (large ? .95 : .72) : device.limited ? (large ? 1.9 : 1.6) : profile.limit;
  const frameBudget = device.software ? (large ? 39 : 42) : mode === "cards" && device.limited ? 31 : profile.interval;
  let quality = 1;
  let slow = 0;
  let fast = 0;

  return {
    get interval() {
      if (device.software) return 30;
      if (quality < .62) return 30;
      return device.limited ? 19 : 0;
    },
    scale(width, height, pixels = width * height) {
      const limit = Math.min(window.devicePixelRatio || 1, ceiling, Math.sqrt(budget / pixels),
        device.maxWidth / width, device.maxHeight / height);
      return Math.min(limit, Math.max(device.software ? .55 : .7, limit * quality));
    },
    sample(interval, work) {
      // An isolated long gap is commonly a hidden tab, idle viewer, or suspended animation.
      if (interval <= 0 || interval > (device.software ? 1000 : 250)) { slow = fast = 0; return; }
      if (interval > frameBudget || work > profile.work) {
        fast = 0;
        if (++slow >= (device.software ? 5 : 10)) { quality = Math.max(.45, quality * (large && !device.software ? .9 : .83)); slow = 0; }
      } else {
        slow = Math.max(0, slow - .4);
        if (work < profile.work * .72 && interval <= frameBudget * .94) {
          if (++fast >= 75) { quality = Math.min(1, quality + .08); fast = 0; }
        } else fast = 0;
      }
    },
  };
}

export function sharpenTextures(textures, renderer, device) {
  const anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), device.software ? 1 : device.limited ? 2 : 8);
  for (const texture of textures) {
    if (texture.anisotropy >= anisotropy) continue;
    texture.anisotropy = anisotropy;
    texture.needsUpdate = true;
  }
}
