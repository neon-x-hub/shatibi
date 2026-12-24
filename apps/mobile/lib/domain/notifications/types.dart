class NotificationAction {
  final Map<String, String> label;
  final String url;

  const NotificationAction({required this.label, required this.url});

  factory NotificationAction.fromJson(Map<String, dynamic> json) {
    final rawLabel = Map<String, dynamic>.from(json['label'] as Map);
    return NotificationAction(
      label: rawLabel.map((k, v) => MapEntry(k, v.toString())),
      url: json['url'] as String,
    );
  }
}

class NotificationVersionRange {
  final String? lt;
  final String? lte;
  final String? gt;
  final String? gte;

  const NotificationVersionRange({this.lt, this.lte, this.gt, this.gte});

  factory NotificationVersionRange.fromJson(Map<String, dynamic> json) =>
      NotificationVersionRange(
        lt: json['lt'] as String?,
        lte: json['lte'] as String?,
        gt: json['gt'] as String?,
        gte: json['gte'] as String?,
      );
}

class NotificationItem {
  final String id;
  final String kind; // release | announcement | content | maintenance
  final String severity; // info | update | important
  final List<String> targets;
  final String? app;
  final String? version;
  final NotificationVersionRange? versionRange;
  final Map<String, String> title;
  final Map<String, String> body;
  final NotificationAction? action;
  final String publishedAt;
  final String? expiresAt;

  const NotificationItem({
    required this.id,
    required this.kind,
    required this.severity,
    required this.targets,
    this.app,
    this.version,
    this.versionRange,
    required this.title,
    required this.body,
    this.action,
    required this.publishedAt,
    this.expiresAt,
  });

  String resolveTitle([String lang = 'ar']) => title[lang] ?? title['ar'] ?? '';
  String resolveBody([String lang = 'ar']) => body[lang] ?? body['ar'] ?? '';

  factory NotificationItem.fromJson(Map<String, dynamic> json) {
    final rawTitle = Map<String, dynamic>.from(json['title'] as Map);
    final rawBody = Map<String, dynamic>.from(json['body'] as Map);
    return NotificationItem(
      id: json['id'] as String,
      kind: (json['kind'] as String?) ?? 'info',
      severity: (json['severity'] as String?) ?? 'info',
      targets: ((json['targets'] as List?) ?? const [])
          .map((e) => e.toString())
          .toList(),
      app: json['app'] as String?,
      version: json['version'] as String?,
      versionRange: json['versionRange'] != null
          ? NotificationVersionRange.fromJson(
              Map<String, dynamic>.from(json['versionRange'] as Map))
          : null,
      title: rawTitle.map((k, v) => MapEntry(k, v.toString())),
      body: rawBody.map((k, v) => MapEntry(k, v.toString())),
      action: json['action'] != null
          ? NotificationAction.fromJson(
              Map<String, dynamic>.from(json['action'] as Map))
          : null,
      publishedAt: json['publishedAt'] as String,
      expiresAt: json['expiresAt'] as String?,
    );
  }
}

class NotificationsFeed {
  final int schemaVersion;
  final String generatedAt;
  final List<NotificationItem> notifications;

  const NotificationsFeed({
    required this.schemaVersion,
    required this.generatedAt,
    required this.notifications,
  });

  static NotificationsFeed? tryParse(Map<String, dynamic> json) {
    if (json['schemaVersion'] != 1 || json['notifications'] is! List) {
      return null;
    }
    try {
      final items = (json['notifications'] as List)
          .map((e) =>
              NotificationItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();
      return NotificationsFeed(
        schemaVersion: 1,
        generatedAt: (json['generatedAt'] as String?) ?? '',
        notifications: items,
      );
    } catch (_) {
      return null;
    }
  }
}

final RegExp _semverRe = RegExp(r'^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$');

int compareSemver(String a, String b) {
  final pa = a.split('.').map(int.parse).toList();
  final pb = b.split('.').map(int.parse).toList();
  for (int i = 0; i < 3; i++) {
    if (pa[i] != pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

bool matchesNotificationVersion(NotificationItem item, String currentVersion) {
  final vr = item.versionRange;
  if (vr == null || !_semverRe.hasMatch(currentVersion)) return true;
  if (vr.lt != null &&
      _semverRe.hasMatch(vr.lt!) &&
      !(compareSemver(currentVersion, vr.lt!) < 0)) {
    return false;
  }
  if (vr.lte != null &&
      _semverRe.hasMatch(vr.lte!) &&
      !(compareSemver(currentVersion, vr.lte!) <= 0)) {
    return false;
  }
  if (vr.gt != null &&
      _semverRe.hasMatch(vr.gt!) &&
      !(compareSemver(currentVersion, vr.gt!) > 0)) {
    return false;
  }
  if (vr.gte != null &&
      _semverRe.hasMatch(vr.gte!) &&
      !(compareSemver(currentVersion, vr.gte!) >= 0)) {
    return false;
  }
  return true;
}

List<NotificationItem> filterRelevantNotifications(
  NotificationsFeed feed, {
  String target = 'mobile',
  required String currentVersion,
  DateTime? now,
}) {
  final nowDt = now ?? DateTime.now().toUtc();
  final list = feed.notifications.where((item) {
    if (!item.targets.contains('all') && !item.targets.contains(target)) {
      return false;
    }
    if (!matchesNotificationVersion(item, currentVersion)) return false;
    if (item.expiresAt != null && item.expiresAt!.isNotEmpty) {
      final exp = DateTime.tryParse(item.expiresAt!);
      if (exp != null && !exp.isAfter(nowDt)) return false;
    }
    return true;
  }).toList();

  list.sort((a, b) {
    final ta = DateTime.tryParse(a.publishedAt)?.millisecondsSinceEpoch ?? 0;
    final tb = DateTime.tryParse(b.publishedAt)?.millisecondsSinceEpoch ?? 0;
    return tb.compareTo(ta);
  });
  return list;
}
