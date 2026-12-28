import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../app/theme.dart';

class PickerOption<T> {
  final T value;
  final String label;
  final String? subtitle;

  const PickerOption({
    required this.value,
    required this.label,
    this.subtitle,
  });
}

class PickerGroup<T> {
  final String? groupTitle;
  final List<PickerOption<T>> options;

  const PickerGroup({
    this.groupTitle,
    required this.options,
  });
}

Future<T?> showGroupedPickerSheet<T>({
  required BuildContext context,
  required String title,
  required T selectedValue,
  required List<PickerGroup<T>> groups,
  bool searchable = false,
  String searchHint = 'ابحث...',
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: context.shatibiColors.surface,
    builder: (ctx) => _GroupedPickerSheetBody<T>(
      title: title,
      selectedValue: selectedValue,
      groups: groups,
      searchable: searchable,
      searchHint: searchHint,
    ),
  );
}

class _GroupedPickerSheetBody<T> extends StatefulWidget {
  final String title;
  final T selectedValue;
  final List<PickerGroup<T>> groups;
  final bool searchable;
  final String searchHint;

  const _GroupedPickerSheetBody({
    required this.title,
    required this.selectedValue,
    required this.groups,
    required this.searchable,
    required this.searchHint,
  });

  @override
  State<_GroupedPickerSheetBody<T>> createState() =>
      _GroupedPickerSheetBodyState<T>();
}

class _GroupedPickerSheetBodyState<T>
    extends State<_GroupedPickerSheetBody<T>> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final q = _query.trim().toLowerCase();
    final filteredGroups = <PickerGroup<T>>[];
    for (final g in widget.groups) {
      final opts = q.isEmpty
          ? g.options
          : g.options
              .where((o) =>
                  o.label.toLowerCase().contains(q) ||
                  (o.subtitle?.toLowerCase().contains(q) ?? false))
              .toList();
      if (opts.isNotEmpty) {
        filteredGroups
            .add(PickerGroup(groupTitle: g.groupTitle, options: opts));
      }
    }

    return ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.of(context).size.height * 0.72,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 0, 18, 10),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    widget.title,
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w800,
                          color: colors.primary,
                        ),
                  ),
                ),
              ],
            ),
          ),
          if (widget.searchable)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
              child: TextField(
                decoration: InputDecoration(
                  hintText: widget.searchHint,
                  prefixIcon: const Icon(LucideIcons.search, size: 18),
                  isDense: true,
                ),
                onChanged: (v) => setState(() => _query = v),
              ),
            ),
          Divider(height: 1, color: colors.border),
          Flexible(
            child: ListView(
              shrinkWrap: true,
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
              children: [
                for (final g in filteredGroups) ...[
                  if (g.groupTitle != null)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(8, 10, 8, 6),
                      child: Text(
                        g.groupTitle!,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                          color: colors.primary,
                        ),
                      ),
                    ),
                  for (final opt in g.options)
                    ListTile(
                      dense: true,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                      ),
                      selected: opt.value == widget.selectedValue,
                      selectedTileColor: colors.elevated,
                      title: Text(
                        opt.label,
                        style: TextStyle(
                          fontWeight: opt.value == widget.selectedValue
                              ? FontWeight.w800
                              : FontWeight.w500,
                          color: colors.text,
                        ),
                      ),
                      subtitle: opt.subtitle != null
                          ? Text(
                              opt.subtitle!,
                              style: TextStyle(
                                fontSize: 11.5,
                                color: colors.muted,
                              ),
                            )
                          : null,
                      trailing: opt.value == widget.selectedValue
                          ? Icon(
                              LucideIcons.check,
                              color: colors.primary,
                              size: 18,
                            )
                          : null,
                      onTap: () => Navigator.of(context).pop(opt.value),
                    ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class GroupedPickerButton<T> extends StatelessWidget {
  final String label;
  final String currentText;
  final T selectedValue;
  final List<PickerGroup<T>> groups;
  final void Function(T value) onSelected;
  final bool searchable;

  const GroupedPickerButton({
    super.key,
    required this.label,
    required this.currentText,
    required this.selectedValue,
    required this.groups,
    required this.onSelected,
    this.searchable = false,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    return Material(
      color: colors.elevated,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: () async {
          final chosen = await showGroupedPickerSheet<T>(
            context: context,
            title: label,
            selectedValue: selectedValue,
            groups: groups,
            searchable: searchable,
          );
          if (chosen != null) onSelected(chosen);
        },
        child: InputDecorator(
          decoration: InputDecoration(
            labelText: label,
            filled: true,
            fillColor: colors.elevated,
            isDense: true,
            suffixIcon: Icon(
              LucideIcons.chevronDown,
              size: 18,
              color: colors.muted,
            ),
          ),
          child: Text(
            currentText,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: colors.text,
            ),
          ),
        ),
      ),
    );
  }
}
