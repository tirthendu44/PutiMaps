// Images kept referenced so the browser doesn't throw the decoded copy away
const kept = [];

// Starts fetching and decoding an image right now, so it is ready (and doesn't
// load in piece by piece) by the time it is first shown.
export function preloadImage(src) {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  kept.push(img);

  return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
}