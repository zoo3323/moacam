import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:permission_handler/permission_handler.dart';

import 'ai/detector.dart';
import 'api.dart';

class RtcLink {
  RtcLink(this.api);
  final Api api;
  static const platform = MethodChannel('dev.njkim.moacam/device');
  WebSocket? socket;
  MediaStream? stream;
  final peers = <String, RTCPeerConnection>{};
  final candidates = <String, List<RTCIceCandidate>>{};
  Map<String, dynamic> config = {};
  String? deviceCredential;
  String? cameraId;
  bool running = false;
  bool cameraMode = false;
  int generation = 0;
  Timer? heartbeat;
  Timer? pinger;
  Timer? retry;
  int viewerCount = 0;
  Future<void> incoming = Future.value();
  Map<String, dynamic> power = {};
  void Function()? onChange;
  void Function(MediaStream?)? onStream;

  /// 이 카메라의 AI 감지 설정. 서버가 연결할 때(`ready`)와 관리자가 바꿀 때(`ai-config`) 보내 준다.
  AiSettings ai = const AiSettings();
  void Function(AiSettings)? onAi;

  /// 시청 중 받은 영상 트랙의 id. 화면에 붙일 때 스트림이 아니라 이 트랙을 직접 지정한다.
  String? videoTrackId;
  void Function(String)? onState;

  /// 오래 켜 두면 서버가 계속 볼지 묻는다(답할 수 있는 초).
  void Function(int seconds)? onStillWatching;

  /// "계속 볼까요?"에 계속 보겠다고 답한다.
  void keepWatching() => send({'type': 'continue'});

  Future<void> startCamera(
    String credential, {
    bool microphone = false,
    bool front = false,
  }) async {
    await stop();
    final device = await api.call('/device/me', device: credential);
    if (device['kind'] != 'android') {
      throw Exception('PC용 연결 링크예요. 공기계용 연결 링크를 만들어 사용해 주세요.');
    }
    if (device['ai'] is Map) {
      ai = AiSettings.fromJson(Map<String, dynamic>.from(device['ai']));
      onAi?.call(ai);
    }
    cameraMode = true;
    deviceCredential = credential;
    if (!await Permission.camera.request().isGranted) {
      throw Exception('카메라 권한을 허용해 주세요.');
    }
    if (microphone && !await Permission.microphone.request().isGranted) {
      throw Exception('마이크 권한을 허용해 주세요.');
    }
    await Permission.notification.request();
    await platform.invokeMethod('startCaptureService', {
      'microphone': microphone,
    });
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        'video': {
          'facingMode': front ? 'user' : 'environment',
          'width': 1280,
          'height': 720,
          'frameRate': 15,
        },
        'audio': microphone,
      });
      running = true;
      onStream?.call(stream);
      await connect();
      // 상태는 1분마다 보낸다. 연결 유지는 아래 'ping'이 맡는다(서버를 깨우지 않아 무료 한도를 아낀다).
      heartbeat = Timer.periodic(const Duration(minutes: 1), (_) => report());
      platform.setMethodCallHandler((call) async {
        if (call.method == 'captureStopped') {
          await stop();
          onState?.call('기기에서 촬영을 중지했어요.');
        }
      });
    } catch (e) {
      await stop();
      rethrow;
    }
  }

  Future<void> watch(String id) async {
    await stop();
    cameraMode = false;
    cameraId = id;
    running = true;
    await connect();
  }

  Uri wsUri(String ticket) {
    final uri = Uri.parse(api.base);
    return uri.replace(
      scheme: uri.scheme == 'https' ? 'wss' : 'ws',
      path: '/signal',
      queryParameters: {'ticket': ticket},
    );
  }

  void send(Map<String, dynamic> value) {
    if (socket?.readyState == WebSocket.open) socket!.add(jsonEncode(value));
  }

  Future<void> connect() async {
    if (!running) return;
    final current = generation;
    onState?.call('연결 중');
    try {
      final ticket = await api.call(
        cameraMode ? '/device/ticket' : '/rtc/ticket',
        method: 'POST',
        body: {},
        device: cameraMode ? deviceCredential : null,
      );
      config = {
        'iceServers': ticket['iceServers'],
        'sdpSemantics': 'unified-plan',
      };
      final opened = await WebSocket.connect(wsUri(ticket['ticket']).toString())
          .timeout(const Duration(seconds: 15));
      if (current != generation || !running) {
        await opened.close();
        return;
      }
      socket = opened;
      pinger?.cancel();
      pinger = Timer.periodic(const Duration(seconds: 30), (_) {
        if (opened.readyState == WebSocket.open) opened.add('ping');
      });
      opened.listen(
        (raw) {
          if (raw == 'pong') return;
          incoming = incoming
              .then((_) async {
                if (current == generation && running) {
                  await message(jsonDecode(raw));
                }
              })
              .catchError((Object e) {
                if (current == generation) onState?.call(errorText(e));
              });
        },
        onDone: () => disconnected(current),
        onError: (Object e) => disconnected(current),
      );
      if (cameraMode) {
        await report();
        onState?.call('촬영 중');
      } else {
        send({'type': 'watch', 'cameraId': cameraId});
      }
    } catch (e) {
      onState?.call(errorText(e));
      if (running && current == generation) {
        retry = Timer(const Duration(seconds: 5), connect);
      }
    }
  }

  void disconnected(int current) {
    if (current != generation) return;
    pinger?.cancel();
    socket = null;
    for (final peer in peers.values) {
      peer.close();
    }
    peers.clear();
    candidates.clear();
    viewerCount = 0;
    if (!cameraMode) {
      stream?.dispose();
      stream = null;
      videoTrackId = null;
      onStream?.call(null);
    }
    onChange?.call();
    if (running) {
      onState?.call('다시 연결하고 있어요.');
      retry?.cancel();
      retry = Timer(const Duration(seconds: 3), connect);
    }
  }

  Future<RTCPeerConnection> peerFor(String id) async {
    final peer = await createPeerConnection(config);
    peers[id] = peer;
    candidates[id] = [];
    peer.onIceCandidate = (candidate) {
      if (candidate.candidate != null) {
        send({
          'type': 'signal',
          'viewerId': id,
          'candidate': candidate.toMap(),
        });
      }
    };
    peer.onConnectionState = (state) {
      if (!running) return;
      if (cameraMode &&
          state == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
        unawaited(capRelay(peer));
      }
      if (!cameraMode) {
        if (state == RTCPeerConnectionState.RTCPeerConnectionStateFailed) {
          unawaited(stop().then((_) => onState?.call('연결 실패 · 다시 연결해 주세요.')));
          return;
        }
        onState?.call(
          state == RTCPeerConnectionState.RTCPeerConnectionStateConnected
              ? '실시간'
              : state == RTCPeerConnectionState.RTCPeerConnectionStateFailed
              ? '연결 실패 · 다시 연결해 주세요.'
              : '연결 중',
        );
      }
    };
    return peer;
  }

  /// 영상이 중계 서버를 거쳐 갈 때만 화질을 낮춘다(720p → 480p, 0.7Mbps). 직접 연결은 그대로 둔다.
  Future<void> capRelay(RTCPeerConnection peer) async {
    try {
      final stats = await peer.getStats();
      final byId = {for (final r in stats) r.id: r};
      final relay = stats.any(
        (r) =>
            r.type == 'candidate-pair' &&
            r.values['nominated'] == true &&
            r.values['state'] == 'succeeded' &&
            (byId[r.values['localCandidateId']]?.values['candidateType'] ==
                    'relay' ||
                byId[r.values['remoteCandidateId']]?.values['candidateType'] ==
                    'relay'),
      );
      if (!relay) return;
      for (final sender in await peer.getSenders()) {
        if (sender.track?.kind != 'video') continue;
        final p = sender.parameters;
        final encodings = p.encodings;
        if (encodings == null || encodings.isEmpty) continue;
        encodings.first
          ..maxBitrate = 700000
          ..scaleResolutionDownBy = 1.5;
        await sender.setParameters(p);
      }
    } catch (_) {
      // 화질을 낮추지 못해도 영상은 그대로 간다.
    }
  }

  Future<void> message(Map<String, dynamic> msg) async {
    final type = msg['type'];
    if ((type == 'ready' || type == 'ai-config') && cameraMode) {
      if (msg['ai'] is Map) {
        ai = AiSettings.fromJson(Map<String, dynamic>.from(msg['ai']));
        onAi?.call(ai);
        onChange?.call();
      }
      return;
    }
    if (type == 'watch' && cameraMode) {
      final id = msg['viewerId'] as String;
      final peer = await peerFor(id);
      final permission = msg['permissions'];
      for (final track in stream?.getTracks() ?? <MediaStreamTrack>[]) {
        if ((track.kind == 'video' && permission['video'] == true) ||
            (track.kind == 'audio' && permission['audio'] == true)) {
          await peer.addTrack(track, stream!);
        }
      }
      final offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      send({'type': 'signal', 'viewerId': id, 'description': offer.toMap()});
      viewerCount = peers.length;
      onChange?.call();
    } else if (type == 'watching' && !cameraMode) {
      final peer = await peerFor(msg['viewerId']);
      peer.onTrack = (event) {
        if (event.streams.isNotEmpty) {
          if (event.track.kind == 'video') videoTrackId = event.track.id;
          stream = event.streams.first;
          onStream?.call(stream);
        }
      };
    } else if (type == 'signal') {
      final id = msg['viewerId'] as String;
      final peer = peers[id];
      if (peer == null) return;
      if (msg['description'] != null) {
        final s = msg['description'];
        await peer.setRemoteDescription(
          RTCSessionDescription(s['sdp'], s['type']),
        );
        for (final candidate in candidates[id] ?? <RTCIceCandidate>[]) {
          await peer.addCandidate(candidate);
        }
        candidates[id] = [];
        if (!cameraMode) {
          final answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);
          send({
            'type': 'signal',
            'viewerId': id,
            'description': answer.toMap(),
          });
        }
      }
      if (msg['candidate'] != null) {
        final c = msg['candidate'];
        final candidate = RTCIceCandidate(
          c['candidate'],
          c['sdpMid'],
          c['sdpMLineIndex'],
        );
        if (await peer.getRemoteDescription() != null) {
          await peer.addCandidate(candidate);
        } else {
          candidates[id]?.add(candidate);
        }
      }
    } else if (type == 'still-watching' && !cameraMode) {
      onStillWatching?.call((msg['seconds'] as num?)?.toInt() ?? 60);
    } else if (type == 'unwatch') {
      final id = msg['viewerId'];
      await peers.remove(id)?.close();
      candidates.remove(id);
      viewerCount = peers.length;
      onChange?.call();
    } else if (type == 'stop-capture' || type == 'revoked') {
      await stop();
      onState?.call(msg['reason'] ?? '촬영을 중지했어요.');
    } else if (type == 'ended') {
      await stop();
      onState?.call(msg['reason'] ?? '시청을 종료했어요.');
    } else if (type == 'error') {
      onState?.call(msg['message']);
      if (!cameraMode) await stop();
    }
  }

  /// 이 폰의 전원·배터리·화면 상태를 읽는다. 촬영 전에도 쓸 수 있다.
  Future<void> readPower() async {
    try {
      power = Map<String, dynamic>.from(
        await platform.invokeMethod('powerState'),
      );
    } catch (_) {
      power = {};
    }
    onChange?.call();
  }

  Future<void> report() async {
    try {
      power = Map<String, dynamic>.from(
        await platform.invokeMethod('powerState'),
      );
    } catch (_) {
      power = {};
    }
    send({
      'type': 'status',
      'status': {
        'capturing': running && stream?.getVideoTracks().isNotEmpty == true,
        'microphone': stream?.getAudioTracks().isNotEmpty == true,
        'battery': power['battery'],
        'charging': power['charging'],
        'display': power['display'] ?? 'unknown',
        'wakeLock': power['wakeLock'] ?? false,
        'source': 'android',
      },
    });
    onChange?.call();
  }

  Future<void> stop() async {
    running = false;
    generation++;
    retry?.cancel();
    retry = null;
    heartbeat?.cancel();
    pinger?.cancel();
    heartbeat = null;
    for (final peer in peers.values) {
      await peer.close();
    }
    peers.clear();
    candidates.clear();
    viewerCount = 0;
    if (cameraMode) {
      for (final track in stream?.getTracks() ?? <MediaStreamTrack>[]) {
        await track.stop();
      }
      await stream?.dispose();
      stream = null;
      await report();
      try {
        await platform.invokeMethod('stopCaptureService');
      } catch (_) {}
    } else {
      await stream?.dispose();
      stream = null;
      videoTrackId = null;
    }
    await socket?.close();
    socket = null;
    onStream?.call(null);
    onChange?.call();
  }
}
