const { validate } = require('class-validator');
const { validModelHeader } = require('../src/catalog/model-file-header');
const { UpdateModelDto } = require('../src/catalog/dto/update-model.dto');

test('accepts binary and ASCII STL headers with mesh data', () => {
  const binary = Buffer.alloc(134);
  binary.writeUInt32LE(1, 80);
  expect(validModelHeader('stl', binary, binary.length)).toBe(true);
  expect(validModelHeader('stl', binary, binary.length - 1)).toBe(false);
  const text = Buffer.from('solid facet\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid facet\n');
  expect(validModelHeader('stl', text, text.length)).toBe(true);
});

test('validates GLB version and OBJ geometry signatures', () => {
  const json = '{"asset":{"version":"2.0"}}';
  const chunk = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const glb = Buffer.alloc(20 + chunk.length);
  glb.write('glTF');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(chunk.length, 12);
  glb.write('JSON', 16);
  chunk.copy(glb, 20);
  expect(validModelHeader('glb', glb, glb.length)).toBe(true);
  const obj = Buffer.from('# model\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3');
  expect(validModelHeader('obj', obj, obj.length)).toBe(true);
  expect(validModelHeader('glb', obj, obj.length)).toBe(false);
  expect(validModelHeader('stl', obj, obj.length)).toBe(false);
});

test.each([-1, 0.001, 100_000_000, null])('rejects invalid listing edits with price %s', async priceBase => {
  const errors = await validate(Object.assign(new UpdateModelDto(), { priceBase }));
  expect(errors.map(error => error.property)).toContain('priceBase');
});

test('permits omitted prices and valid nonnegative paise values', async () => {
  expect(await validate(new UpdateModelDto())).toHaveLength(0);
  expect(await validate(Object.assign(new UpdateModelDto(), { priceBase: 120.25 }))).toHaveLength(0);
});
