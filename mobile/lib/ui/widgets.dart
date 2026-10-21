import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api.dart';
import '../models.dart';
import 'theme.dart';

/// 로고. 글자 `모아캠`과 오른쪽 위 빨간 점.
class Wordmark extends StatelessWidget {
  const Wordmark({super.key, this.size = 26});
  final double size;
  @override
  Widget build(BuildContext context) => Semantics(
    label: '모아캠',
    excludeSemantics: true,
    child: Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          '모아캠',
          textScaler: TextScaler.noScaling,
          style: display(size, height: 1),
        ),
        Padding(
          padding: EdgeInsets.only(left: size * 0.06, top: size * 0.04),
          child: LiveDot(size: size * 0.27),
        ),
      ],
    ),
  );
}

class LiveDot extends StatefulWidget {
  const LiveDot({super.key, this.size = 8, this.beat = false});
  final double size;

  /// 지금 켜져 있음을 알리는 느린 깜박임. 기기의 움직임 줄이기 설정을 따른다.
  final bool beat;
  @override
  State<LiveDot> createState() => _LiveDotState();
}

class _LiveDotState extends State<LiveDot> with SingleTickerProviderStateMixin {
  late final controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  );
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final still = !widget.beat || MediaQuery.disableAnimationsOf(context);
    if (still) {
      controller.stop();
      controller.value = 0;
    } else if (!controller.isAnimating) {
      controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
    opacity: Tween(
      begin: 1.0,
      end: 0.6,
    ).animate(CurvedAnimation(parent: controller, curve: Curves.easeInOut)),
    child: Container(
      width: widget.size,
      height: widget.size,
      decoration: const BoxDecoration(
        color: MoaColors.red,
        shape: BoxShape.circle,
      ),
    ),
  );
}

/// 빨간 `LIVE` 딱지. 촬영 중이라는 뜻의 표시이고, 상태 글은 따로 한국어로 붙인다.
class LiveBadge extends StatelessWidget {
  const LiveBadge({super.key});
  @override
  Widget build(BuildContext context) => Semantics(
    label: '촬영 중',
    excludeSemantics: true,
    child: Container(
      padding: const EdgeInsets.fromLTRB(7, 2.5, 7, 3),
      decoration: BoxDecoration(
        color: MoaColors.red,
        borderRadius: BorderRadius.circular(MoaShape.tag),
      ),
      child: const Text(
        'LIVE',
        textScaler: TextScaler.noScaling,
        style: TextStyle(
          color: MoaColors.paper,
          fontSize: 12,
          fontWeight: FontWeight.w800,
          letterSpacing: 0.6,
          height: 1.25,
        ),
      ),
    ),
  );
}

/// `● 1명 시청 중`
class Viewers extends StatelessWidget {
  const Viewers(this.count, {super.key});
  final int count;
  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      const LiveDot(beat: true),
      const SizedBox(width: 6),
      Text('$count명 시청 중', style: Theme.of(context).textTheme.labelMedium),
    ],
  );
}

/// 구획 제목. `라이브 2`처럼 빨간 숫자를 붙일 수 있다.
class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.count, this.trailing});
  final String text;
  final int? count;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(MoaShape.edge, 10, MoaShape.edge, 10),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Semantics(
          header: true,
          child: Text.rich(
            TextSpan(
              text: text,
              children: [
                if (count != null)
                  TextSpan(
                    text: ' $count',
                    style: const TextStyle(color: MoaColors.red),
                  ),
              ],
            ),
            style: display(24, height: 1.1),
          ),
        ),
        const Spacer(),
        ?trailing,
      ],
    ),
  );
}

/// 카메라 이름을 크게 쓴 색 판. 사진이 없으므로 이름이 곧 그림이다.
class Plate extends StatelessWidget {
  const Plate({
    super.key,
    required this.name,
    required this.color,
    this.height = 132,
    this.live = false,
    this.viewers,
    this.caption,
    this.faint = false,
    this.onTap,
    this.semanticLabel,
  });
  final String name;
  final Color color;
  final double height;
  final bool live;
  final int? viewers;

  /// 오른쪽 위에 시청자 수 대신 놓는 짧은 글(`연결 안 됨` 등).
  final String? caption;
  final bool faint;
  final VoidCallback? onTap;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final ink = faint ? MoaColors.faint : MoaColors.ink;
    return Semantics(
      button: onTap != null,
      label: semanticLabel ?? name,
      excludeSemantics: true,
      child: Material(
        color: color,
        borderRadius: BorderRadius.circular(MoaShape.plate),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: SizedBox(
            height: height,
            width: double.infinity,
            child: Stack(
              children: [
                if (live)
                  const Positioned(left: 10, top: 10, child: LiveBadge()),
                Positioned(
                  right: 12,
                  top: 9,
                  child: viewers != null
                      ? Viewers(viewers!)
                      : caption != null
                      ? Text(
                          caption!,
                          style: Theme.of(context).textTheme.labelMedium
                              ?.copyWith(
                                color: faint ? MoaColors.sub : MoaColors.ink,
                              ),
                        )
                      : const SizedBox.shrink(),
                ),
                // 이름은 한 줄. 길면 글자를 줄여 판 안에 맞춘다.
                Positioned(
                  left: 14,
                  right: 14,
                  bottom: 6,
                  height: height * 0.56,
                  child: FittedBox(
                    alignment: Alignment.bottomLeft,
                    fit: BoxFit.scaleDown,
                    child: Text(
                      name,
                      maxLines: 1,
                      textScaler: TextScaler.noScaling,
                      style: display(66, color: ink, height: 1),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 이름 첫 글자를 넣은 둥근 사각 칸.
class Tile extends StatelessWidget {
  const Tile(
    this.name, {
    super.key,
    this.color = MoaColors.soft,
    this.size = 44,
    this.faint = false,
    this.dashed = false,
  });
  final String name;
  final Color color;
  final double size;
  final bool faint;
  final bool dashed;
  @override
  Widget build(BuildContext context) {
    final letter = Padding(
      padding: EdgeInsets.only(top: size * 0.05),
      child: Text(
        initial(name),
        textScaler: TextScaler.noScaling,
        style: display(
          size * 0.55,
          color: faint ? MoaColors.faint : MoaColors.ink,
          height: 1,
        ),
      ),
    );
    return ExcludeSemantics(
      child: dashed
          ? CustomPaint(
              painter: _DashedBorder(),
              child: SizedBox.square(
                dimension: size,
                child: Center(child: letter),
              ),
            )
          : Container(
              width: size,
              height: size,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: color,
                borderRadius: BorderRadius.circular(MoaShape.tile),
              ),
              child: letter,
            ),
    );
  }
}

class _DashedBorder extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = MoaColors.ink
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    final path = Path()
      ..addRRect(
        RRect.fromRectAndRadius(
          (Offset.zero & size).deflate(0.75),
          const Radius.circular(MoaShape.tile),
        ),
      );
    for (final metric in path.computeMetrics()) {
      for (double at = 0; at < metric.length; at += 7) {
        canvas.drawPath(metric.extractPath(at, at + 4), paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// 글자 칸 + 이름 + 보조 한 줄 + 오른쪽 동작으로 된 줄.
class ItemRow extends StatelessWidget {
  const ItemRow({
    super.key,
    this.leading,
    required this.title,
    this.subtitle,
    this.subtitleLines = 2,
    this.trailing,
    this.onTap,
  });
  final Widget? leading;
  final String title;
  final String? subtitle;

  /// 이메일처럼 중간에서 끊기면 안 되는 글은 한 줄로 두고 말줄임한다.
  final int subtitleLines;
  final Widget? trailing;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return InkWell(
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 64),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: MoaShape.edge,
            vertical: 9,
          ),
          child: Row(
            children: [
              if (leading != null) ...[leading!, const SizedBox(width: 12)],
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      title,
                      style: text.titleSmall,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    if (subtitle != null)
                      Text(
                        subtitle!,
                        style: text.bodySmall,
                        maxLines: subtitleLines,
                        overflow: TextOverflow.ellipsis,
                      ),
                  ],
                ),
              ),
              if (trailing != null) ...[const SizedBox(width: 10), trailing!],
            ],
          ),
        ),
      ),
    );
  }
}

/// 줄 사이에 넣는 1px 선(좌우 여백만큼 들여 긋는다).
class RowLine extends StatelessWidget {
  const RowLine({super.key});
  @override
  Widget build(BuildContext context) =>
      const Divider(indent: MoaShape.edge, endIndent: MoaShape.edge);
}

/// 항목과 값. 아이콘 없이 글로만.
class KV extends StatelessWidget {
  const KV(this.label, this.value, {super.key});
  final String label;
  final String value;
  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return MergeSemantics(
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 44),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: MoaShape.edge,
            vertical: 10,
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: text.bodyMedium?.copyWith(color: MoaColors.sub),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Text(
                  value,
                  textAlign: TextAlign.right,
                  style: text.bodyMedium?.copyWith(fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 줄 사이에 선을 넣어 세로로 쌓는다.
class Lined extends StatelessWidget {
  const Lined({super.key, required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      for (var i = 0; i < children.length; i++) ...[
        if (i > 0) const RowLine(),
        children[i],
      ],
    ],
  );
}

/// 글자만 있는 탭 줄. 고른 것 아래에 노란 줄.
class TabLine extends StatelessWidget {
  const TabLine({
    super.key,
    required this.tabs,
    required this.index,
    required this.onChanged,
  });
  final List<String> tabs;
  final int index;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: const BoxDecoration(
      border: Border(bottom: BorderSide(color: MoaColors.line)),
    ),
    child: SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: MoaShape.edge - 10),
      child: Row(
        children: [
          for (var i = 0; i < tabs.length; i++)
            Semantics(
              button: true,
              selected: i == index,
              child: InkWell(
                onTap: () => onChanged(i),
                child: Container(
                  constraints: const BoxConstraints(minHeight: 48),
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    border: Border(
                      bottom: BorderSide(
                        color: i == index
                            ? MoaColors.yellow
                            : Colors.transparent,
                        width: 3,
                      ),
                    ),
                  ),
                  child: Text(
                    tabs[i],
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: i == index
                          ? FontWeight.w800
                          : FontWeight.w600,
                      color: i == index ? MoaColors.ink : MoaColors.sub,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    ),
  );
}

/// 오류를 상자 없이 글로만 보여 준다.
class ErrorText extends StatelessWidget {
  const ErrorText(this.message, {super.key});
  final String message;
  @override
  Widget build(BuildContext context) => message.isEmpty
      ? const SizedBox.shrink()
      : Semantics(
          liveRegion: true,
          child: Text(
            message,
            style: const TextStyle(
              color: MoaColors.redInk,
              fontWeight: FontWeight.w700,
              fontSize: 14.5,
              height: 1.4,
            ),
          ),
        );
}

void notice(BuildContext context, Object value) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(errorText(value))));
}

/// 이름 한 줄을 받는 대화상자. 입력 컨트롤러를 스스로 들고 닫힐 때 정리한다.
class NameDialog extends StatefulWidget {
  const NameDialog({
    super.key,
    required this.title,
    required this.label,
    required this.initial,
    required this.action,
  });
  final String title, label, initial, action;
  @override
  State<NameDialog> createState() => _NameDialogState();
}

class _NameDialogState extends State<NameDialog> {
  late final controller = TextEditingController(text: widget.initial);
  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(widget.title),
    content: TextField(
      controller: controller,
      autofocus: true,
      maxLength: 40,
      decoration: InputDecoration(labelText: widget.label),
      onSubmitted: (value) => Navigator.pop(context, value),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('취소'),
      ),
      FilledButton(
        onPressed: () => Navigator.pop(context, controller.text),
        child: Text(widget.action),
      ),
    ],
  );
}

/// 되돌리기 어려운 일을 하기 전에 묻는다.
Future<bool> confirm(
  BuildContext context, {
  required String title,
  required String body,
  required String action,
  String cancel = '취소',
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(cancel),
          ),
          TextButton(
            style: dangerText(),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(action),
          ),
        ],
      ),
    ) ==
    true;

/// 만든 링크를 보여 주고 복사하게 한다.
Future<void> showLink(
  BuildContext context, {
  required String title,
  required String body,
  required String link,
}) => showDialog<void>(
  context: context,
  builder: (ctx) => AlertDialog(
    title: Text(title),
    content: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(body),
        const SizedBox(height: 14),
        SelectableText(
          link,
          style: const TextStyle(fontSize: 13, color: MoaColors.sub),
        ),
      ],
    ),
    actions: [
      TextButton(
        onPressed: () async {
          await Clipboard.setData(ClipboardData(text: link));
          if (ctx.mounted) notice(ctx, '링크를 복사했어요.');
        },
        child: const Text('링크 복사'),
      ),
      FilledButton(
        onPressed: () => Navigator.pop(ctx),
        child: const Text('완료'),
      ),
    ],
  ),
);
