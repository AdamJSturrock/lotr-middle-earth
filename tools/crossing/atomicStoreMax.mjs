// Bridge the pinned Crossing release to the two-word WebGPU atomic store.
import { THREE } from './crossing-cf7c979f.mjs';
class StoreMax extends THREE.Node {
  constructor(pointer, value) {
    super('void');
    this.pointer = pointer;
    this.value = value;
  }
  generate(builder) {
    builder.enableDirective('atomic_vec2u_min_max', builder.shaderStage);
    const pointer = this.pointer.build(builder, 'uvec2');
    const value = this.value.build(builder, 'uvec2');
    builder.addLineFlowCode('atomicStoreMax( &' + pointer + ', ' + value + ' )', this);
  }
}
export function atomicStoreMax(pointer, value) {
  return THREE.TSL.nodeObject(new StoreMax(pointer, value)).toStack();
}
