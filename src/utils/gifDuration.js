// Returns the length of one full play-through of a GIF, in milliseconds, by
// adding up each frame's delay. Returns 0 if the file can't be parsed.
export function getGifDuration(buffer) {
  try {
    const bytes = new Uint8Array(buffer);

    // Must start with "GIF"
    if (bytes[0] !== 0x47 || bytes[1] !== 0x49 || bytes[2] !== 0x46) {
      return 0;
    }

    // Header (6) + logical screen descriptor (7), then the optional global
    // color table
    const screenFlags = bytes[10];
    let pos = 13;

    if (screenFlags & 0x80) {
      pos += 3 * (1 << ((screenFlags & 0x07) + 1));
    }

    // Skips a run of data sub-blocks up to and including the 0 terminator
    const skipSubBlocks = () => {
      while (pos < bytes.length && bytes[pos] !== 0) {
        pos += bytes[pos] + 1;
      }
      pos += 1;
    };

    let centiseconds = 0;

    while (pos < bytes.length) {
      const block = bytes[pos++];

      if (block === 0x3b) {
        // Trailer: end of file
        break;
      }

      if (block === 0x21) {
        // Extension block
        const label = bytes[pos++];

        if (label === 0xf9) {
          // Graphic control extension: holds this frame's delay
          const delay = bytes[pos + 2] | (bytes[pos + 3] << 8);

          // Browsers treat 0 or 1 centisecond delays as 10
          centiseconds += delay <= 1 ? 10 : delay;

          pos += bytes[pos] + 1;
        }

        skipSubBlocks();
      } else if (block === 0x2c) {
        // Image descriptor: skip position/size, optional local color table,
        // the LZW code size byte, then the image data
        pos += 8;
        const imageFlags = bytes[pos++];

        if (imageFlags & 0x80) {
          pos += 3 * (1 << ((imageFlags & 0x07) + 1));
        }

        pos += 1;
        skipSubBlocks();
      } else {
        // Unknown block: stop rather than read garbage
        break;
      }
    }

    return centiseconds * 10;
  } catch {
    return 0;
  }
}