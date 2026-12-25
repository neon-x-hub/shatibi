import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../../domain/notifications/types.dart';

const String defaultNotificationsFeedUrl =
    'https://raw.githubusercontent.com/neon-x-hub/shatibi/main/notifications/notifications.json';
const String mobileAppVersion = '0.1.1';
const String _seenNotificationIdsPrefKey = 'shatibi:seen_notification_ids';

enum NotificationsFetchStatus { loading, ready, unreachable }

class GitHubNotificationsService extends ChangeNotifier {
  final String feedUrl;
  final String currentVersion;
  final http.Client _httpClient;

  NotificationsFetchStatus _status = NotificationsFetchStatus.loading;
  List<NotificationItem> _items = const [];
  Set<String> _seenIds = const {};

  GitHubNotificationsService({
    this.feedUrl = defaultNotificationsFeedUrl,
    this.currentVersion = mobileAppVersion,
    http.Client? httpClient,
  }) : _httpClient = httpClient ?? http.Client();

  NotificationsFetchStatus get status => _status;
  List<NotificationItem> get items => _items;

  bool get hasUnread => _items.any((item) => !_seenIds.contains(item.id));

  int get unreadCount =>
      _items.where((item) => !_seenIds.contains(item.id)).length;

  Future<void> refresh() async {
    _status = NotificationsFetchStatus.loading;
    notifyListeners();

    final prefs = await SharedPreferences.getInstance();
    final storedSeen =
        prefs.getStringList(_seenNotificationIdsPrefKey) ?? const [];
    _seenIds = storedSeen.toSet();

    try {
      final res = await _httpClient.get(Uri.parse(feedUrl), headers: {
        'Accept': 'application/json'
      }).timeout(const Duration(seconds: 10));

      if (res.statusCode < 200 || res.statusCode >= 300) {
        _status = NotificationsFetchStatus.unreachable;
        notifyListeners();
        return;
      }

      final decoded = jsonDecode(utf8.decode(res.bodyBytes));
      if (decoded is! Map) {
        _status = NotificationsFetchStatus.unreachable;
        notifyListeners();
        return;
      }

      final feed =
          NotificationsFeed.tryParse(Map<String, dynamic>.from(decoded));
      if (feed == null) {
        _status = NotificationsFetchStatus.unreachable;
        notifyListeners();
        return;
      }

      _items = filterRelevantNotifications(
        feed,
        target: 'mobile',
        currentVersion: currentVersion,
      );
      _status = NotificationsFetchStatus.ready;
    } catch (_) {
      _status = NotificationsFetchStatus.unreachable;
    }
    notifyListeners();
  }

  Future<void> markAllAsSeen() async {
    if (_items.isEmpty) return;
    final nextSeen = {..._seenIds, for (final it in _items) it.id};
    _seenIds = nextSeen;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_seenNotificationIdsPrefKey, nextSeen.toList());
    notifyListeners();
  }
}
