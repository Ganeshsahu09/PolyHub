export function createPreviewFrame(renderer, device) {
  const buffer = renderer.domElement;
  const tiles = [];

  function render(width, height) {
    if (buffer.width !== width || buffer.height !== height) renderer.setSize(width, height, false);
    renderer.setScissorTest(true);
    for (const tile of tiles) {
      const y = height - tile.top - tile.pixelHeight;
      renderer.setViewport(tile.left, y, tile.pixelWidth, tile.pixelHeight);
      renderer.setScissor(tile.left, y, tile.pixelWidth, tile.pixelHeight);
      renderer.render(tile.scene, tile.camera);
    }
    // Sample the completed WebGL frame without redrawing it between canvas copies.
    for (const tile of tiles) {
      const { canvas, surface, pixelWidth, pixelHeight, left, top } = tile;
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        surface.globalCompositeOperation = "copy";
      }
      surface.drawImage(buffer, left, top, pixelWidth, pixelHeight, 0, 0, pixelWidth, pixelHeight);
    }
  }

  return {
    add(tile, width, height) {
      tile.pixelWidth = width;
      tile.pixelHeight = height;
      tiles.push(tile);
    },
    present() {
      if (!tiles.length) return;
      let area = 0;
      let widest = 0;
      for (const tile of tiles) {
        area += tile.pixelWidth * tile.pixelHeight;
        widest = Math.max(widest, tile.pixelWidth);
      }
      const rowLimit = Math.min(device.maxWidth, Math.max(widest, Math.ceil(Math.sqrt(area) * 1.4)));
      let x = 0;
      let y = 0;
      let rowHeight = 0;
      let width = 0;
      for (const tile of tiles) {
        if (x + tile.pixelWidth > rowLimit) { x = 0; y += rowHeight; rowHeight = 0; }
        tile.left = x;
        tile.top = y;
        x += tile.pixelWidth;
        width = Math.max(width, x);
        rowHeight = Math.max(rowHeight, tile.pixelHeight);
      }
      try {
        if (y + rowHeight <= device.maxHeight) render(width, y + rowHeight);
        else {
          for (const tile of tiles.splice(0)) {
            tile.left = tile.top = 0;
            tiles.push(tile);
            render(tile.pixelWidth, tile.pixelHeight);
            tiles.length = 0;
          }
        }
      } finally { tiles.length = 0; }
    },
  };
}
