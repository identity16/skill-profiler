// Just enough of the protobuf wire format to read messages without their schema.

// Fields of one message as [fieldNumber, value]; value is a number or a Uint8Array.
// Returns null when the bytes are not a well-formed message.
export function fields(bytes) {
  const out = [];
  let i = 0;
  const varint = () => {
    let value = 0n;
    let shift = 0n;
    while (i < bytes.length) {
      const b = bytes[i++];
      value |= BigInt(b & 0x7f) << shift;
      if (!(b & 0x80)) return value;
      shift += 7n;
      if (shift > 63n) return null;
    }
    return null;
  };
  while (i < bytes.length) {
    const key = varint();
    if (key === null || key === 0n) return null;
    const number = Number(key >> 3n);
    const wire = Number(key & 7n);
    if (wire === 0) {
      const v = varint();
      if (v === null) return null;
      out.push([number, Number(v)]);
    } else if (wire === 2) {
      const length = varint();
      if (length === null || i + Number(length) > bytes.length) return null;
      out.push([number, bytes.subarray(i, i + Number(length))]);
      i += Number(length);
    } else if (wire === 1 || wire === 5) {
      const size = wire === 1 ? 8 : 4;
      if (i + size > bytes.length) return null;
      i += size;
    } else return null;
  }
  return out;
}

// The first value at a path of field numbers, e.g. at(bytes, 5, 4, 2).
export function at(bytes, ...path) {
  let current = bytes;
  for (const number of path) {
    if (!(current instanceof Uint8Array)) return undefined;
    current = fields(current)?.find(([n]) => n === number)?.[1];
    if (current === undefined) return undefined;
  }
  return current;
}

export function text(value) {
  return value instanceof Uint8Array ? new TextDecoder().decode(value) : undefined;
}

// Every readable string anywhere in the message, nested messages included.
export function strings(bytes, out = []) {
  for (const [, value] of fields(bytes) ?? []) {
    if (!(value instanceof Uint8Array)) continue;
    const nested = value.length ? fields(value) : null;
    if (nested && nested.length) strings(value, out);
    const decoded = new TextDecoder("utf-8", { fatal: false }).decode(value);
    if (!decoded.includes("�")) out.push(decoded);
  }
  return out;
}
