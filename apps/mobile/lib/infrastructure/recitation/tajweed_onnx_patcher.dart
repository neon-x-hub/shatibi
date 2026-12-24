import 'dart:convert';
import 'dart:typed_data';

/// Rewrites `Hisnlabs/tajweed-v2/onnx/model-int8.onnx` in-memory so the two
/// front-end `ConvInteger(10)` layers (`/conv1/Conv_quant` and `/conv2/Conv_quant`,
/// which ONNX Runtime Mobile on ARM64 omits) become `DequantizeLinear -> Conv`
/// while preserving all 37 INT8 `MatMulInteger` Transformer layers untouched.
///
/// If the graph already has no `ConvInteger` nodes, returns [onnxBytes] unchanged.
Uint8List rewriteTajweedInt8ModelForMobile(Uint8List onnxBytes) {
  final rootFields = _iterFields(onnxBytes, 0, onnxBytes.length).toList();
  Uint8List? rawGraph;
  for (final f in rootFields) {
    if (f.fieldNumber == 7 && f.wireType == 2) {
      rawGraph = onnxBytes.sublist(f.start, f.end);
      break;
    }
  }
  if (rawGraph == null) return onnxBytes;

  bool hasConvInteger = false;
  for (final gf in _iterFields(rawGraph, 0, rawGraph.length)) {
    if (gf.fieldNumber == 1 && gf.wireType == 2) {
      final op = _readNodeOp(rawGraph, gf.start, gf.end);
      if (op == 'ConvInteger') {
        hasConvInteger = true;
        break;
      }
    }
  }
  if (!hasConvInteger) return onnxBytes;

  const droppedNames = <String>{
    'mel_QuantizeLinear',
    '/conv1/Conv_quant_scales_mul',
    '/conv1/Conv_quant',
    '/conv1/Conv_output_0_output_quantized_cast',
    '/conv1/Conv_quant_output_scale_mul',
    '/Mul_1_output_0_QuantizeLinear',
    '/conv2/Conv_quant_scales_mul',
    '/conv2/Conv_quant',
    '/conv2/Conv_output_0_output_quantized_cast',
    '/conv2/Conv_quant_output_scale_mul',
  };

  final outGraph = BytesBuilder(copy: false);
  for (final gf in _iterFields(rawGraph, 0, rawGraph.length)) {
    if (gf.fieldNumber != 1 || gf.wireType != 2) {
      outGraph.add(_onnxBytesSubSlice(rawGraph, gf));
      continue;
    }

    final parsed = _parseNode(rawGraph, gf.start, gf.end);
    if (!droppedNames.contains(parsed.name)) {
      outGraph.add(_onnxBytesSubSlice(rawGraph, gf));
      continue;
    }

    if (parsed.name == '/conv1/Conv_quant') {
      outGraph.add(
        _encodeNodeField(
          opType: 'DequantizeLinear',
          name: '/conv1/DeqWeight',
          inputs: const [
            'm.enc.conv1.weight_quantized',
            'm.enc.conv1.weight_scale',
            'm.enc.conv1.weight_zero_point',
          ],
          outputs: const ['/conv1/weight_fp32'],
        ),
      );
      outGraph.add(
        _encodeNodeField(
          opType: 'Conv',
          name: '/conv1/Conv',
          inputs: const ['mel', '/conv1/weight_fp32'],
          outputs: const ['/conv1/Conv_output_0quant_scaled_output'],
          rawAttributeSlices: parsed.rawAttributes,
        ),
      );
    } else if (parsed.name == '/conv2/Conv_quant') {
      outGraph.add(
        _encodeNodeField(
          opType: 'DequantizeLinear',
          name: '/conv2/DeqWeight',
          inputs: const [
            'm.enc.conv2.weight_quantized',
            'm.enc.conv2.weight_scale',
            'm.enc.conv2.weight_zero_point',
          ],
          outputs: const ['/conv2/weight_fp32'],
        ),
      );
      outGraph.add(
        _encodeNodeField(
          opType: 'Conv',
          name: '/conv2/Conv',
          inputs: const ['/Mul_1_output_0', '/conv2/weight_fp32'],
          outputs: const ['/conv2/Conv_output_0quant_scaled_output'],
          rawAttributeSlices: parsed.rawAttributes,
        ),
      );
    }
  }

  final outModel = BytesBuilder(copy: false);
  for (final mf in rootFields) {
    if (mf.fieldNumber == 7 && mf.wireType == 2) {
      final newGraphBytes = outGraph.takeBytes();
      _writeVarint(outModel, (7 << 3) | 2);
      _writeVarint(outModel, newGraphBytes.length);
      outModel.add(newGraphBytes);
    } else {
      outModel.add(_onnxBytesSubSlice(onnxBytes, mf));
    }
  }
  return outModel.takeBytes();
}

Uint8List _onnxBytesSubSlice(Uint8List src, _PbField f) =>
    Uint8List.sublistView(src, f.fieldStart, f.end);

class _PbField {
  final int fieldNumber;
  final int wireType;
  final int fieldStart;
  final int start;
  final int end;

  const _PbField({
    required this.fieldNumber,
    required this.wireType,
    required this.fieldStart,
    required this.start,
    required this.end,
  });
}

(int value, int nextIndex) _readVarint(Uint8List data, int idx) {
  int shift = 0;
  int value = 0;
  while (true) {
    final byte = data[idx++];
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) == 0) return (value, idx);
    shift += 7;
  }
}

void _writeVarint(BytesBuilder out, int value) {
  var v = value;
  while (true) {
    final byte = v & 0x7f;
    v = v >>> 7;
    if (v == 0) {
      out.addByte(byte);
      return;
    }
    out.addByte(byte | 0x80);
  }
}

Iterable<_PbField> _iterFields(Uint8List data, int start, int end) sync* {
  int i = start;
  while (i < end) {
    final fieldStart = i;
    final (tag, afterTag) = _readVarint(data, i);
    final fn = tag >>> 3;
    final wt = tag & 7;
    if (wt == 0) {
      final (_, afterVal) = _readVarint(data, afterTag);
      i = afterVal;
      yield _PbField(
        fieldNumber: fn,
        wireType: wt,
        fieldStart: fieldStart,
        start: afterTag,
        end: afterVal,
      );
    } else if (wt == 1) {
      i = afterTag + 8;
      yield _PbField(
        fieldNumber: fn,
        wireType: wt,
        fieldStart: fieldStart,
        start: afterTag,
        end: i,
      );
    } else if (wt == 2) {
      final (len, payloadStart) = _readVarint(data, afterTag);
      i = payloadStart + len;
      yield _PbField(
        fieldNumber: fn,
        wireType: wt,
        fieldStart: fieldStart,
        start: payloadStart,
        end: i,
      );
    } else if (wt == 5) {
      i = afterTag + 4;
      yield _PbField(
        fieldNumber: fn,
        wireType: wt,
        fieldStart: fieldStart,
        start: afterTag,
        end: i,
      );
    } else {
      throw FormatException(
          'Unsupported protobuf wire type $wt at $fieldStart');
    }
  }
}

String _readNodeOp(Uint8List buf, int start, int end) {
  for (final nf in _iterFields(buf, start, end)) {
    if (nf.fieldNumber == 4 && nf.wireType == 2) {
      return utf8.decode(Uint8List.sublistView(buf, nf.start, nf.end));
    }
  }
  return '';
}

({String name, String opType, List<Uint8List> rawAttributes}) _parseNode(
  Uint8List buf,
  int start,
  int end,
) {
  String name = '';
  String opType = '';
  final attrs = <Uint8List>[];
  for (final nf in _iterFields(buf, start, end)) {
    if (nf.fieldNumber == 3 && nf.wireType == 2) {
      name = utf8.decode(Uint8List.sublistView(buf, nf.start, nf.end));
    } else if (nf.fieldNumber == 4 && nf.wireType == 2) {
      opType = utf8.decode(Uint8List.sublistView(buf, nf.start, nf.end));
    } else if (nf.fieldNumber == 5 && nf.wireType == 2) {
      attrs.add(_onnxBytesSubSlice(buf, nf));
    }
  }
  return (name: name, opType: opType, rawAttributes: attrs);
}

Uint8List _encodeNodeField({
  required String opType,
  required String name,
  required List<String> inputs,
  required List<String> outputs,
  List<Uint8List> rawAttributeSlices = const [],
}) {
  final body = BytesBuilder(copy: false);
  for (final x in inputs) {
    final xb = utf8.encode(x);
    _writeVarint(body, (1 << 3) | 2);
    _writeVarint(body, xb.length);
    body.add(xb);
  }
  for (final y in outputs) {
    final yb = utf8.encode(y);
    _writeVarint(body, (2 << 3) | 2);
    _writeVarint(body, yb.length);
    body.add(yb);
  }
  if (name.isNotEmpty) {
    final nb = utf8.encode(name);
    _writeVarint(body, (3 << 3) | 2);
    _writeVarint(body, nb.length);
    body.add(nb);
  }
  final ob = utf8.encode(opType);
  _writeVarint(body, (4 << 3) | 2);
  _writeVarint(body, ob.length);
  body.add(ob);
  for (final attr in rawAttributeSlices) {
    body.add(attr);
  }

  final inner = body.takeBytes();
  final wrapped = BytesBuilder(copy: false);
  _writeVarint(wrapped, (1 << 3) | 2);
  _writeVarint(wrapped, inner.length);
  wrapped.add(inner);
  return wrapped.takeBytes();
}
