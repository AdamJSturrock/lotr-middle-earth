// One of pictureCodec.mjs's workers: BC3-encodes the block rows it is sent.
import { encodeRows } from './pictureCodecCore.mjs';

self.onmessage = ({ data: { job, rgba, width, height, rowFrom, rowTo, firstRow, premultiplied } }) => {
  const blocks = encodeRows(rgba, width, height, rowFrom, rowTo, firstRow, premultiplied);
  self.postMessage({ job, blocks }, [blocks.buffer]);
};
