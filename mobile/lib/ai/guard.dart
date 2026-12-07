/// 촬영 중인 폰에서 AI 안전 감지를 돌린다.
///
/// 0.5초마다 촬영 영상에서 한 장을 떠서(`captureFrame`) 기기 안의 ML Kit 포즈 추정과
/// 이미지 라벨링, 작은 회색조 프레임 차이를 계산하고, [SafetyDetector]가 알림을 만들면
/// 512px 사진 한 장을 붙여 서버로 보낸다. 사진은 서버에 저장되지 않고 생성형 AI 설명에만 쓰인다.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:isolate';
import 'dart:typed_data';

import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:google_mlkit_image_labeling/google_mlkit_image_labeling.dart';
import 'package:google_mlkit_pose_detection/google_mlkit_pose_detection.dart';
import 'package:image/image.dart' as img;
import 'package:path_provider/path_provider.dart';

import 'detector.dart';

const _grayWidth = 64, _grayHeight = 36;

/// 장면 한 장을 작게 줄인 회색조와 원래 크기. 무거운 일이라 다른 isolate에서 한다.
Future<({int width, int height, Uint8List gray})?> _shrink(Uint8List jpeg) =>
    Isolate.run(() {
      final image = img.decodeJpg(jpeg);
      if (image == null) return null;
      final small = img.grayscale(
        img.copyResize(image, width: _grayWidth, height: _grayHeight),
      );
      final gray = Uint8List(_grayWidth * _grayHeight);
      var i = 0;
      for (final p in small) {
        gray[i++] = p.r.toInt();
      }
      return (width: image.width, height: image.height, gray: gray);
    });

/// 알림에 붙일 사진(가로 512px JPEG, base64).
Future<String?> snapshotOf(Uint8List jpeg) => Isolate.run(() {
  final image = img.decodeJpg(jpeg);
  if (image == null) return null;
  final small = image.width > 512 ? img.copyResize(image, width: 512) : image;
  return base64Encode(img.encodeJpg(small, quality: 70));
});

class SafetyGuard {
  SafetyGuard({required this.track, required this.send});

  /// 지금 촬영 중인 영상 트랙.
  final MediaStreamTrack? Function() track;

  /// 서버로 보낸다(`{type:'alert', alert:{…}}`).
  final void Function(Map<String, dynamic>) send;

  final detector = SafetyDetector();
  AiSettings get settings => detector.settings;
  set settings(AiSettings value) => detector.settings = value;

  /// 화면 표시가 바뀔 때.
  void Function()? onChange;

  Timer? _timer;
  bool _busy = false;
  int _frames = 0;
  List<int>? _previousGray;
  Uint8List? _lastJpeg;
  bool _pet = false;
  PoseDetector? _pose;
  ImageLabeler? _labeler;
  File? _file;

  /// 마지막으로 보낸 알림과 그 시각(화면 표시용).
  AlertEvent? lastAlert;
  DateTime? lastAlertAt;

  /// 모델이 동작하지 않을 때의 까닭.
  String error = '';
  bool get running => _timer != null;
  bool get seesPerson => detector.latest?.person ?? false;
  bool get seesPet => _pet;

  Future<void> start() async {
    if (_timer != null) return;
    detector.reset();
    _previousGray = null;
    _pose ??= PoseDetector(
      options: PoseDetectorOptions(
        mode: PoseDetectionMode.stream,
        model: PoseDetectionModel.base,
      ),
    );
    _labeler ??= ImageLabeler(
      options: ImageLabelerOptions(confidenceThreshold: 0.6),
    );
    _file ??= File('${(await getTemporaryDirectory()).path}/moacam_ai.jpg');
    _timer = Timer.periodic(const Duration(milliseconds: 500), (_) => _tick());
    onChange?.call();
  }

  Future<void> stop() async {
    _timer?.cancel();
    _timer = null;
    _previousGray = null;
    _lastJpeg = null;
    _pet = false;
    detector.reset();
    onChange?.call();
  }

  Future<void> dispose() async {
    await stop();
    await _pose?.close();
    await _labeler?.close();
    _pose = null;
    _labeler = null;
  }

  Future<void> _tick() async {
    if (_busy || !settings.enabled) return;
    final video = track();
    if (video == null) return;
    _busy = true;
    try {
      final jpeg = (await video.captureFrame()).asUint8List();
      _lastJpeg = jpeg;
      final shrunk = await _shrink(jpeg);
      if (shrunk == null) return;
      await _file!.writeAsBytes(jpeg, flush: true);
      final input = InputImage.fromFilePath(_file!.path);

      Body? body;
      final poses = await _pose!.processImage(input);
      if (poses.isNotEmpty) {
        final l = poses.first.landmarks;
        final ls = l[PoseLandmarkType.leftShoulder],
            rs = l[PoseLandmarkType.rightShoulder];
        final lh = l[PoseLandmarkType.leftHip],
            rh = l[PoseLandmarkType.rightHip];
        if (ls != null &&
            rs != null &&
            lh != null &&
            rh != null &&
            [ls, rs, lh, rh].every((p) => p.likelihood >= 0.5)) {
          final w = shrunk.width.toDouble(), h = shrunk.height.toDouble();
          body = Body(
            shoulderX: (ls.x + rs.x) / 2 / w,
            shoulderY: (ls.y + rs.y) / 2 / h,
            hipX: (lh.x + rh.x) / 2 / w,
            hipY: (lh.y + rh.y) / 2 / h,
          );
        }
      }
      // 반려동물 확인은 1초에 한 번이면 충분하다.
      if (settings.pet && _frames++ % 2 == 0) {
        final labels = await _labeler!.processImage(input);
        _pet = labels.any((label) {
          final name = label.label.toLowerCase();
          return name == 'dog' || name == 'cat' || name == 'pet';
        });
      }
      final previous = _previousGray;
      _previousGray = shrunk.gray;
      final (motion, motionX) = previous == null
          ? (0.0, null)
          : frameDifference(previous, shrunk.gray, _grayWidth);

      final alerts = detector.observe(
        Observation(
          at: DateTime.now(),
          body: body,
          pet: _pet,
          motion: motion,
          motionX: motionX,
        ),
      );
      for (final alert in alerts) {
        await raise(alert);
      }
      error = '';
    } catch (e) {
      error = 'AI 감지를 잠시 쉬고 있어요.';
    } finally {
      _busy = false;
      onChange?.call();
    }
  }

  /// 알림을 보낸다. 생성형 설명이 켜져 있으면 사진 한 장을 붙인다.
  Future<void> raise(AlertEvent alert) async {
    String? snapshot;
    if (settings.describe) {
      var jpeg = _lastJpeg;
      if (jpeg == null) {
        final video = track();
        if (video != null) jpeg = (await video.captureFrame()).asUint8List();
      }
      if (jpeg != null) snapshot = await snapshotOf(jpeg);
    }
    send({
      'type': 'alert',
      'alert': {
        'kind': alert.kind,
        'confidence': alert.confidence,
        'detail': alert.detail.length > 160
            ? alert.detail.substring(0, 160)
            : alert.detail,
        'snapshot': ?snapshot,
      },
    });
    lastAlert = alert;
    lastAlertAt = DateTime.now();
    onChange?.call();
  }

  /// '감지 시험' 버튼: 실제 감지 없이 알림이 가족에게 가는지 확인한다.
  Future<void> test() =>
      raise(const AlertEvent('test', 1, '카메라 기기에서 보낸 감지 시험 알림'));
}
