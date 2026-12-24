import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:onnxruntime/onnxruntime.dart';
import 'package:path/path.dart' as p;
import 'package:record/record.dart';
import '../../domain/recitation/ayah_matcher.dart';
import '../../domain/recitation/tajweed_model.dart';
import 'tajweed_onnx_patcher.dart';
import 'whisper_mel.dart';

enum VoiceModelState {
  idle,
  checking,
  downloading,
  initializing,
  ready,
  error,
}

enum VoiceListeningState {
  inactive,
  listening,
  speech,
  analyzing,
  matched,
  mismatch,
  pausedSpeaker,
}

class VoiceAyahController extends ChangeNotifier {
  final String dataRoot;
  final http.Client _httpClient;

  VoiceModelState _modelState = VoiceModelState.idle;
  VoiceListeningState _listeningState = VoiceListeningState.inactive;
  int _downloadPercent = 0;
  double _micLevel = 0.0;
  int _ayahProgressPct = 0;
  double? _lastScore;
  String? _errorMsg;
  bool _micActive = false;
  bool _speakerPaused = false;

  TajweedModelRiwayah _riwayah = TajweedModelRiwayah.hafs;
  String _expectedAyahKey = '';
  String _expectedSkeleton = '';
  void Function(String ayahKey, double score)? _onMatch;

  OrtSession? _session;
  AudioRecorder? _recorder;
  StreamSubscription<Uint8List>? _audioSub;
  final List<double> _pcmBuffer = [];
  bool _hasSpokenInUtterance = false;
  bool _pausedEvaluated = false;
  int _lastSpeechAtMs = 0;
  int _lastCheckAtMs = 0;
  bool _inferring = false;
  Timer? _tickTimer;

  static const int _preRollSamples =
      6400; // 0.4s rolling pre-roll before speech
  static const int _maxSamples = 28 * whisperSampleRate;
  static const int _minSpeechSamples = 8000;
  static const int _pauseTriggerMs = 680;
  static const int _continuousCheckMs = 1300;
  static const int _continuousMinSamples = 24000;

  VoiceAyahController({
    required this.dataRoot,
    http.Client? httpClient,
  }) : _httpClient = httpClient ?? http.Client();

  VoiceModelState get modelState => _modelState;
  VoiceListeningState get listeningState => _listeningState;
  int get downloadPercent => _downloadPercent;
  double get micLevel => _micLevel;
  int get ayahProgressPct => _ayahProgressPct;
  double? get lastScore => _lastScore;
  String? get errorMsg => _errorMsg;
  bool get micActive => _micActive;

  static bool _ortEnvInitialized = false;

  File get _modelFile =>
      File(p.join(dataRoot, 'cache', 'models', 'tajweed-v2-int8-mobile.onnx'));

  Future<bool> isModelCached() => _modelFile.exists();

  void setTarget({
    required TajweedModelRiwayah riwayah,
    required String ayahKey,
    required String expectedSkeleton,
    void Function(String ayahKey, double score)? onMatch,
  }) {
    final changedAyah = _expectedAyahKey != ayahKey;
    _riwayah = riwayah;
    _expectedAyahKey = ayahKey;
    _expectedSkeleton = expectedSkeleton;
    _onMatch = onMatch;
    if (changedAyah) {
      resetUtterance();
    }
  }

  void setSpeakerPaused(bool paused) {
    if (_speakerPaused == paused) return;
    _speakerPaused = paused;
    if (_micActive) {
      _listeningState = paused
          ? VoiceListeningState.pausedSpeaker
          : VoiceListeningState.listening;
      notifyListeners();
    }
  }

  void resetUtterance() {
    _pcmBuffer.clear();
    _hasSpokenInUtterance = false;
    _pausedEvaluated = false;
    _ayahProgressPct = 0;
    _lastScore = null;
    if (_micActive && !_speakerPaused) {
      _listeningState = VoiceListeningState.listening;
    }
    notifyListeners();
  }

  Future<bool> ensureModelReady() async {
    if (_session != null) {
      _modelState = VoiceModelState.ready;
      notifyListeners();
      return true;
    }

    _errorMsg = null;
    _modelState = VoiceModelState.checking;
    notifyListeners();

    try {
      final f = _modelFile;
      if (!await f.exists()) {
        _modelState = VoiceModelState.downloading;
        _downloadPercent = 0;
        notifyListeners();

        await f.parent.create(recursive: true);
        // Clean up legacy bloated FP32 cache if present on device.
        final legacyFp32 = File(p.join(f.parent.path, 'tajweed-v2-fp32.onnx'));
        if (await legacyFp32.exists()) {
          unawaited(legacyFp32.delete().catchError((_) => legacyFp32));
        }

        final req = http.Request('GET', Uri.parse(tajweedV2ModelUrl));
        final streamed =
            await _httpClient.send(req).timeout(const Duration(seconds: 40));
        if (streamed.statusCode < 200 || streamed.statusCode >= 300) {
          throw Exception('HTTP ${streamed.statusCode}');
        }

        final total = streamed.contentLength ?? tajweedV2ModelSizeBytes;
        final rawDownload = BytesBuilder(copy: false);
        int received = 0;
        await for (final chunk in streamed.stream) {
          rawDownload.add(chunk);
          received += chunk.length;
          final pct =
              total > 0 ? ((received / total) * 100).round().clamp(0, 100) : 0;
          if (pct != _downloadPercent) {
            _downloadPercent = pct;
            notifyListeners();
          }
        }

        _modelState = VoiceModelState.initializing;
        notifyListeners();

        final rawBytes = rawDownload.takeBytes();
        final patchedBytes = await compute(
          rewriteTajweedInt8ModelForMobile,
          rawBytes,
        );
        final tmpFile = File('${f.path}.part');
        await tmpFile.writeAsBytes(patchedBytes, flush: true);
        await tmpFile.rename(f.path);
      }

      _modelState = VoiceModelState.initializing;
      notifyListeners();

      if (!_ortEnvInitialized) {
        OrtEnv.instance.init();
        _ortEnvInitialized = true;
      }
      final opts = OrtSessionOptions()
        ..setIntraOpNumThreads(4)
        ..setInterOpNumThreads(1)
        ..setSessionGraphOptimizationLevel(
          GraphOptimizationLevel.ortEnableAll,
        );
      try {
        _session = OrtSession.fromFile(f, opts);
      } finally {
        opts.release();
      }

      _modelState = VoiceModelState.ready;
      notifyListeners();
      return true;
    } catch (err) {
      _errorMsg = 'تعذّر تهيئة نموذج التسميع الذكي: $err';
      _modelState = VoiceModelState.error;
      notifyListeners();
      return false;
    }
  }

  Future<void> startListening() async {
    final ok = await ensureModelReady();
    if (!ok) return;

    _recorder ??= AudioRecorder();
    final hasPerm = await _recorder!.hasPermission();
    if (!hasPerm) {
      _errorMsg = 'يرجى منح صلاحية الميكروفون لاستخدام التسميع الصوتي.';
      _modelState = VoiceModelState.error;
      notifyListeners();
      return;
    }

    await stopListening();
    _pcmBuffer.clear();
    _hasSpokenInUtterance = false;
    _pausedEvaluated = false;
    _lastSpeechAtMs = DateTime.now().millisecondsSinceEpoch;
    _lastCheckAtMs = _lastSpeechAtMs;

    final stream = await _recorder!.startStream(
      const RecordConfig(
        encoder: AudioEncoder.pcm16bits,
        sampleRate: whisperSampleRate,
        numChannels: 1,
      ),
    );

    _micActive = true;
    _listeningState = _speakerPaused
        ? VoiceListeningState.pausedSpeaker
        : VoiceListeningState.listening;
    notifyListeners();

    _audioSub = stream.listen((bytes) {
      if (_speakerPaused || bytes.length < 2) return;
      final sampleCount = bytes.length ~/ 2;
      final bd = ByteData.sublistView(bytes);
      double sumSq = 0.0;
      for (int i = 0; i < sampleCount; i++) {
        final s = bd.getInt16(i * 2, Endian.little) / 32768.0;
        _pcmBuffer.add(s);
        sumSq += s * s;
      }

      final rms = math.sqrt(sumSq / math.max(1, sampleCount));
      _micLevel = (rms * 5.0).clamp(0.0, 1.0);
      final now = DateTime.now().millisecondsSinceEpoch;
      if (rms > 0.010) {
        _hasSpokenInUtterance = true;
        _pausedEvaluated = false;
        _lastSpeechAtMs = now;
        if (_listeningState != VoiceListeningState.speech &&
            _listeningState != VoiceListeningState.analyzing) {
          _listeningState = VoiceListeningState.speech;
          notifyListeners();
        }
      }

      final cap = _hasSpokenInUtterance ? _maxSamples : _preRollSamples;
      if (_pcmBuffer.length > cap) {
        _pcmBuffer.removeRange(0, _pcmBuffer.length - cap);
      }
    });

    _tickTimer = Timer.periodic(
      const Duration(milliseconds: 300),
      (_) => _maybeRunInference(),
    );
  }

  Future<void> _maybeRunInference() async {
    if (!_micActive ||
        _speakerPaused ||
        _inferring ||
        _session == null ||
        _expectedSkeleton.isEmpty ||
        !_hasSpokenInUtterance ||
        _pcmBuffer.length < _minSpeechSamples) {
      return;
    }

    final now = DateTime.now().millisecondsSinceEpoch;
    final silenceMs = now - _lastSpeechAtMs;
    final pausedEnough = !_pausedEvaluated && silenceMs >= _pauseTriggerMs;
    final continuousReady = silenceMs < _pauseTriggerMs &&
        _pcmBuffer.length >= _continuousMinSamples &&
        now - _lastCheckAtMs >= _continuousCheckMs;

    if (!pausedEnough && !continuousReady) return;

    _inferring = true;
    _lastCheckAtMs = now;
    _listeningState = VoiceListeningState.analyzing;
    notifyListeners();

    final sw = Stopwatch()..start();
    final targetKey = _expectedAyahKey;
    final expectedSkel = _expectedSkeleton;
    final audioSnapshot = Float32List.fromList(_pcmBuffer);

    try {
      final melRes = await compute(computeTajweedLogMel, audioSnapshot);
      final riwayaIdx = _riwayah == TajweedModelRiwayah.warsh ? 1 : 0;

      final melTensor = OrtValueTensor.createTensorWithDataList(
        melRes.mel,
        [1, 80, melRes.frames],
      );
      final riwayaTensor = OrtValueTensor.createTensorWithDataList(
        Int64List.fromList([riwayaIdx]),
        [1],
      );
      final runOpts = OrtRunOptions();
      try {
        final inputNameMel = _session!.inputNames.firstWhere(
          (n) => n.toLowerCase().contains('mel'),
          orElse: () => _session!.inputNames.first,
        );
        final inputNameRiw = _session!.inputNames.firstWhere(
          (n) => n.toLowerCase().contains('riway'),
          orElse: () => _session!.inputNames.last,
        );

        final outputs = await _session!.runAsync(
          runOpts,
          {inputNameMel: melTensor, inputNameRiw: riwayaTensor},
        );
        if (outputs != null && outputs.isNotEmpty) {
          final firstOut = outputs.first;
          final rawVal = firstOut?.value;
          for (final o in outputs) {
            o?.release();
          }

          final flat = <double>[];
          int outFrames = 0;
          int numClasses = 43;
          if (rawVal is List && rawVal.isNotEmpty) {
            final batch0 = rawVal[0];
            if (batch0 is List) {
              outFrames = batch0.length;
              for (final frameList in batch0) {
                if (frameList is List) {
                  numClasses = frameList.length;
                  for (final v in frameList) {
                    flat.add((v as num).toDouble());
                  }
                }
              }
            }
          }

          final decoded = decodeTajweedCtcLogprobs(flat, outFrames, numClasses);
          final match = matchWholeAyah(
            heardPhonemes: decoded.heardPhonemes,
            expectedSkeleton: expectedSkel,
            avgConfidence: decoded.avgConfidence,
          );
          debugPrint(
            '[VoiceAyahController] key=$targetKey match=${match.isMatch} '
            'score=${match.score} tail=${match.tailScore} '
            'ratio=${(match.heardSkeleton.length / math.max(1, expectedSkel.length)).toStringAsFixed(2)} '
            'conf=${decoded.avgConfidence.toStringAsFixed(2)} '
            'prog=${match.progressRatio} frames=$outFrames ms=${sw.elapsedMilliseconds}',
          );

          if (targetKey == _expectedAyahKey && _micActive) {
            _lastScore = match.score;
            _ayahProgressPct = (match.progressRatio * 100).round();
            if (match.isMatch) {
              _listeningState = VoiceListeningState.matched;
              final keepTail =
                  (DateTime.now().millisecondsSinceEpoch - _lastSpeechAtMs <
                          350) &&
                      audioSnapshot.length > whisperSampleRate;
              if (keepTail) {
                final tailSamples = math.min(
                    audioSnapshot.length, (0.45 * whisperSampleRate).round());
                final tail =
                    audioSnapshot.sublist(audioSnapshot.length - tailSamples);
                _pcmBuffer
                  ..clear()
                  ..addAll(tail);
              } else {
                _pcmBuffer.clear();
                _hasSpokenInUtterance = false;
              }
              _pausedEvaluated = false;
              notifyListeners();
              _onMatch?.call(targetKey, match.score);
            } else {
              if (pausedEnough) {
                _pausedEvaluated = true;
                if (match.progressRatio < 0.30 &&
                    audioSnapshot.length >= whisperSampleRate) {
                  _pcmBuffer.clear();
                  _hasSpokenInUtterance = false;
                }
                _listeningState = VoiceListeningState.mismatch;
              } else {
                _listeningState =
                    (DateTime.now().millisecondsSinceEpoch - _lastSpeechAtMs <
                            _pauseTriggerMs)
                        ? VoiceListeningState.speech
                        : VoiceListeningState.listening;
              }
              notifyListeners();
            }
          }
        }
      } finally {
        melTensor.release();
        riwayaTensor.release();
        runOpts.release();
      }
    } catch (err) {
      debugPrint('[VoiceAyahController] infer error: $err');
      if (_micActive) {
        _listeningState = VoiceListeningState.listening;
        notifyListeners();
      }
    } finally {
      _inferring = false;
    }
  }

  Future<void> stopListening() async {
    _tickTimer?.cancel();
    _tickTimer = null;
    await _audioSub?.cancel();
    _audioSub = null;
    if (_recorder != null) {
      try {
        if (await _recorder!.isRecording()) {
          await _recorder!.stop();
        }
      } catch (_) {}
    }
    _micActive = false;
    _micLevel = 0.0;
    _listeningState = VoiceListeningState.inactive;
    notifyListeners();
  }

  @override
  void dispose() {
    _tickTimer?.cancel();
    _audioSub?.cancel();
    _recorder?.dispose();
    _session?.release();
    super.dispose();
  }
}
