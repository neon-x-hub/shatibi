import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../app/theme.dart';
import '../../domain/notifications/types.dart';
import '../../infrastructure/notifications/github_notifications_service.dart';

class NotificationsBellButton extends StatelessWidget {
  final GitHubNotificationsService service;

  const NotificationsBellButton({super.key, required this.service});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: service,
      builder: (context, _) {
        final hasUnread = service.hasUnread;
        return IconButton(
          tooltip: 'الإشعارات والتحديثات',
          onPressed: () async {
            await service.markAllAsSeen();
            if (!context.mounted) return;
            await showModalBottomSheet<void>(
              context: context,
              isScrollControlled: true,
              showDragHandle: true,
              backgroundColor: ShatibiColors.surface,
              builder: (_) => _NotificationsSheetBody(service: service),
            );
          },
          icon: Stack(
            clipBehavior: Clip.none,
            children: [
              const Icon(LucideIcons.bell),
              if (hasUnread)
                Positioned(
                  top: -1,
                  left: -1,
                  child: Container(
                    width: 9,
                    height: 9,
                    decoration: BoxDecoration(
                      color: ShatibiColors.accent,
                      shape: BoxShape.circle,
                      border:
                          Border.all(color: ShatibiColors.surface, width: 1.5),
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}

class _NotificationsSheetBody extends StatelessWidget {
  final GitHubNotificationsService service;

  const _NotificationsSheetBody({required this.service});

  ({String label, Color color, IconData icon}) _badgeForKind(
      NotificationItem item) {
    switch (item.kind) {
      case 'release':
        return (
          label: item.version != null ? 'إصدار ${item.version}' : 'إصدار جديد',
          color: ShatibiColors.primary,
          icon: LucideIcons.sparkles,
        );
      case 'maintenance':
        return (
          label: 'صيانة',
          color: ShatibiColors.warning,
          icon: LucideIcons.sliders,
        );
      case 'content':
        return (
          label: 'محتوى',
          color: ShatibiColors.info,
          icon: LucideIcons.bookOpen,
        );
      default:
        return (
          label: 'إعلان',
          color: item.severity == 'important'
              ? ShatibiColors.danger
              : ShatibiColors.accent,
          icon: LucideIcons.bellRing,
        );
    }
  }

  String _formatDate(String iso) {
    final dt = DateTime.tryParse(iso);
    if (dt == null) return iso;
    final y = dt.year;
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  @override
  Widget build(BuildContext context) {
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.6,
      minChildSize: 0.4,
      maxChildSize: 0.9,
      builder: (ctx, scrollCtrl) {
        return ListenableBuilder(
          listenable: service,
          builder: (ctx, _) {
            return Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(18, 2, 18, 10),
                  child: Row(
                    children: [
                      const Icon(LucideIcons.bellRing,
                          color: ShatibiColors.primary),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'التنبيهات والتحديثات',
                          style: Theme.of(ctx).textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.w800,
                              ),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(LucideIcons.refreshCw, size: 20),
                        tooltip: 'تحديث',
                        onPressed: service.refresh,
                      ),
                    ],
                  ),
                ),
                const Divider(height: 1, color: ShatibiColors.border),
                Expanded(
                  child: Builder(builder: (_) {
                    if (service.status == NotificationsFetchStatus.loading) {
                      return const Center(
                        child: CircularProgressIndicator(
                            color: ShatibiColors.primary),
                      );
                    }
                    if (service.status ==
                        NotificationsFetchStatus.unreachable) {
                      return Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(LucideIcons.cloudOff,
                                  size: 42, color: ShatibiColors.muted),
                              const SizedBox(height: 10),
                              const Text(
                                'تعذّر الوصول إلى خدمة الإشعارات عن بُعد.\nتحقّق من الاتصال بالإنترنت ثم حاول مجدداً.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                    color: ShatibiColors.muted, height: 1.5),
                              ),
                              const SizedBox(height: 12),
                              OutlinedButton.icon(
                                onPressed: service.refresh,
                                icon:
                                    const Icon(LucideIcons.refreshCw, size: 17),
                                label: const Text('إعادة المحاولة'),
                              ),
                            ],
                          ),
                        ),
                      );
                    }
                    if (service.items.isEmpty) {
                      return const Center(
                        child: Padding(
                          padding: EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(LucideIcons.bell,
                                  size: 44, color: ShatibiColors.muted),
                              SizedBox(height: 10),
                              Text(
                                'لا توجد إشعارات أو تحديثات جديدة حالياً.',
                                textAlign: TextAlign.center,
                                style: TextStyle(color: ShatibiColors.muted),
                              ),
                            ],
                          ),
                        ),
                      );
                    }

                    return ListView.separated(
                      controller: scrollCtrl,
                      padding: const EdgeInsets.all(16),
                      itemCount: service.items.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 10),
                      itemBuilder: (_, idx) {
                        final item = service.items[idx];
                        final badge = _badgeForKind(item);
                        return Card(
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: badge.color.withOpacity(0.12),
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Icon(badge.icon,
                                              size: 13, color: badge.color),
                                          const SizedBox(width: 4),
                                          Text(
                                            badge.label,
                                            style: TextStyle(
                                              color: badge.color,
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const Spacer(),
                                    Text(
                                      _formatDate(item.publishedAt),
                                      style: Theme.of(ctx).textTheme.bodySmall,
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  item.resolveTitle('ar'),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 15,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  item.resolveBody('ar'),
                                  style: const TextStyle(
                                    fontSize: 13.5,
                                    height: 1.6,
                                    color: ShatibiColors.text,
                                  ),
                                ),
                                if (item.action != null) ...[
                                  const SizedBox(height: 8),
                                  Align(
                                    alignment: AlignmentDirectional.centerEnd,
                                    child: TextButton.icon(
                                      onPressed: () {
                                        final uri =
                                            Uri.tryParse(item.action!.url);
                                        if (uri != null) {
                                          launchUrl(
                                            uri,
                                            mode:
                                                LaunchMode.externalApplication,
                                          );
                                        }
                                      },
                                      icon: const Icon(LucideIcons.externalLink,
                                          size: 16),
                                      label: Text(item.action!.label['ar'] ??
                                          'عرض التفاصيل'),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        );
                      },
                    );
                  }),
                ),
              ],
            );
          },
        );
      },
    );
  }
}
