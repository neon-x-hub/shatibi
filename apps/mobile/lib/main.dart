import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'app/di.dart';
import 'app/theme.dart';
import 'infrastructure/notifications/github_notifications_service.dart';
import 'presentation/decks/decks_dashboard_screen.dart';
import 'presentation/mushafs/mushaf_catalog_screen.dart';
import 'presentation/notifications/notifications_sheet.dart';
import 'presentation/settings/settings_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
  ]);
  runApp(const ShatibiApp());
}

class ShatibiApp extends StatelessWidget {
  const ShatibiApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'الشاطبي',
      debugShowCheckedModeBanner: false,
      locale: const Locale('ar'),
      supportedLocales: const [Locale('ar')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: buildShatibiTheme(),
      home: const _BootstrapGate(),
    );
  }
}

class _BootstrapGate extends StatefulWidget {
  const _BootstrapGate();

  @override
  State<_BootstrapGate> createState() => _BootstrapGateState();
}

class _BootstrapGateState extends State<_BootstrapGate> {
  AppContainer? _container;
  GitHubNotificationsService? _notifications;
  String _statusText = 'جارٍ تهيئة المنصة...';
  double? _progress;
  String? _error;

  @override
  void initState() {
    super.initState();
    _init();
  }

  @override
  void dispose() {
    _notifications?.dispose();
    _container?.disposeContainer();
    super.dispose();
  }

  Future<void> _init() async {
    setState(() {
      _error = null;
      _statusText = 'جارٍ تهيئة المنصة...';
      _progress = 0.05;
    });
    try {
      final container = await AppContainer.initialize(
        onProgress: (msg, prog) {
          if (!mounted) return;
          setState(() {
            _statusText = msg;
            _progress = prog;
          });
        },
      );
      final notifications = GitHubNotificationsService();
      notifications.refresh();

      if (!mounted) return;
      setState(() {
        _container = container;
        _notifications = notifications;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() => _error = '$err');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_container != null && _notifications != null) {
      return _MainShell(
        container: _container!,
        notifications: _notifications!,
      );
    }

    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              SvgPicture.asset(
                'assets/brand/logo@green.svg',
                height: 68,
              ),
              const SizedBox(height: 24),
              if (_error != null) ...[
                Text(
                  'تعذّر تشغيل التطبيق:\n$_error',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: ShatibiColors.danger),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _init,
                  child: const Text('إعادة المحاولة'),
                ),
              ] else ...[
                SizedBox(
                  width: 220,
                  child: LinearProgressIndicator(
                    value: _progress,
                    color: ShatibiColors.primary,
                    backgroundColor: ShatibiColors.borderSubtle,
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  _statusText,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: ShatibiColors.muted,
                    fontSize: 13.5,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _MainShell extends StatefulWidget {
  final AppContainer container;
  final GitHubNotificationsService notifications;

  const _MainShell({
    required this.container,
    required this.notifications,
  });

  @override
  State<_MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<_MainShell> {
  int _tabIndex = 0;

  @override
  Widget build(BuildContext context) {
    const titles = ['الأوراد والمراجعة', 'المصاحف', 'الإعدادات'];

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: Row(
          children: [
            SvgPicture.asset(
              'assets/brand/logo_icon@green.svg',
              height: 26,
            ),
            const SizedBox(width: 10),
            Text(titles[_tabIndex]),
          ],
        ),
        actions: [
          NotificationsBellButton(service: widget.notifications),
        ],
      ),
      body: IndexedStack(
        index: _tabIndex,
        children: [
          DecksDashboardScreen(container: widget.container),
          MushafCatalogScreen(container: widget.container),
          SettingsScreen(container: widget.container),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          color: ShatibiColors.surface,
          border: Border(
            top: BorderSide(color: ShatibiColors.borderSubtle),
          ),
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(
              children: [
                for (final item in const [
                  (0, LucideIcons.layers, 'الأوراد'),
                  (1, LucideIcons.bookOpen, 'المصاحف'),
                  (2, LucideIcons.settings, 'الإعدادات'),
                ])
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: Material(
                        color: Colors.transparent,
                        child: InkWell(
                          borderRadius: BorderRadius.circular(12),
                          onTap: () => setState(() => _tabIndex = item.$1),
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 180),
                            curve: Curves.easeOut,
                            padding: const EdgeInsets.symmetric(
                              vertical: 7,
                              horizontal: 8,
                            ),
                            decoration: BoxDecoration(
                              color: _tabIndex == item.$1
                                  ? ShatibiColors.elevated
                                  : Colors.transparent,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  item.$2,
                                  size: 21,
                                  color: _tabIndex == item.$1
                                      ? ShatibiColors.primary
                                      : ShatibiColors.muted,
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  item.$3,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: _tabIndex == item.$1
                                        ? FontWeight.w800
                                        : FontWeight.w600,
                                    color: _tabIndex == item.$1
                                        ? ShatibiColors.primary
                                        : ShatibiColors.muted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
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
