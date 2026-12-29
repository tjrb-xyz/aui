# SPDX-License-Identifier: MIT
# Arabic. A first draft, to be reviewed by a native speaker. Units keep their international
# symbols (Hz, ms), so they come from English.

## Groups

sound-oscillators = المذبذبات
sound-filter = المرشّح
sound-filter-envelope = غلاف المرشّح
sound-amp-envelope = غلاف مستوى الصوت
sound-pitch = طبقة الصوت
sound-vibrato = الاهتزاز

## Waveforms and filter kinds

wave-sine = جيبية
wave-triangle = مثلثية
wave-saw = منشارية
wave-square = مربعة

filter-lowpass = تمرير منخفض
filter-highpass = تمرير عالٍ
filter-bandpass = تمرير نطاق

## Settings

sound-osc-level = مستوى الموجة { $wave }
    .short = { $wave }
sound-osc-octave = أوكتاف الموجة { $wave }
    .short = أوكتاف
sound-osc-detune = انحراف ضبط الموجة { $wave }
    .short = الانحراف
sound-noise = مستوى الضجيج
    .short = ضجيج
sound-filter-kind = نوع المرشّح
    .short = النوع
sound-frequency = تردد المرشّح
    .short = التردد
sound-resonance = رنين المرشّح
    .short = الرنين
sound-filter-amount = مقدار غلاف المرشّح
    .short = الغلاف
sound-filter-attack = هجوم غلاف المرشّح
    .short = الهجوم
sound-filter-decay = تلاشي غلاف المرشّح
    .short = التلاشي
sound-filter-sustain = ثبات غلاف المرشّح
    .short = الثبات
sound-filter-release = تحرير غلاف المرشّح
    .short = التحرير
sound-amp-attack = هجوم مستوى الصوت
    .short = الهجوم
sound-amp-decay = تلاشي مستوى الصوت
    .short = التلاشي
sound-amp-sustain = ثبات مستوى الصوت
    .short = الثبات
sound-amp-release = تحرير مستوى الصوت
    .short = التحرير
sound-pitch-start = بداية غلاف الطبقة
    .short = البداية
sound-pitch-time = زمن استقرار الطبقة
    .short = الاستقرار
sound-vibrato-rate = سرعة الاهتزاز
    .short = السرعة
sound-vibrato-depth = عمق الاهتزاز
    .short = العمق
sound-hold = مدة الإمساك
    .short = الإمساك

## Comparing two sounds

compare-higher = { $setting }: أعلى
    .short = { $setting } ▲
compare-lower = { $setting }: أدنى
    .short = { $setting } ▼
compare-other = { $setting }: { $value }
    .short = { $value }
compare-similarity = متشابه بنسبة { $percent }٪

unit-off = متوقف

unit-percent = { $value }٪
