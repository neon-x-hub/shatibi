import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../domain/common/errors.dart';
import '../../domain/deck/entities.dart';
import '../../domain/quran/types.dart';
import '../shared/deck_explainer_modal.dart';
import '../shared/grouped_picker_sheet.dart';

class DeckWizardScreen extends StatefulWidget {
  final AppContainer container;
  final String? initialMushafId;

  const DeckWizardScreen({
    super.key,
    required this.container,
    this.initialMushafId,
  });

  @override
  State<DeckWizardScreen> createState() => _DeckWizardScreenState();
}

class _DeckWizardScreenState extends State<DeckWizardScreen> {
  final _titleCtrl = TextEditingController();
  final _descCtrl = TextEditingController();

  List<MushafRecord> _mushafs = const [];
  String? _selectedMushafId;
  PartitionStrategyId _strategy = PartitionStrategyId.thumun;
  DivisionUnit _unit = DivisionUnit.thumun;
  int _fromHizb = 1;
  int _toHizb = 60;
  int _ayahsPerCard = 5;
  String _rangeMode = 'full';
  int _fromSurah = 1;
  int _toSurah = 114;
  int _pagesPerCard = 1;
  int _fromPage = 1;
  int _toPage = 604;
  int _dailyNewLimit = 2;

  bool _loadingMushafs = true;
  bool _previewing = false;
  bool _submitting = false;
  int? _previewCount;
  String? _previewFirst;
  String? _previewLast;
  String? _previewError;

  @override
  void initState() {
    super.initState();
    _loadMushafs();
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  MushafRecord? get _selectedMushaf {
    for (final m in _mushafs) {
      if (m.id == _selectedMushafId) return m;
    }
    return null;
  }

  Future<void> _loadMushafs() async {
    final list = await widget.container.repos.mushafs.findAll();
    if (!mounted) return;
    setState(() {
      _mushafs = list;
      _loadingMushafs = false;
      if (list.isNotEmpty) {
        final target = widget.initialMushafId != null
            ? list.firstWhere(
                (m) => m.id == widget.initialMushafId,
                orElse: () => list.first,
              )
            : list.first;
        _applyMushafDefaults(target);
      }
    });
    if (list.isNotEmpty) await _runPreview();
  }

  void _applyMushafDefaults(MushafRecord m) {
    _selectedMushafId = m.id;
    _fromPage = 1;
    _toPage = m.pageCount;
    if (m.riwayah == QiraahRiwayah.hafsAsim ||
        m.riwayah == QiraahRiwayah.shubahAsim) {
      _strategy = PartitionStrategyId.hafsRub;
      _unit = DivisionUnit.rub;
    } else {
      _strategy = PartitionStrategyId.thumun;
      _unit = DivisionUnit.thumun;
    }
  }

  PartitionConfig _buildConfig() {
    switch (_strategy) {
      case PartitionStrategyId.thumun:
        return PartitionConfig(
          strategy: _strategy,
          unit: _unit,
          fromHizb: _fromHizb,
          toHizb: _toHizb,
        );
      case PartitionStrategyId.hafsRub:
        return PartitionConfig(
          strategy: _strategy,
          unit: _unit == DivisionUnit.thumun ? DivisionUnit.rub : _unit,
          fromHizb: _fromHizb,
          toHizb: _toHizb,
        );
      case PartitionStrategyId.hafsRubWarshThumun:
        return PartitionConfig(
          strategy: _strategy,
          unit: _unit,
          fromHizb: _fromHizb,
          toHizb: _toHizb,
        );
      case PartitionStrategyId.ayahCount:
        return PartitionConfig(
          strategy: _strategy,
          ayahsPerCard: _ayahsPerCard,
          rangeMode: _rangeMode,
          fromSurah: _rangeMode == 'surah_range' ? _fromSurah : null,
          toSurah: _rangeMode == 'surah_range' ? _toSurah : null,
          fromHizb: _rangeMode == 'hizb_range' ? _fromHizb : null,
          toHizb: _rangeMode == 'hizb_range' ? _toHizb : null,
        );
      case PartitionStrategyId.page:
        return PartitionConfig(
          strategy: _strategy,
          pagesPerCard: _pagesPerCard,
          fromPage: _fromPage,
          toPage: _toPage,
        );
    }
  }

  Future<void> _runPreview() async {
    final mushaf = _selectedMushaf;
    if (mushaf == null) return;
    setState(() {
      _previewing = true;
      _previewError = null;
    });
    try {
      final res = await widget.container.deckService.previewPartitions(
        mushafId: mushaf.id,
        config: _buildConfig(),
      );
      if (!mounted) return;
      setState(() {
        _previewCount = res.cardCount;
        _previewFirst = res.firstLabel;
        _previewLast = res.lastLabel;
        _previewing = false;
      });
    } on DomainError catch (err) {
      if (!mounted) return;
      setState(() {
        _previewError = err.message;
        _previewCount = null;
        _previewing = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _previewError = '$err';
        _previewCount = null;
        _previewing = false;
      });
    }
  }

  String _suggestTitle() {
    final mushaf = _selectedMushaf;
    if (mushaf == null) return 'ورد القرآن الكريم';
    final labels = getDeckUnitLabels(_buildConfig());
    if (_strategy == PartitionStrategyId.page) {
      return 'ورد ${mushaf.title} (${labels.plural} $_fromPage–$_toPage)';
    }
    if (_strategy == PartitionStrategyId.ayahCount) {
      return 'ورد ${mushaf.title} ($_ayahsPerCard آيات)';
    }
    return 'ورد ${mushaf.title} (حزب $_fromHizb–$_toHizb • ${labels.plural})';
  }

  Future<void> _submit() async {
    final mushaf = _selectedMushaf;
    if (mushaf == null) return;
    final title = _titleCtrl.text.trim().isNotEmpty
        ? _titleCtrl.text.trim()
        : _suggestTitle();

    setState(() => _submitting = true);
    try {
      await widget.container.deckService.createDeck(
        title: title,
        description:
            _descCtrl.text.trim().isNotEmpty ? _descCtrl.text.trim() : null,
        mushafId: mushaf.id,
        config: _buildConfig(),
        dailyNewLimit: _dailyNewLimit,
      );
      widget.container.notifyDataChanged();
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on DomainError catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(err.message),
          backgroundColor: ShatibiColors.danger,
        ),
      );
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('تعذّر إنشاء الورد: $err'),
          backgroundColor: ShatibiColors.danger,
        ),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  String _strategyLabel(PartitionStrategyId s) {
    switch (s) {
      case PartitionStrategyId.thumun:
        return 'تقسيم أثمان ورش';
      case PartitionStrategyId.hafsRub:
        return 'تقسيم أرباع حفص القياسي';
      case PartitionStrategyId.hafsRubWarshThumun:
        return 'تقسيم هجين (أثمان ورش + أرباع حفص)';
      case PartitionStrategyId.ayahCount:
        return 'عدد ثابت من الآيات لكل بطاقة';
      case PartitionStrategyId.page:
        return 'حسب صفحات المصحف';
    }
  }

  @override
  Widget build(BuildContext context) {
    final mushaf = _selectedMushaf;
    final surahs = mushaf != null
        ? widget.container.refService.getSurahCatalog(mushaf.numberingScheme)
        : const <SurahMetadata>[];

    return Scaffold(
      appBar: AppBar(title: const Text('إنشاء ورد جديد')),
      body: _loadingMushafs
          ? const Center(
              child: CircularProgressIndicator(color: ShatibiColors.primary),
            )
          : _mushafs.isEmpty
              ? const Center(
                  child: Text('يرجى استيراد مصحف أولاً من تبويب المصاحف.'),
                )
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'إنشاء ورد حفظ قرآني جديد',
                            style: Theme.of(context)
                                .textTheme
                                .titleLarge
                                ?.copyWith(
                                  fontWeight: FontWeight.w800,
                                  color: ShatibiColors.primary,
                                ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        const DeckExplainerTriggerButton(),
                      ],
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'اختر المصحف الشريف، طريقة التقسيم، ومعدل الإدخال اليومي.',
                      style:
                          TextStyle(fontSize: 13, color: ShatibiColors.muted),
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: _titleCtrl,
                      decoration: InputDecoration(
                        labelText: 'عنوان الورد',
                        hintText: _suggestTitle(),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _descCtrl,
                      decoration: const InputDecoration(
                        labelText: 'وصف الورد (اختياري)',
                      ),
                    ),
                    const SizedBox(height: 16),

                    // Overflow-free Bottom Sheet Picker for Mushaf
                    GroupedPickerButton<String>(
                      label: 'المصحف المرتبط بالورد',
                      currentText: mushaf != null
                          ? '${mushaf.title} (${mushaf.riwayah.labelAr})'
                          : 'اختر المصحف',
                      selectedValue: _selectedMushafId ?? '',
                      groups: [
                        PickerGroup(
                          options: _mushafs
                              .map((m) => PickerOption(
                                    value: m.id,
                                    label: m.title,
                                    subtitle:
                                        '${m.riwayah.labelAr} • ${m.pageCount} صفحة',
                                  ))
                              .toList(),
                        ),
                      ],
                      onSelected: (val) {
                        final found = _mushafs.firstWhere((m) => m.id == val);
                        setState(() => _applyMushafDefaults(found));
                        _runPreview();
                      },
                    ),
                    const SizedBox(height: 16),

                    // Overflow-free Bottom Sheet Picker for Partition Strategy
                    GroupedPickerButton<PartitionStrategyId>(
                      label: 'استراتيجية التقسيم',
                      currentText: _strategyLabel(_strategy),
                      selectedValue: _strategy,
                      groups: [
                        PickerGroup(
                          options: PartitionStrategyId.values
                              .map((s) => PickerOption(
                                    value: s,
                                    label: _strategyLabel(s),
                                  ))
                              .toList(),
                        ),
                      ],
                      onSelected: (val) {
                        setState(() {
                          _strategy = val;
                          if (val == PartitionStrategyId.hafsRub &&
                              _unit == DivisionUnit.thumun) {
                            _unit = DivisionUnit.rub;
                          }
                        });
                        _runPreview();
                      },
                    ),
                    const SizedBox(height: 16),

                    if (_strategy == PartitionStrategyId.thumun ||
                        _strategy == PartitionStrategyId.hafsRub ||
                        _strategy ==
                            PartitionStrategyId.hafsRubWarshThumun) ...[
                      Text(
                        'وحدة البطاقة',
                        style: Theme.of(context).textTheme.labelLarge,
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        children: [
                          if (_strategy != PartitionStrategyId.hafsRub)
                            ChoiceChip(
                              label: const Text('ثُمُن'),
                              selected: _unit == DivisionUnit.thumun,
                              onSelected: (_) {
                                setState(() => _unit = DivisionUnit.thumun);
                                _runPreview();
                              },
                            ),
                          ChoiceChip(
                            label: const Text('رُبع'),
                            selected: _unit == DivisionUnit.rub,
                            onSelected: (_) {
                              setState(() => _unit = DivisionUnit.rub);
                              _runPreview();
                            },
                          ),
                          ChoiceChip(
                            label: const Text('حزب'),
                            selected: _unit == DivisionUnit.hizb,
                            onSelected: (_) {
                              setState(() => _unit = DivisionUnit.hizb);
                              _runPreview();
                            },
                          ),
                          ChoiceChip(
                            label: const Text('جزء'),
                            selected: _unit == DivisionUnit.juz,
                            onSelected: (_) {
                              setState(() => _unit = DivisionUnit.juz);
                              _runPreview();
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      _HizbRangeRow(
                        fromHizb: _fromHizb,
                        toHizb: _toHizb,
                        onChanged: (f, t) {
                          setState(() {
                            _fromHizb = f;
                            _toHizb = t;
                          });
                          _runPreview();
                        },
                      ),
                    ] else if (_strategy == PartitionStrategyId.ayahCount) ...[
                      GroupedPickerButton<int>(
                        label: 'عدد الآيات لكل بطاقة',
                        currentText: '$_ayahsPerCard آية',
                        selectedValue: _ayahsPerCard,
                        groups: [
                          PickerGroup(
                            options: [1, 3, 5, 7, 10, 15, 20, 30]
                                .map((n) => PickerOption(
                                      value: n,
                                      label: '$n آية',
                                    ))
                                .toList(),
                          ),
                        ],
                        onSelected: (val) {
                          setState(() => _ayahsPerCard = val);
                          _runPreview();
                        },
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        children: [
                          ChoiceChip(
                            label: const Text('المصحف كاملاً'),
                            selected: _rangeMode == 'full',
                            onSelected: (_) {
                              setState(() => _rangeMode = 'full');
                              _runPreview();
                            },
                          ),
                          ChoiceChip(
                            label: const Text('نطاق سور'),
                            selected: _rangeMode == 'surah_range',
                            onSelected: (_) {
                              setState(() => _rangeMode = 'surah_range');
                              _runPreview();
                            },
                          ),
                          ChoiceChip(
                            label: const Text('نطاق أحزاب'),
                            selected: _rangeMode == 'hizb_range',
                            onSelected: (_) {
                              setState(() => _rangeMode = 'hizb_range');
                              _runPreview();
                            },
                          ),
                        ],
                      ),
                      if (_rangeMode == 'surah_range' && surahs.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: GroupedPickerButton<int>(
                                label: 'من سورة',
                                currentText:
                                    '$_fromSurah. ${surahs[_fromSurah - 1].nameAr}',
                                selectedValue: _fromSurah,
                                searchable: true,
                                groups: [
                                  PickerGroup(
                                    options: surahs
                                        .map((s) => PickerOption(
                                              value: s.number,
                                              label: '${s.number}. ${s.nameAr}',
                                              subtitle: '${s.ayahCount} آية',
                                            ))
                                        .toList(),
                                  ),
                                ],
                                onSelected: (v) {
                                  setState(() {
                                    _fromSurah = v;
                                    if (_toSurah < v) _toSurah = v;
                                  });
                                  _runPreview();
                                },
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: GroupedPickerButton<int>(
                                label: 'إلى سورة',
                                currentText:
                                    '$_toSurah. ${surahs[_toSurah - 1].nameAr}',
                                selectedValue: _toSurah,
                                searchable: true,
                                groups: [
                                  PickerGroup(
                                    options: surahs
                                        .map((s) => PickerOption(
                                              value: s.number,
                                              label: '${s.number}. ${s.nameAr}',
                                              subtitle: '${s.ayahCount} آية',
                                            ))
                                        .toList(),
                                  ),
                                ],
                                onSelected: (v) {
                                  setState(() {
                                    _toSurah = v;
                                    if (_fromSurah > v) _fromSurah = v;
                                  });
                                  _runPreview();
                                },
                              ),
                            ),
                          ],
                        ),
                      ] else if (_rangeMode == 'hizb_range') ...[
                        const SizedBox(height: 12),
                        _HizbRangeRow(
                          fromHizb: _fromHizb,
                          toHizb: _toHizb,
                          onChanged: (f, t) {
                            setState(() {
                              _fromHizb = f;
                              _toHizb = t;
                            });
                            _runPreview();
                          },
                        ),
                      ],
                    ] else if (_strategy == PartitionStrategyId.page &&
                        mushaf != null) ...[
                      GroupedPickerButton<int>(
                        label: 'عدد الصفحات لكل بطاقة',
                        currentText: '$_pagesPerCard صفحة',
                        selectedValue: _pagesPerCard,
                        groups: [
                          PickerGroup(
                            options: [1, 2, 3, 5, 10]
                                .map((n) => PickerOption(
                                      value: n,
                                      label: '$n صفحة',
                                    ))
                                .toList(),
                          ),
                        ],
                        onSelected: (val) {
                          setState(() => _pagesPerCard = val);
                          _runPreview();
                        },
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: GroupedPickerButton<int>(
                              label: 'من صفحة',
                              currentText: 'ص $_fromPage',
                              selectedValue: _fromPage,
                              searchable: true,
                              groups: [
                                PickerGroup(
                                  options: List.generate(
                                    mushaf.pageCount,
                                    (i) => PickerOption(
                                      value: i + 1,
                                      label: 'صفحة ${i + 1}',
                                    ),
                                  ),
                                ),
                              ],
                              onSelected: (v) {
                                setState(() {
                                  _fromPage = v;
                                  if (_toPage < v) _toPage = v;
                                });
                                _runPreview();
                              },
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: GroupedPickerButton<int>(
                              label: 'إلى صفحة',
                              currentText: 'ص $_toPage',
                              selectedValue: _toPage,
                              searchable: true,
                              groups: [
                                PickerGroup(
                                  options: List.generate(
                                    mushaf.pageCount,
                                    (i) => PickerOption(
                                      value: i + 1,
                                      label: 'صفحة ${i + 1}',
                                    ),
                                  ),
                                ),
                              ],
                              onSelected: (v) {
                                setState(() {
                                  _toPage = v;
                                  if (_fromPage > v) _fromPage = v;
                                });
                                _runPreview();
                              },
                            ),
                          ),
                        ],
                      ),
                    ],
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'الحدّ اليومي للبطاقات الجديدة: $_dailyNewLimit',
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                        ),
                        IconButton(
                          icon: const Icon(LucideIcons.circleMinus, size: 20),
                          onPressed: _dailyNewLimit > 0
                              ? () => setState(() => _dailyNewLimit--)
                              : null,
                        ),
                        IconButton(
                          icon: const Icon(LucideIcons.circlePlus, size: 20),
                          onPressed: _dailyNewLimit < 50
                              ? () => setState(() => _dailyNewLimit++)
                              : null,
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Card(
                      color: ShatibiColors.elevated,
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: _previewing
                            ? const Row(
                                children: [
                                  SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: ShatibiColors.primary,
                                    ),
                                  ),
                                  SizedBox(width: 10),
                                  Text('جارٍ معاينة تقسيم الورد...'),
                                ],
                              )
                            : _previewError != null
                                ? Text(
                                    _previewError!,
                                    style: const TextStyle(
                                        color: ShatibiColors.danger),
                                  )
                                : Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'عدد البطاقات المتولدة: ${_previewCount ?? 0} بطاقة',
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w800,
                                          color: ShatibiColors.primary,
                                        ),
                                      ),
                                      if (_previewFirst != null) ...[
                                        const SizedBox(height: 4),
                                        Text('الأولى: $_previewFirst',
                                            style: Theme.of(context)
                                                .textTheme
                                                .bodySmall),
                                      ],
                                      if (_previewLast != null)
                                        Text('الأخيرة: $_previewLast',
                                            style: Theme.of(context)
                                                .textTheme
                                                .bodySmall),
                                    ],
                                  ),
                      ),
                    ),
                    const SizedBox(height: 20),
                    FilledButton.icon(
                      onPressed: (_submitting || (_previewCount ?? 0) == 0)
                          ? null
                          : _submit,
                      icon: const Icon(LucideIcons.check, size: 18),
                      label: Text(_submitting
                          ? 'جارٍ الإنشاء...'
                          : 'إنشاء الورد وتوليد البطاقات'),
                    ),
                  ],
                ),
    );
  }
}

class _HizbRangeRow extends StatelessWidget {
  final int fromHizb;
  final int toHizb;
  final void Function(int from, int to) onChanged;

  const _HizbRangeRow({
    required this.fromHizb,
    required this.toHizb,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final hizbOpts = [
      PickerGroup(
        options: List.generate(
          60,
          (i) => PickerOption(value: i + 1, label: 'الحزب ${i + 1}'),
        ),
      ),
    ];
    return Row(
      children: [
        Expanded(
          child: GroupedPickerButton<int>(
            label: 'من الحزب',
            currentText: 'الحزب $fromHizb',
            selectedValue: fromHizb,
            groups: hizbOpts,
            onSelected: (v) => onChanged(v, toHizb < v ? v : toHizb),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: GroupedPickerButton<int>(
            label: 'إلى الحزب',
            currentText: 'الحزب $toHizb',
            selectedValue: toHizb,
            groups: hizbOpts,
            onSelected: (v) => onChanged(fromHizb > v ? v : fromHizb, v),
          ),
        ),
      ],
    );
  }
}
