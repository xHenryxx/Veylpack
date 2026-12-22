'use strict';
// A print is a JPEG scan split at restart markers. The compressed artwork is
// identical across languages. Serving a localized image only copies bytes.
const headerSize = 16;
function encode({top, art, bottom, ink, field}){
  const header = Buffer.alloc(headerSize);
  [top, art, bottom, ink].forEach((part, i) => header.writeUInt32LE(part.length, i*4));
  return Buffer.concat([header, top, art, bottom, ink, field]);
}
function split(bytes){
  let offset = headerSize;
  function take(i){
    const length = bytes.readUInt32LE(i*4);
    const start = offset;
    offset += length;
    if(offset > bytes.length) throw Error('Truncated print');
    return bytes.subarray(start, offset);
  }
  return {top:take(0), art:take(1), bottom:take(2), ink:take(3), field:bytes.subarray(offset)};
}
function readPrint(english, localized, material=false){
  const base = split(english);
  const face = localized ? split(localized) : base;
  const image = localized ? Buffer.concat([face.top,base.art,face.bottom]) :
    english.subarray(headerSize,headerSize+base.top.length+base.art.length+base.bottom.length);
  return material ? {image, ink:require('node:zlib').inflateRawSync(face.ink,{maxOutputLength:620*70}),field:base.field} : image;
}
module.exports={encode,split,readPrint};
