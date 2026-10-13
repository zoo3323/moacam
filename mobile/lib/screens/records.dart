import 'package:flutter/material.dart';

import '../api.dart';
import '../models.dart';
import '../store.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// 누가 카메라를 보거나 접근 범위를 바꿨는지. 관리자만 본다.
class RecordsTab extends StatefulWidget {
  const RecordsTab({super.key, required this.store});
  final HomeStore store;
  @override
  State<RecordsTab> createState() => _RecordsTabState();
}

class _RecordsTabState extends State<RecordsTab> {
  List<AuditEvent>? events;
  String error = '';
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final result = await widget.store.audit();
      if (mounted) {
        setState(() {
          events = result;
          error = '';
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return RefreshIndicator(
      color: MoaColors.ink,
      backgroundColor: MoaColors.paper,
      onRefresh: load,
      child: ListView(
        padding: const EdgeInsets.only(top: 6, bottom: 28),
        children: [
          const SectionTitle('기록'),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              MoaShape.edge,
              0,
              MoaShape.edge,
              10,
            ),
            child: Text('누가 보거나 권한을 바꿨는지, 최근 50건이에요.', style: text.bodySmall),
          ),
          if (error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: MoaShape.edge,
                vertical: 8,
              ),
              child: ErrorText(error),
            ),
          if (events == null && error.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 60),
              child: Center(child: CircularProgressIndicator()),
            ),
          if (events != null && events!.isEmpty)
            Padding(
              padding: const EdgeInsets.all(MoaShape.edge),
              child: Text('아직 기록이 없어요.', style: text.bodyMedium),
            ),
          if (events != null)
            Lined(
              children: [
                for (final e in events!)
                  ItemRow(
                    title: e.detail.isEmpty
                        ? e.label
                        : '${e.label} · ${e.detail}',
                    subtitle: e.actor ?? '구성원',
                    trailing: Text(clock(e.time), style: text.bodySmall),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}
